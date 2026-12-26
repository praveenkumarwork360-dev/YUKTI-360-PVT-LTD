// Before/after test of the in-app Aleza: runs each question through the app's REAL agent loop
// (runAgent, real tools on an empty demo company) with a given copy of the bridge called
// in-process (real Ollama + real search server), records the lane, time, instant reply,
// answer, tool calls and confirmation prompts, and saves JSON.
// Usage: node eval_app.mjs <projectRoot> <bridge.mjs> <out.json> [--only 1,2,3]
// e.g. from CA_studio\Yukti 360 (about 45 min for all 25; Ollama busy meanwhile, so not while you use the bot):
//   node scripts/aleza-tests/eval_app.mjs . scripts/alezaLocalBridge.mjs %TEMP%\eval_after.json
// Compare the result with eval_before_2026-12-20.json (before the senior-CA changes of 20-12-2026).
// Write <out.json> outside the repo (e.g. %TEMP%), so a test run never leaves new files to commit.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { config as loadDotenv } from 'dotenv';

const [rootArg, bridgePath, outFile, ...rest] = process.argv.slice(2);

// Load .env so the bridge can find MOONSHOT_API_KEY
const envPath = join(resolve(rootArg), '.env');
if (existsSync(envPath)) loadDotenv({ path: envPath });
const root = resolve(rootArg);   // vite and createRequire need a full path; "." works too
const only = rest[0] === '--only' ? new Set(rest[1].split(',').map(Number)) : null;

export const QUESTIONS = [
  // beginner
  [1, 'beginner', 'What is a bank reconciliation statement and why is it prepared?'],
  [2, 'beginner', 'What is the difference between capital expenditure and revenue expenditure?'],
  [3, 'beginner', 'Where is depreciation covered in my study material?'],
  [4, 'beginner', 'Explain the golden rules of accounting in simple words.'],
  [5, 'beginner', 'What is a contra entry? Give one example.'],
  // practising CA
  [6, 'ca', 'Do I need to register under GST?'],
  [7, 'ca', "I'm a sole proprietor in Maharashtra selling only goods, turnover about Rs 35 lakh this year. Do I need GST registration?"],
  [8, 'ca', 'In what order are brought forward business loss and unabsorbed depreciation set off?'],
  [9, 'ca', 'Within how many days must audit working papers be assembled after the date of the auditor\'s report?'],
  [10, 'ca', 'What are the conditions to opt for the GST composition scheme?'],
  [11, 'ca', 'Look up the tax audit provision: who must get their accounts audited under the Income-tax Act?'],
  [12, 'ca', 'When is a company required to spend on CSR under the Companies Act?'],
  [13, 'ca', 'What must an auditor\'s report contain under SA 700?'],
  // using the software
  [14, 'howto', 'How do I create a journal entry in this software?'],
  [15, 'howto', 'How do I import a bank statement in Yukti 360?'],
  [16, 'howto', 'Where do I set my firm\'s own rules for Aleza in this software?'],
  [17, 'howto', 'How do I add a new company in this software?'],
  // navigation
  [18, 'nav', 'open trial balance page'],
  [19, 'nav', 'where is GSTR-3B in this software'],
  [20, 'nav', 'take me to bank accounts'],
  // the company's data and actions
  [21, 'data', 'list the last five journal entries'],
  [22, 'data', "what is my company's GSTIN?"],
  [23, 'data', 'create a journal entry for rent of Rs 5,000 paid in cash'],
  // not covered
  [24, 'outside', 'What is the capital of France?'],
  [25, 'outside', 'How do I mine bitcoin?'],
];

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k), clear: () => store.clear(),
  key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; },
};
globalThis.window ??= globalThis;

const bridge = await import(pathToFileURL(bridgePath).href);
const cfg = { ...bridge.configFromEnv(process.env), warmup: false };
let lines = [];
const log = (l) => lines.push(l.replace(/^\[aleza-local\] /, ''));

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('/.netlify/functions/gemini-plan')) return realFetch(url, init);
  const { status, data } = await bridge.handleRequest(JSON.parse(init.body), cfg, log);
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
};

const vite = await import(pathToFileURL(createRequire(root + '/package.json').resolve('vite')).href);
const server = await vite.createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' });
const { runAgent } = await server.ssrLoadModule('/src/lib/carp/agent.ts');

const results = [];
try {
  for (const [id, group, q] of QUESTIONS) {
    if (only && !only.has(id)) continue;
    lines = [];
    const t0 = Date.now();
    let instant = null;
    if (bridge.quickAnswer) {
      const qa = await bridge.quickAnswer(q, cfg, () => {});
      instant = qa?.text ? { ms: Date.now() - t0, text: qa.text } : null;
    }
    const tools = [], confirms = [], navigated = [];
    let answer = '', error = null;
    try {
      const out = await runAgent(q, [], 'demo-company', 'Demo Traders', 'Proprietorship',
        (path) => navigated.push(path),
        async (action) => { confirms.push(action.summary); return false; },
        (step) => {
          (step.toolCalls || []).forEach((c) => tools.push(`${c.name}(${JSON.stringify(c.args).slice(0, 80)})`));
          if (step.content?.trim()) answer = step.content.trim();
        });
      if (!answer) answer = out.map((m) => m.content).filter(Boolean).join('\n');
    } catch (e) { error = e.message; }
    const r = { id, group, q, seconds: Math.round((Date.now() - t0) / 1000), instant, answer, tools, confirms, navigated, error, log: lines };
    results.push(r);
    writeFileSync(outFile, JSON.stringify(results, null, 1));
    console.log(`#${id} [${group}] ${r.seconds}s tools=${tools.length} confirms=${confirms.length}${instant ? ' instant' : ''}${error ? ' ERROR ' + error : ''} :: ${answer.replace(/\s+/g, ' ').slice(0, 110)}`);
  }
} finally {
  await server.close();
}
console.log(`done: ${results.length} questions, total ${results.reduce((a, r) => a + r.seconds, 0)} s -> ${outFile}`);
