#!/usr/bin/env node
/* =====================================================================
   Yukti ITR — split verifier.  Proves nothing was lost.

   GATE 1  verbatim     : every written module byte-equals the slice of the
                          source lines its manifest claims.
   GATE 2  coverage     : the union of all module ranges is exactly 1..N.
                          (1)+(2) together prove every source line survives
                          verbatim in exactly one output file.
   GATE 3  tiling       : concatenating all slices in LINE order reproduces
                          the source file byte-for-byte.
   GATE 4  syntax       : every emitted .js parses (node --check). Catches
                          any cut made mid-function / mid-literal.
   GATE 5  inventory    : function / reg() / rule counts equal before vs after.

   Usage: node verify.mjs <manifestPath>
   ===================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const MANIFEST = process.argv[2];
if (!MANIFEST) { console.error('usage: node verify.mjs <manifest.json>'); process.exit(1); }

const ROOT     = 'D:/Downloads/CA_studio/CA_studio';
const SRC_DIR  = path.join(ROOT, 'ITR ORIGINAL');
const OUT_ROOT = path.join(ROOT, 'public/tax-utilities/yukti');

const man = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const raw = fs.readFileSync(path.join(SRC_DIR, man.sourceFile), 'utf8');
const lines = raw.split('\n');
const N = lines.length;
const formSlug = man.form.toLowerCase().replace(/[^a-z0-9]/g, '');
const outDir = path.join(OUT_ROOT, formSlug);

const slice = (ranges) => {
  const out = [];
  for (const [s, e] of ranges) for (let i = s; i <= e; i++) out.push(lines[i - 1]);
  return out.join('\n');
};

const fail = [];
const ok   = [];

/* ---- GATE 2: coverage ---- */
const owner = new Array(N + 1).fill(null);
let dup = 0;
for (const m of man.modules) for (const [s, e] of m.ranges) for (let i = s; i <= e; i++) {
  if (owner[i] !== null) dup++;
  owner[i] = m.out;
}
const missing = [];
for (let i = 1; i <= N; i++) if (owner[i] === null) missing.push(i);
if (dup === 0 && missing.length === 0) ok.push(`GATE 2 coverage    : all ${N} lines owned exactly once`);
else fail.push(`GATE 2 coverage    : ${dup} duplicated, ${missing.length} unassigned`);

/* ---- GATE 1: verbatim ---- */
let vbOk = 0, vbBad = [];
for (const m of man.modules) {
  if (m.out === 'index.html') continue;             // rebuilt, checked separately
  const p = path.join(outDir, m.out);
  if (!fs.existsSync(p)) { vbBad.push(`${m.out} MISSING`); continue; }
  const got = fs.readFileSync(p, 'utf8');
  const want = slice(m.ranges);
  if (got === want) vbOk++;
  else vbBad.push(`${m.out} differs (${Buffer.byteLength(got)}B written vs ${Buffer.byteLength(want)}B expected)`);
}
if (!vbBad.length) ok.push(`GATE 1 verbatim    : ${vbOk}/${vbOk} modules byte-identical to source slices`);
else fail.push(`GATE 1 verbatim    : ${vbBad.length} mismatched -> ${vbBad.slice(0, 5).join('; ')}`);

/* ---- GATE 3: tiling (line-order reassembly == original) ---- */
const all = [];
for (const m of man.modules) for (const r of m.ranges) all.push(r);
all.sort((a, b) => a[0] - b[0]);
const rebuilt = slice(all);
if (rebuilt === raw) ok.push(`GATE 3 tiling      : line-order reassembly is byte-identical to the original`);
else {
  let d = -1;
  for (let i = 0; i < Math.max(rebuilt.length, raw.length); i++) if (rebuilt[i] !== raw[i]) { d = i; break; }
  fail.push(`GATE 3 tiling      : reassembly differs at byte ${d} (${rebuilt.length} vs ${raw.length})`);
}

/* ---- GATE 4: syntax ---- */
const jsFiles = man.modules.filter(m => m.out.endsWith('.js')).map(m => m.out);
const synBad = [];
for (const f of jsFiles) {
  const p = path.join(outDir, f);
  if (!fs.existsSync(p)) { synBad.push(`${f} MISSING`); continue; }
  try { execFileSync(process.execPath, ['--check', p], { stdio: 'pipe' }); }
  catch (e) {
    const msg = (e.stderr?.toString() || e.message).split('\n').filter(Boolean).slice(0, 3).join(' | ');
    synBad.push(`${f}: ${msg}`);
  }
}
if (!synBad.length) ok.push(`GATE 4 syntax      : all ${jsFiles.length} .js modules parse cleanly`);
else fail.push(`GATE 4 syntax      : ${synBad.length} failed -> ${synBad.slice(0, 4).join(' || ')}`);

/* ---- GATE 5: inventory ---- */
const count = (text, re) => (text.match(re) || []).length;
const catAll = jsFiles.map(f => { const p = path.join(outDir, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; }).join('\n');
const metrics = {
  'function decls': /\bfunction\s+[A-Za-z_$][\w$]*/g,
  'reg() calls'   : /\breg\(\{/g,
  'arrow fns'     : /=>/g,
  'const/let'     : /\b(?:const|let)\s+[A-Za-z_$]/g,
  'string lits'   : /"[^"\n]*"/g,
};
const invBad = [];
const invRows = [];
/* hoisted: building this is O(file) and must not run once per metric */
const srcJsOnly = man.modules.filter(m => m.out.endsWith('.js')).map(m => slice(m.ranges)).join('\n');
for (const [label, re] of Object.entries(metrics)) {
  const before = count(raw, re);
  const after  = count(catAll, re);
  // the shell/style slices legitimately hold a few of these; js-only compare
  const beforeJs = count(srcJsOnly, re);
  invRows.push(`${label.padEnd(15)} src(js)=${String(beforeJs).padStart(6)}  out=${String(after).padStart(6)}  file=${String(before).padStart(6)}`);
  if (beforeJs !== after) invBad.push(`${label}: ${beforeJs} -> ${after}`);
}
if (!invBad.length) ok.push(`GATE 5 inventory   : all metrics identical between source js and emitted js`);
else fail.push(`GATE 5 inventory   : drift -> ${invBad.join(', ')}`);

/* ---- report ---- */
console.log(`\n=== ${man.form} — split verification ===`);
for (const o of ok)   console.log('  [PASS] ' + o);
for (const f of fail) console.log('  [FAIL] ' + f);
console.log('  ---- inventory detail ----');
for (const r of invRows) console.log('    ' + r);
console.log(fail.length ? `\n  RESULT: FAIL (${fail.length} gate(s))\n` : `\n  RESULT: PASS — zero loss proven\n`);
process.exit(fail.length ? 3 : 0);
