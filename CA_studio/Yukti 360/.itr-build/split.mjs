#!/usr/bin/env node
/* =====================================================================
   Yukti ITR — deterministic bundle splitter.

   Reads a cut manifest (line ranges produced by the mapping agents) and
   slices the source HTML into modules. NO content is ever retyped,
   reformatted or interpreted — every output byte is a verbatim slice of
   the source. That is what makes "not one rule, one leaf, one option"
   lost a provable property rather than a hope.

   Usage: node split.mjs <manifestPath> [--dry]
   ===================================================================== */
import fs from 'node:fs';
import path from 'node:path';

const MANIFEST = process.argv[2];
const DRY = process.argv.includes('--dry');
if (!MANIFEST) { console.error('usage: node split.mjs <manifest.json> [--dry]'); process.exit(1); }

const ROOT    = 'D:/Downloads/CA_studio/CA_studio';
const SRC_DIR = path.join(ROOT, 'ITR ORIGINAL');
const OUT_ROOT= path.join(ROOT, 'public/tax-utilities/yukti');

const man = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const srcPath = path.join(SRC_DIR, man.sourceFile);
const raw = fs.readFileSync(srcPath, 'utf8');

/* Preserve the file's exact line terminators. Split on \n and remember
   whether each line ended with \r\n so rejoining is byte-exact. */
const lines = raw.split('\n');           // lines[i] may still end with \r
const N = lines.length;

const formSlug = man.form.toLowerCase().replace(/[^a-z0-9]/g, '');   // "ITR-1" -> "itr1"
const outDir = path.join(OUT_ROOT, formSlug);

/* ---------- 1. validate coverage: every line exactly once ---------- */
const owner = new Array(N + 1).fill(null);   // 1-indexed
const problems = [];
for (const m of man.modules) {
  for (const [s, e] of m.ranges) {
    if (s < 1 || e > N || s > e) { problems.push(`bad range [${s},${e}] in ${m.out} (file has ${N} lines)`); continue; }
    for (let i = s; i <= e; i++) {
      if (owner[i] !== null) problems.push(`line ${i} claimed by BOTH ${owner[i]} and ${m.out}`);
      owner[i] = m.out;
    }
  }
}
const gaps = [];
for (let i = 1; i <= N; i++) if (owner[i] === null) gaps.push(i);
if (gaps.length) {
  // collapse consecutive gap lines into ranges for a readable report
  const rs = []; let st = gaps[0], pv = gaps[0];
  for (const g of gaps.slice(1)) { if (g === pv + 1) { pv = g; } else { rs.push([st, pv]); st = pv = g; } }
  rs.push([st, pv]);
  problems.push(`UNASSIGNED lines: ${rs.map(([a, b]) => a === b ? a : `${a}-${b}`).join(', ')}`);
}
if (problems.length) {
  console.error(`\n[FAIL] ${man.form} manifest coverage:`);
  for (const p of problems.slice(0, 40)) console.error('   ' + p);
  if (problems.length > 40) console.error(`   ...and ${problems.length - 40} more`);
  process.exit(2);
}
console.log(`[ok] ${man.form}: coverage total — all ${N} lines assigned exactly once`);

/* ---------- 2. slice ---------- */
const slice = (ranges) => {
  const out = [];
  for (const [s, e] of ranges) for (let i = s; i <= e; i++) out.push(lines[i - 1]);
  return out.join('\n');
};

if (DRY) { console.log(`[dry] would write ${man.modules.length} modules to ${outDir}`); process.exit(0); }

fs.mkdirSync(path.join(outDir, 'src'), { recursive: true });

const written = [];
for (const m of man.modules) {
  if (m.out === 'index.html') continue;             // rebuilt below, not sliced verbatim
  const p = path.join(outDir, m.out);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const body = slice(m.ranges);
  fs.writeFileSync(p, body, 'utf8');
  written.push({ out: m.out, bytes: Buffer.byteLength(body, 'utf8'), lines: m.ranges.reduce((a, [s, e]) => a + (e - s + 1), 0) });
}

/* ---------- 3. rebuild index.html ---------- */
/* The shell module holds the original head/body markup. We re-emit it with
   the inline <style>/<script> replaced by external references, preserving
   load order exactly as the manifest lists src/*.js modules. */
const shellMod = man.modules.find(m => m.out === 'index.html');
const shellLines = shellMod ? slice(shellMod.ranges) : '';

/* Load order MUST reproduce source order. Some manifests list modules in
   filename order, or "corrected" to the documented load order, which is NOT
   what the bundle actually executed. Sorting by first source line makes the
   concatenation replay the original program exactly — the one ordering we
   know works, because it is the one that shipped. */
/* EXCEPTION: function declarations hoist across a whole <script>, but only
   within a single FILE once split. So any module that references a function
   at LOAD time (e.g. ITR-2's `SECS = [{f:secWho,...}]`) must now load AFTER
   the file that declares it, even though source order puts it earlier.
   Manifests declare these with `loadLast`. */
const srcMods = man.modules.filter(m => m.out.startsWith('src/'));
const declared = srcMods.map(m => m.out);
const loadLast = man.loadLast || [];
const sorted = [...srcMods].sort((a, b) =>
  Math.min(...a.ranges.map(r => r[0])) - Math.min(...b.ranges.map(r => r[0])));
const pinned = loadLast.map(n => sorted.find(m => m.out === n)).filter(Boolean);
const jsModules = [...sorted.filter(m => !loadLast.includes(m.out)), ...pinned].map(m => m.out);
if (pinned.length) console.log(`[pin] ${man.form}: forced last (load-time refs) -> ${pinned.map(p => p.out).join(', ')}`);
if (declared.join('|') !== jsModules.join('|')) {
  const moved = declared.filter((d, i) => d !== jsModules[i]);
  console.log(`[reorder] ${man.form}: load order normalised to SOURCE order (${moved.length} module(s) repositioned)`);
}
const hasCss = man.modules.some(m => m.out === 'styles.css');

/* ---- shared addons ----
   OURS, not the vendor bundle's: small purely-additive modules every form
   gets (e.g. the collapsible SECTIONS rail). They sit outside the manifests
   so they never enter the zero-loss proof, and they always load LAST so they
   decorate whatever the form has already built. */
const ADDON_DIR = path.join(ROOT, '.itr-build', 'addons');
const addons = fs.existsSync(ADDON_DIR)
  ? fs.readdirSync(ADDON_DIR).filter(f => f.endsWith('.js')).sort()
  : [];

const scriptTags = [...jsModules, ...addons.map(a => `src/${a}`)]
  .map(f => `<script src="${f}"></script>`).join('\n');
// The shared Yukti 360 theme (navy design system) loads after each form's own
// styles and re-points its colour variables — CSS only, no effect on the JS.
// Kept here so a re-split does not silently drop it from the loaders.
const cssTag = hasCss
  ? `<link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="../yukti-theme.css">`
  : `<link rel="stylesheet" href="../yukti-theme.css">`;

/* Inject: replace the original <style>...</style> with the css link, and the
   original <script>...</script> with the ordered script tags. The shell slice
   excludes style/script bodies, so we splice by marker. */
let idx = shellLines;
if (/<style>/.test(idx)) idx = idx.replace(/<style>[\s\S]*?<\/style>/, cssTag);
else if (/<\/head>/.test(idx)) idx = idx.replace('</head>', `${cssTag}\n</head>`);
if (/<script>/.test(idx)) idx = idx.replace(/<script>[\s\S]*?<\/script>/, scriptTags);
else if (/<\/body>/.test(idx)) idx = idx.replace('</body>', `${scriptTags}\n</body>`);
else idx += '\n' + scriptTags;

fs.writeFileSync(path.join(outDir, 'index.html'), idx, 'utf8');
written.unshift({ out: 'index.html', bytes: Buffer.byteLength(idx, 'utf8'), lines: idx.split('\n').length });

/* ---------- 4. copy the shared addons in ---------- */
for (const a of addons) {
  const body = fs.readFileSync(path.join(ADDON_DIR, a), 'utf8');
  fs.writeFileSync(path.join(outDir, 'src', a), body, 'utf8');
  written.push({ out: `src/${a}`, bytes: Buffer.byteLength(body, 'utf8'), lines: body.split('\n').length });
}
if (addons.length) console.log(`[addon] ${man.form}: +${addons.length} shared addon(s) -> ${addons.join(', ')}`);

/* ---------- 5. emit a load-order file the verifier reuses ---------- */
fs.writeFileSync(path.join(outDir, 'src', '_loadorder.json'), JSON.stringify(jsModules, null, 2), 'utf8');

console.log(`[ok] ${man.form}: wrote ${written.length} files -> ${path.relative(ROOT, outDir)}`);
for (const w of written) console.log(`      ${String(w.lines).padStart(6)} lines  ${String(w.bytes).padStart(9)} B  ${w.out}`);
