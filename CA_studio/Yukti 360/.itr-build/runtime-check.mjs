#!/usr/bin/env node
/* =====================================================================
   Yukti ITR — runtime equivalence gate.

   Loads the ORIGINAL single-file bundle and the SPLIT multi-file build,
   then compares the live runtime state of both. Byte-level proof says
   nothing was lost; this says the split program still *behaves* the same.

   Usage: node runtime-check.mjs [formSlug ...]
   ===================================================================== */
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = 'D:/Downloads/CA_studio/CA_studio';
const ORIG = path.join(ROOT, 'ITR ORIGINAL');
const BASE = 'http://127.0.0.1:5173/tax-utilities/yukti';
const ORIG_FILE = {
  itr1: 'Yukti_ITR1 Final.html', itr2: 'Yukti_ITR2 Final.html', itr3: 'Yukti_ITR3 Final.html',
  itr4: 'Yukti_ITR4 Final.html', itr5: 'Yukti_ITR5 Final.html', itr6: 'Yukti_ITR6 Final.html',
  itr7: 'Yukti_ITR7 Final.html',
};
const forms = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ORIG_FILE);

/* Everything we can observe about a loaded form without clicking anything. */
/* Top-level `const`/`let` in a classic script live in the global LEXICAL
   environment, NOT on `window` — so they must be read by bare identifier
   inside an indirect eval, never as window[name]. Getting this wrong makes
   every probe return null and the comparison silently vacuous. */
const PROBE = `(() => {
  const L = (expr) => { try { return (0,eval)(expr); } catch { return undefined; } };
  const stable = (o) => { try { return JSON.stringify(o); } catch { return '<<unstringifiable>>'; } };
  const secreg = L('_SECREG');
  const skel   = L('SKEL');
  const rb     = L('_RULEBATCHES');
  // rendered DOM only — strip <script> so the original's inline source
  // (which lives inside <body>) does not dwarf the split build's tags.
  const clone = document.body ? document.body.cloneNode(true) : null;
  if (clone) {
    clone.querySelectorAll('script').forEach(s => s.remove());
    // Our own addons (rail toggle) are a DELIBERATE addition to the split
    // build. Strip them so this gate keeps measuring the vendor form only and
    // stays a true regression detector rather than a permanent red.
    clone.querySelectorAll('#b_rail, #yukti-rail-toggle-css, [data-yukti-addon]').forEach(n => n.remove());
    // Removing N script elements leaves N-1 whitespace text nodes behind (the
    // separators between them). The original has 1 inline script, the split has
    // ~40 tags, so that alone shifts the length by exactly modules-1. Drop
    // whitespace-only text nodes so we measure RENDERED content, not separators.
    const w = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    const junk = [];
    while (w.nextNode()) if (!/\\S/.test(w.currentNode.nodeValue)) junk.push(w.currentNode);
    junk.forEach(n => n.parentNode && n.parentNode.removeChild(n));
  }
  return {
    form:        stable(L('FORM') || window.FORM),
    screenOrder: stable(L('SCREEN_ORDER')),
    secCount:    Array.isArray(secreg) ? secreg.length : null,
    secResolved: Array.isArray(secreg) ? [...new Set(secreg.map(r => r && r.id))].sort().join(',') : null,
    skelKeys:    skel && typeof skel === 'object' ? Object.keys(skel).sort().join(',') : null,
    skelHash:    skel ? stable(skel).length : null,
    ruleBatches: Array.isArray(rb) ? rb.length : null,
    fnNames:     Object.getOwnPropertyNames(window).filter(k => typeof window[k] === 'function' && /^(sec|eng|exp|imp|chk)[A-Z]/.test(k)).sort().join(','),
    renderLen:   clone ? clone.innerHTML.length : 0,
    textLen:     clone ? (clone.innerText || clone.textContent || '').length : 0,
    inputs:      document.querySelectorAll('input,select,textarea').length,
    tables:      document.querySelectorAll('table').length,
    rows:        document.querySelectorAll('tr').length,
    navItems:    document.querySelectorAll('nav a, nav button, .nav a, .nav button, [data-sec]').length,
    title:       document.title,
  };
})()`;

async function probe(page, url, errs) {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(2500);
  return await page.evaluate(PROBE);
}

const b = await chromium.launch();
let anyFail = false;

for (const slug of forms) {
  const origPath = path.join(ORIG, ORIG_FILE[slug]);
  const splitUrl = `${BASE}/${slug}/index.html`;
  if (!fs.existsSync(origPath)) { console.log(`  [skip] ${slug}: original missing`); continue; }

  const eA = [], eB = [];
  const pA = await b.newPage(); pA.on('pageerror', e => eA.push(String(e.message).slice(0, 200)));
  pA.on('console', m => { if (m.type() === 'error') eA.push('console: ' + m.text().slice(0, 200)); });
  const pB = await b.newPage(); pB.on('pageerror', e => eB.push(String(e.message).slice(0, 200)));
  pB.on('console', m => { if (m.type() === 'error') eB.push('console: ' + m.text().slice(0, 200)); });

  let A, B, err = null;
  try {
    A = await probe(pA, 'file:///' + origPath.replace(/\\/g, '/'), eA);
    B = await probe(pB, splitUrl, eB);
  } catch (e) { err = e.message; }

  console.log(`\n=== ${slug.toUpperCase()} ===`);
  if (err) { console.log(`  [FAIL] load error: ${err}`); anyFail = true; await pA.close(); await pB.close(); continue; }

  const keys = ['form', 'screenOrder', 'secCount', 'secResolved', 'skelKeys', 'skelHash',
                'ruleBatches', 'fnNames', 'navItems', 'renderLen', 'textLen', 'inputs', 'tables', 'rows'];
  const diffs = keys.filter(k => String(A[k]) !== String(B[k]));
  const line = (t, X, e) => `  ${t} : ${e} err | sec=${X.secCount} | rules=${X.ruleBatches} | fns=${(X.fnNames||'').split(',').filter(Boolean).length} | skel=${X.skelHash} | render=${X.renderLen} | in=${X.inputs} tbl=${X.tables} tr=${X.rows}`;
  console.log(line('original', A, eA.length));
  console.log(line('split   ', B, eB.length));
  // a probe that reads null on BOTH sides proves nothing — say so out loud
  const vacuous = ['secCount', 'skelHash', 'ruleBatches'].filter(k => A[k] === null && B[k] === null);
  if (vacuous.length) console.log(`  [warn] probes returned null on both sides (not compared): ${vacuous.join(', ')}`);
  if (eB.length) { console.log(`  [FAIL] split has runtime errors:`); eB.slice(0, 5).forEach(x => console.log('         ' + x)); anyFail = true; }
  if (diffs.length) {
    console.log(`  [FAIL] runtime state differs in: ${diffs.join(', ')}`);
    for (const d of diffs.slice(0, 4)) {
      console.log(`         ${d}:`);
      console.log(`           orig  = ${String(A[d]).slice(0, 220)}`);
      console.log(`           split = ${String(B[d]).slice(0, 220)}`);
    }
    anyFail = true;
  }
  if (!diffs.length && !eB.length) console.log(`  [PASS] runtime state identical to the original bundle`);
  await pA.close(); await pB.close();
}

await b.close();
console.log(anyFail ? '\nRUNTIME GATE: FAIL\n' : '\nRUNTIME GATE: PASS — every split form behaves identically to its original\n');
process.exit(anyFail ? 4 : 0);
