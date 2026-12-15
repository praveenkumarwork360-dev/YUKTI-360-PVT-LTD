export const meta = {
  name: 'itr-validators-gapcheck-tests',
  description: 'Build 13 per-(ITR,AY) mandatory validators from official schemas+rules, verify gap map per form, test form filling per tool',
  phases: [
    { title: 'Validators', detail: '13 agents — one per (form, AY), each writes its own module' },
    { title: 'Gap Check', detail: '13 agents — per (form, AY) vs its exact schema, check only' },
    { title: 'Form Tests', detail: '13 agents — Playwright fill/validate/build per tool' },
  ],
}

const ROOT = 'D:/Downloads/CA_studio/CA_studio'
const SCHEMA_DIR = 'D:/Downloads/CA_studio/actual itr forms schema'

const COMBOS = [
  { form: 'itr1', n: 1, year: '2025', ay: '2025-26', schema: 'ITR-1_2025_Main_V1.2.json',     rules: 'ITR-1_ValidationRules_AY2025-26_V1.1.md', tool: 'itr1-2025-26.html' },
  { form: 'itr2', n: 2, year: '2025', ay: '2025-26', schema: 'ITR-2_2025_Main_V1.2 (1).json', rules: 'ITR-2_ValidationRules_AY2025-26_V1.0.md', tool: 'itr2-2025-26.html' },
  { form: 'itr3', n: 3, year: '2025', ay: '2025-26', schema: 'ITR-3_2025_Main_V1.3 (1).json', rules: 'ITR-3_ValidationRules_AY2025-26_V1.0.md', tool: 'itr3-2025-26.html' },
  { form: 'itr4', n: 4, year: '2025', ay: '2025-26', schema: 'ITR-4_2025_Main_V1.3_0.json',   rules: 'ITR-4_ValidationRules_AY2025-26_V1.1.md', tool: 'itr4-2025-26.html' },
  { form: 'itr5', n: 5, year: '2025', ay: '2025-26', schema: 'ITR-5_2025_Main_V1.2.json',     rules: 'ITR-5_ValidationRules_AY2025-26_V1.0.md', tool: 'itr5.html' },
  { form: 'itr6', n: 6, year: '2025', ay: '2025-26', schema: 'ITR-6_2025_Main_V1.3.json',     rules: 'ITR-6_ValidationRules_AY2025-26_V1.0.md', tool: 'itr6.html' },
  { form: 'itr7', n: 7, year: '2025', ay: '2025-26', schema: 'ITR-7_2025_Main_V1.1.json',     rules: 'ITR-7_ValidationRules_AY2025-26_V1.0.md', tool: 'itr7.html' },
  { form: 'itr1', n: 1, year: '2026', ay: '2026-27', schema: 'ITR-1_2026_Main_V1.1 (2).json', rules: 'ITR-1_ValidationRules_AY2026-27.md',      tool: 'itr1.html' },
  { form: 'itr2', n: 2, year: '2026', ay: '2026-27', schema: 'ITR-2_2026_Main_V1.1 (1).json', rules: 'ITR-2_ValidationRules_AY2026-27_V1.0.md', tool: 'itr2.html' },
  { form: 'itr3', n: 3, year: '2026', ay: '2026-27', schema: 'ITR-3_2026_Main_V1.1 (1).json', rules: 'ITR-3_ValidationRules_AY2026-27_V1.0.md', tool: 'itr3.html' },
  { form: 'itr4', n: 4, year: '2026', ay: '2026-27', schema: 'ITR-4_2026_Main_V1.1 (1).json', rules: 'ITR-4_ValidationRules_AY2026-27.md',      tool: 'itr4.html' },
  { form: 'itr5', n: 5, year: '2026', ay: '2026-27', schema: 'ITR-5_2026_Main_V1.0 (1).json', rules: 'ITR-5_ValidationRules_AY2026-27_V1.0.md', tool: 'itr5.html' },
  { form: 'itr7', n: 7, year: '2026', ay: '2026-27', schema: 'ITR-7_2026_Main_V0.1 (1).json', rules: 'ITR-7_ValidationRules_AY2026-27_V1.0.md', tool: 'itr7.html' },
]

const BUILDER_SCHEMA = {
  type: 'object',
  properties: {
    form: { type: 'string' }, ay: { type: 'string' }, file: { type: 'string' },
    schemaVersion: { type: 'string' },
    requiredPathsCovered: { type: 'number' },
    rulesEncoded: { type: 'number' },
    tscClean: { type: 'boolean' },
    smokeTested: { type: 'boolean' },
    notes: { type: 'string' },
  },
  required: ['form', 'ay', 'file', 'tscClean', 'notes'],
}

const GAP_SCHEMA = {
  type: 'object',
  properties: {
    form: { type: 'string' },
    ay: { type: 'string' },
    schemaFile: { type: 'string' },
    verdict: { type: 'string', enum: ['gaps-remain', 'mostly-closed', 'closed'] },
    requiredNodesInSchema: { type: 'number' },
    nodesEmitted: { type: 'number' },
    nodesMissing: { type: 'number' },
    stillMissingTop: { type: 'array', items: { type: 'string' } },
    newGapsFound: { type: 'array', items: { type: 'string' } },
    summary: { type: 'string' },
  },
  required: ['form', 'ay', 'verdict', 'summary', 'stillMissingTop'],
}

const TEST_SCHEMA = {
  type: 'object',
  properties: {
    form: { type: 'string' }, ay: { type: 'string' }, tool: { type: 'string' },
    loaded: { type: 'boolean' },
    fieldsFilled: { type: 'number' },
    validatorRan: { type: 'boolean' },
    builderRan: { type: 'boolean' },
    jsonRootOk: { type: 'boolean' },
    nativeButtonsVisibleAtLoad: { type: 'boolean' },
    issues: { type: 'array', items: { type: 'string' } },
  },
  required: ['form', 'ay', 'loaded', 'validatorRan', 'builderRan', 'jsonRootOk', 'issues'],
}

const builderPrompt = (c) => `You are building the OFFICIAL mandatory-field validator for Indian income-tax form ${c.form.toUpperCase()} for assessment year ${c.ay}, inside the repo at ${ROOT}. Work on THIS form-year only, with full care — it has its own schema and its own rules; do not generalise from other forms.

CONTRACT (read first):
- ${ROOT}/src/lib/itr/mandatory/types.ts  — the MandatoryReport/MandatoryChecker contract and shared helpers (at(), isEmpty()).
- ${ROOT}/src/lib/itr/mandatory/index.ts — the registry expecting your module at EXACTLY this path.

SOURCES:
1. Official ITD JSON schema: "${SCHEMA_DIR}/${c.schema}". It may be huge — do NOT read it raw. Write a small node script (put it in the OS temp dir, not the repo) that loads it with JSON.parse and extracts: (a) the schema "version"/title, (b) the RECURSIVE required-property tree starting at the root (follow properties/required/definitions/$ref/items), producing dot-paths like "ITR.ITR${c.n}.PersonalInfo.PAN" — the exported payload root is { ITR: { ITR${c.n}: ... } }, (c) enums/patterns for identity-critical fields (PAN, AY, FormName, Verification). Print the distilled tree as JSON and use it.
2. ITD validation rules: ${ROOT}/docs/itd-validation-rules/${c.rules}. Read it (in chunks if large). Focus on CATEGORY A rules ("return will not be allowed to be uploaded"). Encode every category-A rule that is CHECKABLE ON THE JSON ALONE (mandatory-if conditions, cross-field requirements). Skip rules needing external data (CPC records, e-verification state).
3. For field->UI hints (optional "hint"), the form tool is ${ROOT}/public/tax-utilities/${c.tool} — you may grep it for section names, do not modify it.

DELIVERABLE — write EXACTLY ONE new file: ${ROOT}/src/lib/itr/mandatory/${c.form}-${c.year}.ts
- export const checkMandatory: MandatoryChecker (named export, matching the contract).
- form='${c.form}', ay='${c.ay}', schemaVersion from the schema file.
- checkMandatory(json) must: walk your embedded required-tree against the payload; every required leaf that is absent/empty goes into missing[] with a CA-readable label; category-A rule violations go into errors[] with the rule id; softer findings into warnings[]; ok = no missing && no errors.
- Embed a DISTILLED required-tree (compact const), not the raw schema. Keep the file under ~1500 lines: for repetitive array-item requirements write a helper that checks each element instead of enumerating paths. Prioritise completeness of: root required chain, PersonalInfo/PartA-GEN identity, FilingStatus, Verification block, and the required scalars of every required schedule. For optional-but-conditionally-mandatory schedules use the category-A rules.
- Handle payloads gracefully: json may be undefined/partial — never throw.

HARD RULES: modify NO other repo file. Do not touch other agents' modules. No new dependencies.

VERIFY before reporting:
1. npx tsc --noEmit (from ${ROOT}) must pass. If other agents' modules are missing, that import error in index.ts does NOT appear (dynamic imports) — but YOUR file must be error-free.
2. Smoke-test: compile just your module + types.ts to the OS temp dir (npx tsc src/lib/itr/mandatory/types.ts src/lib/itr/mandatory/${c.form}-${c.year}.ts --outDir <tempdir> --target es2020 --module commonjs --moduleResolution node --esModuleInterop --skipLibCheck) and run a node script that calls checkMandatory({}) and checkMandatory({ITR:{ITR${c.n}:{}}}) — both must return a report with ok=false and a non-empty missing[] (spot-check a few expected paths). Clean up temp files.

Return via StructuredOutput: form, ay, file (repo-relative), schemaVersion, requiredPathsCovered (count of required leaf paths your tree checks), rulesEncoded (count of category-A rules), tscClean, smokeTested, notes (anything the integrator must know).`

const gapPrompt = (c) => `CHECK-ONLY gap verification (change NOTHING, write NO repo files) for ${c.form.toUpperCase()} — assessment year ${c.ay} SPECIFICALLY — in the repo at ${ROOT}. This is one of 13 individual (form, year) checks; judge THIS year's schema against THIS year's tool only.

QUESTION TO ANSWER: using the existing software, can a CA today produce EVERY required part of the official ${c.form.toUpperCase()} ${c.ay} JSON? Where exactly are the gaps?

METHOD:
1. Ground truth = the official schema "${SCHEMA_DIR}/${c.schema}". It may be huge — do NOT read it raw; write a small node script (in the OS temp dir) that JSON.parses it and extracts the recursive REQUIRED-property tree (follow properties/required/definitions/$ref/items) as a list of dot-paths. Count them (requiredNodesInSchema).
2. Current emitter = the JSON builder inside ${ROOT}/public/tax-utilities/${c.tool} (window function like buildItr${c.n}Json / buildJSON / buildITR — locate it). Programmatically (grep/node) check which required node NAMES from step 1 appear in the emitter's output construction. Count nodesEmitted and nodesMissing. Spot-check at least 20 of the highest-impact required schedules by hand to avoid false positives from mere string mentions.
3. Context (secondary, do not trust over your own measurement): ${ROOT}/docs/itr-ui-gap-map/ITR-${c.n}.md and INDEX.md — the 2026-08-05 gap map. Note where your findings differ from the map (newGapsFound = gaps you found that the map missed for this year).

VERDICT for ${c.form.toUpperCase()} ${c.ay}: 'gaps-remain' (material required nodes not emitted), 'mostly-closed' (only minor items), or 'closed' (every required node producible).
Return via StructuredOutput: form ('${c.form}'), ay ('${c.ay}'), schemaFile ('${c.schema}'), verdict, requiredNodesInSchema, nodesEmitted, nodesMissing, stillMissingTop (up to 10 biggest missing schedules/nodes with a word on whether UI captures the data), newGapsFound, summary (3-5 sentences a CA can read about THIS form-year).`

const testPrompt = (c) => `Individually TEST form-filling for ${c.form.toUpperCase()} (AY ${c.ay}) in the repo at ${ROOT}. The tool is a self-contained HTML app served by the running dev server at http://localhost:7777/tax-utilities/${c.tool} — do NOT start/stop any server.

Use Playwright (installed as a devDependency; import { chromium } from 'playwright'). Create your test script as ${ROOT}/.wf-test-${c.form}-${c.year}.mjs (this exact name, nothing else), run it with node from ${ROOT}, and DELETE it when done. Modify no other file.

Test protocol:
1. Load the page; record pageerror/console errors. loaded = page rendered (has form controls).
2. Immediately after navigation, check whether the tool's own native action buttons (#exportJsonBtn, #importAisBtn, #exportBtn — any that exist) are VISIBLE (offsetParent not null / bounding box) BEFORE any shell CSS could hide them → report nativeButtonsVisibleAtLoad (in the real app an injected style hides them only after iframe load, so users see them flash; we want to know if this tool shows them at load).
3. Fill sample data: identity fields first (try ids cl_name, cl_pan, cl_dob, cl_status, asr_name, asr_pan, asr_dob, asr_flat, asr_city, asr_state, asr_pin, asr_mobile, asr_email, vfr_name, vfr_pan — set value + dispatch input and change events). Then open 2-3 drill-ins if present (elements with [data-sf] or .drillcol.sf-open) and fill a few text/number inputs inside, then close (Escape). Count every field successfully filled (its value reads back) → fieldsFilled.
4. Run the tool's own validator: try window functions in order ${JSON.stringify(['validateItr' + c.n, 'validate', 'validateITR' + c.n, 'runValidate'])} → validatorRan = one existed and returned an object; capture up to 5 of its errors into issues.
5. Run the JSON builder: try ${JSON.stringify(['buildItr' + c.n + 'Json', 'buildJSON', 'buildITR', 'buildITR' + c.n + 'Json'])} → builderRan; jsonRootOk = result has an ITR key whose first child is an object. Spot-check that at least one identity value you typed (PAN or name) appears somewhere in the JSON string; if not, add an issue "typed identity not reflected in built JSON".
6. Anything broken (field rejects input, drill-in won't open, validator/builder throws, page error) → issues[] (max 12, specific).

Return via StructuredOutput: form, ay, tool, loaded, fieldsFilled, validatorRan, builderRan, jsonRootOk, nativeButtonsVisibleAtLoad, issues.`

log('Launching 39 agents: 13 validator builders, 13 per-(form,AY) gap verifiers, 13 form testers')

const results = await parallel([
  ...COMBOS.map((c) => () =>
    agent(builderPrompt(c), { label: `build:${c.form}-${c.year}`, phase: 'Validators', schema: BUILDER_SCHEMA })
      .then((r) => ({ kind: 'builder', r }))),
  ...COMBOS.map((c) => () =>
    agent(gapPrompt(c), { label: `gap:${c.form}-${c.year}`, phase: 'Gap Check', schema: GAP_SCHEMA })
      .then((r) => ({ kind: 'gap', r }))),
  ...COMBOS.map((c) => () =>
    agent(testPrompt(c), { label: `test:${c.form}-${c.year}`, phase: 'Form Tests', schema: TEST_SCHEMA })
      .then((r) => ({ kind: 'test', r }))),
])

const ok = results.filter(Boolean)
return {
  builders: ok.filter((x) => x.kind === 'builder').map((x) => x.r),
  gaps: ok.filter((x) => x.kind === 'gap').map((x) => x.r),
  tests: ok.filter((x) => x.kind === 'test').map((x) => x.r),
  dropped: results.length - ok.length,
}