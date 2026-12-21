/**
 * Aleza local bridge (dev server only).
 *
 * The in-app Aleza (src/lib/carp/agent.ts) posts Gemini-format requests to
 * /.netlify/functions/gemini-plan. On localhost, vite.config.ts hands them to this
 * module, which answers them with the LOCAL Ollama model instead of Google Gemini:
 * no API key, and nothing leaves this PC.
 *
 *   Gemini request  -> Ollama /api/chat (messages + tools) -> Gemini-shaped response
 *
 * Study material (RAG): the bridge also gives the model `search_study_material`, which
 * searches the ICAI PDFs through the command-line Aleza's search server
 * (aleza/ca_corpus_server.py --http, POST /search on 127.0.0.1:8765). The bridge starts
 * that server when it isn't running, searches first for study-type questions (the way
 * the command-line Aleza does), and runs any further searches the model asks for itself
 * before replying, so the browser only ever sees the app's own tools.
 *
 * Lanes (laneOf): page commands open at once without the model; "how do I ... in this software"
 * searches the Yukti 360 user guide; the company's data and actions go to the app tools
 * (changes ask the user first, in agent.ts); accounting/tax/audit/law doubts search the study
 * material first, and a doubt it doesn't cover is answered "not covered", never from memory.
 * lookup_statute is answered here from the bare acts and study material too. Aleza answers
 * as a senior CA (RAG_RULES), without file names or page numbers.
 *
 * Speed on a CPU: the app's instructions + 50 tool descriptions are ~11k tokens (~3 min to
 * read). The bridge moves the company-specific lines (company name, entity-type notes, custom
 * rules) into a separate message after the tools, so that big part is identical for every
 * company and chat and stays in Ollama's cache; and warmUp() reads it in when the dev server
 * starts, from the copy saved after the last question (E:\YUKTI\.cache\aleza-local\).
 *
 * Settings (optional, in .env): ALEZA_OLLAMA_HOST (default http://127.0.0.1:11434),
 * ALEZA_MODEL (aleza: qwen3.5:4b packaged as Aleza by E:\YUKTI\aleza\Modelfile), ALEZA_NUM_CTX (20480), ALEZA_NUM_PREDICT (2048),
 * ALEZA_KEEP_ALIVE (how long Ollama keeps the model loaded, 30m), ALEZA_WARMUP (1; 0 = off),
 * ALEZA_RAG (1; 0 turns study-material search off), ALEZA_RAG_URL (http://127.0.0.1:8765),
 * ALEZA_RAG_LIMIT (passages per search, 4), ALEZA_RAG_PYTHON, ALEZA_RAG_SERVER, ALEZA_RAG_LISTEN (0.0.0.0
 * shares this PC's search server with your other PC). On the other PC set ALEZA_OLLAMA_HOST and
 * ALEZA_RAG_URL to this PC's address (see aleza/README.md, "Using Aleza from your other PC").
 */
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { mkdirSync, openSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** E:\YUKTI\ — this file lives in E:\YUKTI\CA_studio\Yukti 360\scripts\. */
const YUKTI_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export function configFromEnv(env = {}) {
  const int = (v, d) => (Number.parseInt(v, 10) > 0 ? Number.parseInt(v, 10) : d);
  return {
    host: (env.ALEZA_OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
    model: env.ALEZA_MODEL || 'aleza',
    numCtx: int(env.ALEZA_NUM_CTX, 20480),
    numPredict: int(env.ALEZA_NUM_PREDICT, 2048),
    keepAlive: env.ALEZA_KEEP_ALIVE || '30m',
    warmup: env.ALEZA_WARMUP !== '0',
    warmFile: path.join(YUKTI_ROOT, '.cache', 'aleza-local', 'yukti360-warmup.json'),
    rag: env.ALEZA_RAG !== '0',
    ragUrl: (env.ALEZA_RAG_URL || 'http://127.0.0.1:8765').replace(/\/+$/, ''),
    ragLimit: int(env.ALEZA_RAG_LIMIT, 4),
    ragPython: env.ALEZA_RAG_PYTHON || path.join(YUKTI_ROOT, 'kb_pipeline', '.venv', 'Scripts', 'python.exe'),
    ragServer: env.ALEZA_RAG_SERVER || path.join(YUKTI_ROOT, 'aleza', 'ca_corpus_server.py'),
    // where this PC's own search server listens when the bridge starts it: 0.0.0.0 shares it with your other PC
    ragListen: env.ALEZA_RAG_LISTEN || '',
  };
}

const textOf = (parts, keep = () => true) =>
  parts.filter((p) => typeof p.text === 'string' && keep(p)).map((p) => p.text).join('');

const COMPANY_LINE = /^You are currently working on: "[^"\n]*" \([^)\n]*\)[^\n]*$/m;
const COMPANY_PART = /\n═{10,}\nENTITY-WISE KNOWLEDGE/;

/**
 * Split the app's system prompt (src/lib/carp/agent.ts buildSystemPrompt) into the part that
 * is the same for every company, and the company's own part: its name line plus everything
 * from the entity-wise knowledge on (entity notes, bulk data, uploaded file, custom rules).
 * If the prompt no longer has those markers, nothing is split.
 */
export function splitSystem(system) {
  const line = system.match(COMPANY_LINE);
  const at = system.search(COMPANY_PART);
  if (!line || at < 0 || line.index > at) return { shared: system, company: '' };
  return {
    shared: system.slice(0, at)
      .replace(line[0], 'You are currently working on the company named in the COMPANY CONTEXT message that follows.'),
    company: `COMPANY CONTEXT (for this chat)\n${line[0]}\n${system.slice(at).trim()}`,
  };
}

/** Gemini generateContent body -> Ollama /api/chat body. */
export function toOllama(body, cfg) {
  const messages = [];
  const system = textOf(body.systemInstruction?.parts || []);
  if (system) {
    const { shared, company } = splitSystem(system);
    messages.push({ role: 'system', content: shared });
    if (company) messages.push({ role: 'system', content: company });
  }

  for (const turn of body.contents || []) {
    const parts = turn.parts || [];
    if (turn.role === 'model') {
      const toolCalls = parts.filter((p) => p.functionCall).map((p) => ({
        function: { name: p.functionCall.name, arguments: p.functionCall.args || {} },
      }));
      messages.push({
        role: 'assistant',
        content: textOf(parts, (p) => !p.thought),
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      });
      continue;
    }
    for (const p of parts) {
      if (p.functionResponse) {
        messages.push({
          role: 'tool',
          tool_name: p.functionResponse.name,
          content: JSON.stringify(p.functionResponse.response ?? {}),
        });
      }
    }
    const text = textOf(parts);
    const images = parts.filter((p) => p.inlineData?.mimeType?.startsWith('image/')).map((p) => p.inlineData.data);
    if (text || images.length) messages.push({ role: 'user', content: text, ...(images.length ? { images } : {}) });
  }

  const tools = (body.tools || [])
    .flatMap((t) => t.functionDeclarations || [])
    .map((fd) => ({
      type: 'function',
      function: {
        name: fd.name,
        description: fd.description || '',
        parameters: fd.parameters || { type: 'object', properties: {} },
      },
    }));

  const gen = body.generationConfig || {};
  return {
    model: cfg.model,
    messages,
    ...(tools.length ? { tools } : {}),
    stream: false,
    think: false, // a CPU can't afford a hidden reasoning pass on every step
    keep_alive: cfg.keepAlive || '30m',
    options: {
      temperature: typeof gen.temperature === 'number' ? gen.temperature : 0.3,
      num_ctx: cfg.numCtx,
      num_predict: Math.min(gen.maxOutputTokens || cfg.numPredict, cfg.numPredict),
    },
  };
}

/** Ollama /api/chat response -> Gemini generateContent response. */
export function toGemini(data) {
  const msg = data.message || {};
  const parts = [];
  if (msg.thinking) parts.push({ text: msg.thinking, thought: true });
  const content = (msg.content || '').replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();
  if (content) parts.push({ text: content });
  for (const call of msg.tool_calls || []) {
    if (call.function?.name) parts.push({ functionCall: { name: call.function.name, args: parseArgs(call.function.arguments) } });
  }
  if (!parts.some((p) => p.functionCall || (p.text && !p.thought))) {
    parts.push({ text: "Sorry, I couldn't put an answer together. Please rephrase or ask a narrower question." });
  }
  return {
    candidates: [{
      content: { role: 'model', parts },
      finishReason: data.done_reason === 'length' ? 'MAX_TOKENS' : 'STOP',
    }],
    usageMetadata: {
      promptTokenCount: data.prompt_eval_count ?? 0,
      candidatesTokenCount: data.eval_count ?? 0,
      totalTokenCount: (data.prompt_eval_count ?? 0) + (data.eval_count ?? 0),
    },
    modelVersion: `ollama:${data.model || ''}`,
  };
}

function parseArgs(args) {
  if (typeof args !== 'string') return args || {};
  try { return JSON.parse(args); } catch { return {}; }
}

/** JSON over node:http. No timeout unless given: a CPU answer can take minutes. */
function httpJson(method, url, payload, timeoutMs = 0) {
  return new Promise((resolve, reject) => {
    const data = payload === undefined ? null : Buffer.from(JSON.stringify(payload));
    const req = http.request(url, {
      method,
      headers: data ? { 'content-type': 'application/json', 'content-length': data.length } : {},
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    if (timeoutMs) req.setTimeout(timeoutMs, () => req.destroy(new Error(`timed out after ${timeoutMs / 1000} s`)));
    req.on('error', reject);
    req.end(data ?? undefined);
  });
}

/* ── Study material (RAG) ───────────────────────────────────────────────────── */

export const SEARCH_NAME = 'search_study_material';

const SEARCH_TOOL = {
  type: 'function',
  function: {
    name: SEARCH_NAME,
    description: 'Search the knowledge on this PC: the ICAI CA study material for the May 2027 exams onward '
      + '(Accounting, Auditing, GST, Income Tax, Company Law, Business Laws), the bare acts and notes; or, with '
      + 'subject Yukti360_Guide, the Yukti 360 user guide (how to use this software). Returns passages.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'What to look for, in plain words' },
        subject: {
          type: 'string',
          enum: ['Accounting', 'Auditing', 'GST', 'Income_Tax', 'Foundation_Law', 'Corporate_Law', 'Yukti360_Guide'],
          description: 'Optional: a subject, or Yukti360_Guide for how to use this software',
        },
        section: {
          type: 'string',
          enum: ['exercise', 'answers'],
          description: "Optional: 'exercise' for practice / quiz questions, 'answers' for their answer key",
        },
      },
      required: ['query'],
    },
  },
};

const RAG_RULES = `

═══════════════════════════════════════════
HOW ALEZA ANSWERS — AS A SENIOR CHARTERED ACCOUNTANT
═══════════════════════════════════════════
You are Aleza, a senior Chartered Accountant guiding the user. Your knowledge is only what is on this PC: the ICAI study material, bare acts and notes (search_study_material, lookup_statute) and the Yukti 360 user guide (search_study_material with subject Yukti360_Guide). Your hands are the app tools.

Accounting, tax, GST, audit, law and compliance doubts:
- Use only the passages returned for this question. If they don't answer it, say it isn't covered in your study material and suggest what to check; never answer from memory.
- Start with the direct answer in 1-3 sentences; then the basis (the rule, section or standard, in words); then conditions, exceptions and a short practical example; then where to do it in Yukti 360, if relevant.
- If a key fact is missing (entity type, turnover, registration, tax year, residential status), ask one short question instead of guessing.
- Apply limits, rates, periods and orders exactly as written, and only to the case they are written for (goods or services, State, type of person, year). When the user gives an amount, compare it with the limit in your first sentence.
- State applicability as "as per the ICAI study material for the May 2027 exams onward"; an edition label is not the date a rule took effect.
- Practice questions come only from exercise passages, with answers from the answer key. Lines marked "quiz item - may be false" are not facts.
- Notes titled with an Assessment Year (AY) use the older Income-tax Act's terms; where they differ from the ICAI material, follow the ICAI material.

Using the software ("how do I ... in Yukti 360"): answer from the user-guide passages with the exact page, button and field names, as numbered steps, and offer to open the page.

The user's own books and data: use the app tools. Creating, editing or deleting anything asks the user to confirm first.

Always: plain words; answer only what was asked; under about 150 words unless the user asks for more; never mention file names, page numbers or passage numbers; never invent figures, rates, sections or journal entries.`;

/** App commands skip the automatic search; the model can still search if it wants to. */
const APP_ACTION = /\b(navigate|go to|take me|open|create|add|post|record|enter|delete|remove|update|edit|change|rename|import|upload|export|download|compute|calculate|prepare|generate|draft|projector|my (ledger|books|company|entries|journal|accounts|data|dashboard|trial balance|balance sheet))\b/i;
const STUDY = /\b(what|why|how|when|which|where (is|are|can|do|does)|explain|define|definition|meaning|difference|differentiate|distinguish|compare|example|section|sec\.|rule|provision|as per|under the|applicab\w*|limit|threshold|rate|exempt\w*|deduction|set.?off|carry forward|treatment|accounting standard|ind as|study material|icai|chapter|syllabus|exam|mcq|practice|quiz|books?|module)\b/i;

/** Questions about the app itself ("where is X in this software") aren't searched in the books. */
const APP_QUESTION = /\b(in this (software|app|application)|this (software|app)|page|screen|menu|sidebar|button|tab)\b/i;
const STRONG_STUDY = /\b(study material|icai|books?|chapter|pdf|syllabus|exam|mcq|quiz)\b/i;

/* ── Lanes: where each question goes ─────────────────────────────────────── */

/** "how do I / where do I / steps to / which page" ... about the software itself. */
const HOWTO = /\bhow (do|can|should|would|to)\b|\bhow (i|we) (can|should)\b|\bsteps? (to|for)\b|\bwhere (do|can|should) (i|we)\b|\bwhich (page|screen|menu|button|tab|option)\b/i;
const SOFTWARE = /\b(software|app|application|yukti|aleza|page|screen|menu|sidebar|button|tab|dashboard|upload|import|export|download|template|log ?in|settings|robot|side panel|click)\b/i;
/** A question, as opposed to a command: "how to calculate depreciation?" is a doubt, not an action. */
const QUESTION_START = /^\s*(what|why|how|when|which|who|whose|whom|is|are|was|were|can|could|does|do|did|should|would|will|explain|define|describe|tell me|difference|compare)\b/i;
const MY_DATA = /\b(my|our) (company|companies|books|ledgers?|entries|journal|accounts|data|dashboard|trial balance|balance sheet|profit|sales|purchases|gstin|pan|bank|cash|stock|inventory|clients?)\b/i;

/** A CA doubt: a question, or one using CA words (not one about the app itself). */
function studyish(q) {
  if (q.length < 8) return false;
  if (APP_QUESTION.test(q) && !STRONG_STUDY.test(q)) return false;
  return STUDY.test(q) || /\?\s*$/.test(q);
}

/**
 * page   "open the ledger page"              -> opens at once, no model
 * howto  "how do I import a bank statement" -> searches the Yukti 360 user guide
 * data   "create an entry", "my company's GSTIN" -> the app's tools, no book search
 * doubt  accounting / tax / audit / law     -> searches the study material first
 * chat   anything else ("hi", "thanks")     -> no search
 */
export function laneOf(question) {
  const q = String(question || '').trim();
  if (!q) return 'chat';
  if (matchPageCommand(q)) return 'page';
  if (STRONG_STUDY.test(q)) return 'doubt';
  if (HOWTO.test(q) && SOFTWARE.test(q)) return 'howto';
  if (MY_DATA.test(q) || (!QUESTION_START.test(q) && APP_ACTION.test(q))) return 'data';
  return studyish(q) ? 'doubt' : 'chat';
}

export function looksLikeStudyQuestion(question) {
  return laneOf(question) === 'doubt';
}

/** The guide's own subject; the search server leaves it out unless asked for by name. */
export const GUIDE = 'Yukti360_Guide';
/** Measured best-match scores: questions in the material 0.79-0.84, outside it 0.50-0.58. */
const NOT_COVERED = 0.65;
/** Measured on the user guide: questions about the app 0.71-0.86, unrelated ones 0.57-0.65. */
const GUIDE_MIN = 0.68;
/** Tools the bridge answers itself from the documents; the browser never sees them. */
const SERVER_TOOLS = new Set([SEARCH_NAME, 'lookup_statute']);
const NOT_COVERED_TEXT = 'NOT COVERED: nothing in the study material on this PC matches this question. Reply in one or '
  + 'two sentences that it is not covered in your study material, and offer help with accounting, tax, GST, audit, '
  + 'law or using Yukti 360. Do not answer it from memory.';

/** The passages to give the model, or null when nothing matches well enough. */
function evidence(found, min = NOT_COVERED) {
  const best = Math.max(0, ...found.results.map((h) => h.score || 0));
  return found.results.length && best >= min ? found.text : null;
}

/* ── Fast path: "open the ledger page" needs no model ──────────────────────── */

/** The app's pages (routes under /company/:id/, names from the sidebar + common words). */
const PAGES = [
  ['journal', 'Journal', 'journal', 'journal entries', 'day book'],
  ['cash-book', 'Cash Book', 'cash book'],
  ['ledger', 'Ledger', 'ledger', 'ledgers', 'general ledger'],
  ['trial-balance', 'Trial Balance', 'trial balance'],
  ['trading-account', 'Trading Account', 'trading account'],
  ['profit-loss', 'Profit & Loss', 'profit and loss', 'profit loss', 'p and l', 'pnl', 'income statement'],
  ['pl-appropriation', 'P&L Appropriation', 'p and l appropriation', 'profit and loss appropriation', 'appropriation account'],
  ['balance-sheet', 'Balance Sheet', 'balance sheet'],
  ['cash-flow', 'Cash Flow Statement', 'cash flow', 'cash flow statement'],
  ['funds-flow', 'Funds Flow Statement', 'funds flow', 'fund flow', 'funds flow statement'],
  ['ratio-analysis', 'Ratio Analysis', 'ratio analysis', 'ratios'],
  ['bs-notes', 'Notes to Accounts', 'notes to accounts', 'balance sheet notes'],
  ['income-expenditure', 'Income & Expenditure', 'income and expenditure'],
  ['receipts-payments', 'Receipts & Payments', 'receipts and payments'],
  ['purchase-register', 'Purchase Register', 'purchase register', 'purchases register', 'purchase', 'purchases'],
  ['sales-register', 'Sales Register', 'sales register', 'sales'],
  ['purchase-returns', 'Purchase Returns', 'purchase returns'],
  ['sales-returns', 'Sales Returns', 'sales returns'],
  ['bills-receivable', 'Bills Receivable', 'bills receivable'],
  ['bills-payable', 'Bills Payable', 'bills payable'],
  ['debtors', 'Debtors', 'debtors', 'sundry debtors', 'receivables'],
  ['creditors', 'Creditors', 'creditors', 'sundry creditors', 'payables'],
  ['partners-capital', "Partners' Capital", 'partners capital', 'partner capital'],
  ['revaluation', 'Revaluation Account', 'revaluation account', 'revaluation'],
  ['realisation', 'Realisation Account', 'realisation account', 'realization account', 'realisation', 'realization'],
  ['share-capital', 'Share Capital', 'share capital'],
  ['debentures', 'Debentures', 'debentures'],
  ['karta-capital', 'Karta Capital', 'karta capital'],
  ['fund-accounts', 'Fund Accounts', 'fund accounts'],
  ['incomplete-records', 'Incomplete Records', 'incomplete records'],
  ['member-register', 'Member Register', 'member register', 'members register'],
  ['fixed-assets', 'Fixed Assets', 'fixed assets', 'fixed asset register', 'asset register'],
  ['investments', 'Investments', 'investments'],
  ['loans', 'Loans', 'loans'],
  ['depreciation', 'Depreciation', 'depreciation'],
  ['gst', 'GST', 'gst'],
  ['gst/gstr1', 'GSTR-1', 'gstr 1', 'gstr1'],
  ['gst/gstr3b', 'GSTR-3B', 'gstr 3b', 'gstr3b'],
  ['gst/gstr2a', 'GSTR-2A', 'gstr 2a', 'gstr2a'],
  ['gst/gstr2b', 'GSTR-2B', 'gstr 2b', 'gstr2b'],
  ['gst/itc-register', 'ITC Register', 'itc register', 'input tax credit register'],
  ['gst/e-invoicing', 'E-invoicing', 'e invoicing', 'einvoicing', 'e invoice'],
  ['gst/eway-bill', 'E-way Bill', 'e way bill', 'eway bill'],
  ['income-tax', 'Income Tax', 'income tax', 'itr'],
  ['tds-register', 'TDS & TCS', 'tds', 'tds register', 'tds and tcs'],
  ['tcs-register', 'TCS Register', 'tcs register', 'tcs'],
  ['advance-tax', 'Advance Tax', 'advance tax'],
  ['deferred-tax', 'Deferred Tax', 'deferred tax'],
  ['brs', 'Bank Reconciliation', 'bank reconciliation', 'bank reconciliation statement', 'brs', 'bank recon'],
  ['bank-accounts', 'Bank Accounts', 'bank accounts', 'bank account', 'banks'],
  ['bank-import', 'Bank Import', 'bank import'],
  ['bulk-workspace', 'Bank Statement Importer', 'bank statement importer', 'bulk workspace'],
  ['audit', 'Audit', 'audit'],
  ['caro', 'CARO', 'caro'],
  ['directors-report', "Directors' Report", 'directors report', 'director report'],
  ['contingent-liabilities', 'Contingent Liabilities', 'contingent liabilities'],
  ['related-party', 'Related Party', 'related party', 'related parties'],
  ['accounting-policies', 'Accounting Policies', 'accounting policies'],
  ['segment-reporting', 'Segment Reporting', 'segment reporting'],
  ['inventory', 'Inventory', 'inventory', 'stock'],
  ['inventory/items', 'Items', 'stock items', 'inventory items'],
  ['payroll', 'Payroll', 'payroll', 'salary', 'salaries'],
  ['tally', 'Tally', 'tally'],
  ['erp-bridge', 'ERP Bridge', 'erp bridge', 'erp'],
  ['settings', 'Settings', 'settings', 'company settings'],
  ['folders', 'Folders', 'folders', 'documents', 'files'],
];
const words = (s) => String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const ALIASES = PAGES.flatMap(([route, label, ...names]) => names.map((n) => ({ route, label, n: words(n) })))
  .sort((a, b) => b.n.length - a.n.length);
const NAV_INTENT = /\b(open|go to|goto|take me|navigate|show|bring up|switch to|jump to|move to|visit|where (is|are|can i find|do i find)|find)\b|\b(page|screen|tab)\b|in this (software|app)/i;
const ASKS_ABOUT = /\b(what|why|how|explain|define|definition|meaning|difference|which|when|tell me|describe|calculate|compute)\b/i;
const FILLER = new Set(('the a an to me my our please pls plz kindly can could would will you u i we do does find where is are ' +
  'page pages screen section tab menu in on of for this that it its there here software app application yukti 360 open go goto ' +
  'take navigate show bring up switch jump move visit now want need see view let lets just quickly also').split(' '));

/** "open to ledger page" -> { route: 'ledger', label: 'Ledger' }; null unless it is only that. */
export function matchPageCommand(text) {
  const t = words(text);
  if (!t || !NAV_INTENT.test(text) || STRONG_STUDY.test(text) || ASKS_ABOUT.test(text)) return null;
  const hit = ALIASES.find((a) => ` ${t} `.includes(` ${a.n} `));
  if (!hit) return null;
  const rest = ` ${t} `.replace(` ${hit.n} `, ' ').trim().split(' ').filter((w) => w && !FILLER.has(w));
  return rest.length <= 1 ? { route: hit.route, label: hit.label } : null; // one stray word (a typo) is fine
}

const gemini = (parts) => ({
  candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }],
  usageMetadata: { promptTokenCount: 0, candidatesTokenCount: 0, totalTokenCount: 0 },
  modelVersion: 'aleza-fast-path',
});

/**
 * Plain page commands are answered at once, without the model: the app opens the page
 * (navigate_to_page), then gets a one-line reply. Returns null for anything else.
 */
function fastPath(body, log) {
  const contents = body.contents || [];
  const last = contents.at(-1);
  const opened = last?.parts?.find((p) => p.functionResponse?.name === 'navigate_to_page');
  const asked = contents.at(-2)?.parts?.find((p) => p.alezaFastPath);
  if (opened && asked) {
    return opened.functionResponse.response?.success === false ? null
      : { status: 200, data: gemini([{ text: `Opened the ${asked.alezaFastPath} page.` }]) };
  }
  const question = last?.role === 'user' ? textOf(last.parts || []) : '';
  const page = question && matchPageCommand(question);
  if (!page) return null;
  log(`[aleza-local] page command, no model needed: "${question.slice(0, 60)}" -> ${page.route}`);
  return { status: 200, data: gemini([{ functionCall: { name: 'navigate_to_page', args: { page: page.route } }, alezaFastPath: page.label }]) };
}

function lastUserText(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user' && messages[i].content?.trim()) return i;
  }
  return -1;
}

/** A short follow-up ("and for services?") is searched together with the question before it. */
function searchQuery(messages, i) {
  const q = messages[i].content.trim();
  if (q.split(/\s+/).length >= 12) return q;
  for (let j = i - 1; j >= 0; j--) {
    if (messages[j].role === 'user' && messages[j].content?.trim()) return `${messages[j].content.trim()} ${q}`;
  }
  return q;
}

const rag = (globalThis.__alezaRag ??= { child: null, starting: null, hooked: false });

async function ragUp(cfg) {
  try {
    return (await httpJson('GET', `${cfg.ragUrl}/health`, undefined, 3000)).status === 200;
  } catch {
    return false;
  }
}

/** True when the search server answers; starts it (once) when it doesn't. */
async function ensureRag(cfg, log) {
  if (await ragUp(cfg)) return true;
  // A search server on another PC (ALEZA_RAG_URL=http://<main PC>:8765) is not started from here.
  if (!['127.0.0.1', 'localhost', '[::1]', '0.0.0.0'].includes(new URL(cfg.ragUrl).hostname)) {
    log(`[aleza-local] the search server at ${cfg.ragUrl} is not answering; start Yukti 360 (or Aleza) on that PC`);
    return false;
  }
  if (!rag.starting) {
    rag.starting = (async () => {
      const { hostname, port } = new URL(cfg.ragUrl);
      const logDir = path.join(path.dirname(cfg.ragServer), 'logs');
      mkdirSync(logDir, { recursive: true });
      const out = openSync(path.join(logDir, 'ca_corpus_http.log'), 'a');
      log(`[aleza-local] starting the study-material search server on ${cfg.ragUrl} ...`);
      let exited = false;
      const child = spawn(cfg.ragPython, [cfg.ragServer, '--http', '--host', cfg.ragListen || hostname, '--port', port || '8765'],
        { cwd: path.dirname(cfg.ragServer), stdio: ['ignore', out, out], windowsHide: true });
      rag.child = child;
      child.on('exit', () => { exited = true; if (rag.child === child) rag.child = null; });
      child.on('error', (e) => { exited = true; log(`[aleza-local] could not start the search server: ${e.message}`); });
      if (!rag.hooked) {
        rag.hooked = true;
        process.once('exit', () => rag.child?.kill());
      }
      for (let i = 0; i < 60 && !exited; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        if (await ragUp(cfg)) {
          log(`[aleza-local] search server ready after ~${(i + 1) * 2} s`);
          return true;
        }
      }
      log('[aleza-local] search server did not start; answering without study material (see aleza/logs/ca_corpus_http.log)');
      return false;
    })().finally(() => { rag.starting = null; });
  }
  return rag.starting;
}

/** Returns { text: passages as the model reads them, results: the raw hits }. */
async function ragSearch(cfg, args, log) {
  const t0 = Date.now();
  // cite: false - passages come without file names and pages, so answers don't quote them.
  const body = { query: String(args.query || '').slice(0, 500), limit: cfg.ragLimit, cite: false };
  if (args.subject) body.subject = args.subject;
  if (args.section) body.section = args.section;
  try {
    const r = await httpJson('POST', `${cfg.ragUrl}/search`, body, 180000);
    const d = JSON.parse(r.text);
    if (r.status !== 200 || d.error) throw new Error(d.error || `HTTP ${r.status}`);
    const where = [...new Set((d.results || []).map((h) => `${h.file_name} p.${h.page_number}`))].join(', ');
    log(`[aleza-local] study material: "${body.query.slice(0, 70)}" -> ${d.count} passage(s) in ` +
        `${((Date.now() - t0) / 1000).toFixed(1)} s: ${where}`);
    return { text: d.text, results: d.results || [] };
  } catch (e) {
    log(`[aleza-local] study-material search failed: ${e.message}`);
    return { text: `The study-material search failed (${e.message}). Say that the books could not be searched just now.`, results: [] };
  }
}

/**
 * qwen3.5 is a hybrid (recurrent) model: Ollama can resume a conversation only from a saved
 * checkpoint, and it saves one near the end of each request. The app's history doesn't keep
 * the passages, so without this the next question differs right after this one and Ollama
 * re-reads the whole 12k-token prompt (~3.5 min on this CPU). Reading up to the question first
 * (1-token answer) leaves a checkpoint there; the follow-up then reads only the new words.
 */
async function checkpointAt(cfg, payload, count, log) {
  const t0 = Date.now();
  try {
    const r = await httpJson('POST', `${cfg.host}/api/chat`,
      { ...payload, messages: payload.messages.slice(0, count), options: { ...payload.options, num_predict: 1 } });
    const d = JSON.parse(r.text);
    log(`[aleza-local] cache checkpoint after the question: prompt ${d.prompt_eval_count ?? '?'} tok in ` +
        `${((d.prompt_eval_duration || 0) / 1e9).toFixed(1)} s (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (e) {
    log(`[aleza-local] cache checkpoint skipped: ${e.message}`);
  }
}

/* ── Checks on an answer built from study material ─────────────────────────── */

const FIGURE = /(?:₹|\brs\.?|\binr)\s?\d+(?:,\d+)*(?:\.\d+)?|\b\d+(?:,\d+)*(?:\.\d+)?\s?(?:%|per ?cent\b|lakhs?\b|crores?\b|days?\b|months?\b|years?\b)/gi;

function figures(text) {
  const out = new Map();
  for (const m of String(text).matchAll(FIGURE)) {
    const key = m[0].toLowerCase().replace(/^(?:rs\.?|inr)/, '₹').replace(/per ?cent/, '%')
      .replace(/(lakh|crore|day|month|year)s\b/, '$1').replace(/[\s,]/g, '');
    if (!out.has(key)) out.set(key, m[0].trim());
  }
  return out;
}

/** Bare numbers in a text, commas removed: "Rs 5,000" in an answer matches "5,000" in a passage. */
const numbers = (text) => new Set([...String(text).matchAll(/\d+(?:,\d+)*(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, '')));

/**
 * A note under an answer built from the study material when it states amounts, rates or
 * periods that appear in none of the passages (nor in the user's own messages).
 */
export function answerNotes(answer, hits, userText) {
  if (!answer?.trim() || !hits.length) return '';
  const sourceText = hits.map((h) => h.text).join('\n') + '\n' + userText;
  const known = figures(sourceText);
  const knownNumbers = numbers(sourceText);
  const invented = [...figures(answer)]
    .filter(([k]) => !/^₹?0(\.0+)?$/.test(k))
    .filter(([k]) => !known.has(k) && !(k.startsWith('₹') && knownNumbers.has(k.slice(1))))
    .map(([, shown]) => shown);
  return invented.length
    ? `\n\n⚠ Not in your study material: ${invented.join(', ')}. Treat as an illustration only.`
    : '';
}

/**
 * Answers are shown without sources (the user's choice): remove any file names, page numbers
 * or passage numbers the model still writes, e.g. "(93955bos-…-ch3.pdf, p. 7-8)", "[2]",
 * or a "File: … / Pages: …" line.
 */
export function stripSourceRefs(text) {
  return String(text)
    .replace(/^[ \t]*[-*•]?[ \t]*\**[ \t]*(?:files?|pages?|page numbers?|sources?|pdf)[ \t]*\**[ \t]*:.*$/gim, '')
    .replace(/\s*\((?=[^()]*(?:\.pdf\b|\bpp?\.\s*\d))[^()]*\)/gi, '')
    .replace(/\s*\[\d+(?:\s*[,–-]\s*\d+)*\]/g, '')
    .replace(/`?\b[\w-]+\.pdf\b`?,?[ \t]*/gi, '')
    .replace(/[ \t]+([.,;:])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* ── One request ────────────────────────────────────────────────────────────── */

async function chat(cfg, payload, log) {
  const started = Date.now();
  let reply;
  try {
    reply = await httpJson('POST', `${cfg.host}/api/chat`, payload);
  } catch (e) {
    return { error: { status: 503, data: { error: `Local model offline: Ollama is not answering on ${cfg.host} (${e.code || e.message}). Start the Ollama app.` } } };
  }
  let data;
  try { data = JSON.parse(reply.text); } catch { data = { error: reply.text.slice(0, 300) }; }
  if (reply.status >= 400 || data.error) {
    return { error: { status: 502, data: { error: `Local model (${cfg.model}) failed: ${data.error || reply.status}` } } };
  }
  const calls = (data.message?.tool_calls || []).map((c) => c.function?.name).join(', ');
  log(`[aleza-local] ${cfg.model}: prompt ${data.prompt_eval_count ?? '?'} tok in ` +
      `${((data.prompt_eval_duration || 0) / 1e9).toFixed(1)} s, answer ${data.eval_count ?? '?'} tok in ` +
      `${((data.eval_duration || 0) / 1e9).toFixed(1)} s, total ${((Date.now() - started) / 1000).toFixed(1)} s` +
      (calls ? ` | tool calls: ${calls}` : '') + (data.done_reason === 'length' ? ' | CUT OFF at num_predict' : ''));
  return { data };
}

/* ── Instant reply: the key sentences from the study material ─────────────── */

const QUICK_STOP = new Set(('a an and are as at be by can could do does for from has have how i if in into is it its me my ' +
  'of on or our should so than that the their them then there these this those to under was we what when where which who why ' +
  'will with would you your based documents provided key watch out apply tell explain please give simple words ' +
  // words about the books or the asker, not the topic: "as per the study material, how would a senior CA ..."
  'study material materials document book books chapter chapters pdf page pages icai covered cover senior chartered ' +
  'accountant accountants approach').split(' '));
/** The publisher's notice in each book's front matter: never an answer. */
const FRONT_MATTER = /Board of Studies|Study Material has been prepared|specifically discussed by the Council|views expressed herein/i;
const stem = (w) => w.slice(0, 6);

/** Sentences worth showing: not headings, footnotes, list stubs or quiz lines. */
function sentencesOf(text) {
  return String(text).replace(/^\[[^\]\n]*\]\s*/, '')
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z₹("'])/)
    .map((s) => s.replace(/\s+/g, ' ').trim().replace(/^\((?:\d{1,3}|i{1,3}|iv|vi{0,3}|ix|x)\)\s+/i, ''))
    .filter((s) => !/^[-–•]\s/.test(s) && !/^[a-z]/.test(s)) // not list bullets or mid-sentence fragments
    .filter((s) => s.length >= 40 && s.length <= 360 && /[a-z]{3}/.test(s) &&
      !/^\d+\s+[a-z]/.test(s) && !/quiz item/i.test(s) && !/^\(?[a-d]\)\s/.test(s) &&
      (s.replace(/[^A-Z]/g, '').length / s.replace(/[^A-Za-z]/g, '').length) < 0.5);
}

/**
 * For a study question, the 2-3 sentences from the top passages that best match it, with
 * chapter and page: ready in well under a second, while the model writes its full answer.
 * Returns null for app commands, other questions, or when the search server isn't up yet.
 */
export async function quickAnswer(question, cfg, log = () => {}) {
  const q = String(question || '').trim();
  const lane = q ? laneOf(q) : 'chat';
  if (!cfg.rag || (lane !== 'doubt' && lane !== 'howto') || !(await ragUp(cfg))) return null;
  if (lane === 'howto') return null; // answered in full at once from the user guide (handleRequest)
  const t0 = Date.now();
  const found = await ragSearch(cfg, { query: q }, () => {});
  if (!evidence(found)) return null; // not in the study material: no instant reply
  const terms = [...new Set(words(q).split(' ').filter((w) => w.length > 2 && !QUICK_STOP.has(w)).map(stem))];
  if (!terms.length) return null;
  const wantsFigures = /\b(limit|threshold|rate|amount|how much|percent|lakh|crore|days?|months?|years?|period|time)\b/i.test(q);
  const candidates = [];
  // A sentence must share the question's subject, not just one word of it.
  const minOverlap = Math.min(2, terms.length);
  found.results.filter((h) => h.section !== 'exercise').forEach((h, rank) => {
    for (const sentence of sentencesOf(h.text)) {
      if (FRONT_MATTER.test(sentence)) continue;
      const have = new Set(words(sentence).split(' ').map(stem));
      const overlap = terms.filter((t) => have.has(t)).length;
      if (overlap < minOverlap) continue;
      const figure = wantsFigures && /₹|\b\d+\s?(%|lakh|crore|days?|months?|years?)/i.test(sentence) ? 0.3 : 0;
      candidates.push({ sentence, h, score: overlap / terms.length + figure - rank * 0.04 });
    }
  });
  const picked = [];
  for (const c of candidates.sort((a, b) => b.score - a.score)) {
    if (picked.length === 3 || (picked.length >= 2 && c.score < picked[0].score * 0.5)) break;
    if (!picked.some((p) => p.sentence === c.sentence)) picked.push(c);
  }
  if (!picked.length) return null;
  const files = [...new Set(picked.map((p) => `${p.h.file_name} p.${p.h.page_number}`))].join(', ');
  log(`[aleza-local] instant reply: ${picked.length} sentence(s) in ${Date.now() - t0} ms (${files})`);
  return { text: `Quick answer:\n${picked.map((p) => `• ${p.sentence}`).join('\n')}\n\nAleza is writing a fuller answer…` };
}

/* ── "How do I ... in Yukti 360": answered at once from the user guide ────────── */

const GUIDE_FILE = path.join(YUKTI_ROOT, 'aleza', 'knowledge', 'yukti360-user-guide.md');
const HOWTO_STOP = new Set([...QUICK_STOP, ...('how does page pages screen software app application yukti 360 '
  + 'use using step steps find show way want need new').split(' ')]);
const singular = (w) => (w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const norm = (w) => stem(singular(w));
let guideCache = { mtime: -1, sections: [] };

/** The guide's "## " sections: title, route, lines and their words (re-read when the file changes). */
function guideSections() {
  let mtime;
  try { mtime = statSync(GUIDE_FILE).mtimeMs; } catch { return []; }
  if (mtime !== guideCache.mtime) {
    const sections = [];
    let cur = null;
    for (const raw of readFileSync(GUIDE_FILE, 'utf8').replace(/\r\n/g, '\n').split('\n')) {
      if (raw.startsWith('## ')) sections.push(cur = { heading: raw.slice(3).trim(), lines: [] });
      else if (raw.startsWith('# ')) cur = null;
      else if (cur && raw.trim()) cur.lines.push(raw.replace(/\*\*/g, '').trimEnd());
    }
    for (const s of sections) {
      const m = s.heading.match(/^(.*?)\s*\((\/[^)]*)\)\s*$/);
      s.title = m ? m[1] : s.heading;
      s.route = m ? m[2] : '';
      s.head = new Set(words(s.title).split(' ').map(norm));
      s.text = words(s.lines.join(' '));
      s.body = new Set(s.text.split(' ').map(norm));
    }
    guideCache = { mtime, sections };
  }
  return guideCache.sections;
}

/**
 * The user-guide section that answers a "how do I" question: its words in the section title
 * count most, then in the body, plus the sections the search ranked first. Null if none fits.
 */
export function guideAnswer(question, hits = []) {
  const terms = [...new Set(words(question).split(' ').filter((w) => w.length > 2 && !HOWTO_STOP.has(w)).map(norm))];
  if (!terms.length) return null;
  const snippets = hits.slice(0, 3).map((h) => words(h.text.split('\n').slice(1).join(' ')).slice(0, 60));
  let best = null;
  for (const s of guideSections()) {
    const head = terms.filter((t) => s.head.has(t)).length;
    const body = terms.filter((t) => s.body.has(t)).length;
    const searched = snippets.reduce((a, sn, r) => a + (sn.length > 20 && s.text.includes(sn) ? 3 - r : 0), 0);
    const score = 3 * head + body + 2 * searched;
    if (!best || score > best.score) best = { s, score, head, body };
  }
  if (!best || (best.head === 0 && best.body < Math.max(2, Math.ceil(terms.length * 0.7)))) return null;
  const { s } = best;
  const shown = s.lines.slice(0, 18);
  const open = s.route.startsWith('/company/') ? `\n\nSay "open ${s.title} page" and I'll take you there.` : '';
  return { title: s.title, text: `${s.title}\n${shown.join('\n')}${s.lines.length > 18 ? '\n…' : ''}${open}` };
}

/* ── Warm-up ────────────────────────────────────────────────────────────────── */

let lastSaved = '';

/** Save the shared instructions (+ the company's part) that warmUp() reads in next time. */
function rememberForWarmup(cfg, payload) {
  const [shared, company] = payload.messages;
  if (shared?.role !== 'system') return;
  const state = JSON.stringify({
    model: payload.model,
    numCtx: payload.options.num_ctx,
    tools: payload.tools || [],
    shared,
    company: company?.role === 'system' && company.content.startsWith('COMPANY CONTEXT') ? company : null,
  });
  if (state === lastSaved) return;
  try {
    mkdirSync(path.dirname(cfg.warmFile), { recursive: true });
    writeFileSync(cfg.warmFile, state);
    lastSaved = state;
  } catch { /* warm-up is optional */ }
}

/**
 * Read the saved shared instructions, then the last company's part, into Ollama's cache, so
 * the first question after `npm run dev` doesn't wait ~3 minutes; also starts the search
 * server. A question asked meanwhile simply waits for this and then reuses it.
 */
export async function warmUp(cfg, log = () => {}) {
  if (!cfg.warmup) return;
  if (cfg.rag) ensureRag(cfg, log).catch(() => {});
  let saved;
  try {
    saved = JSON.parse(readFileSync(cfg.warmFile, 'utf8'));
  } catch {
    log('[aleza-local] warm-up: nothing saved yet; the first question reads the instructions (~3 min)');
    return;
  }
  if (saved.model !== cfg.model || saved.numCtx !== cfg.numCtx) return;
  try {
    await httpJson('GET', `${cfg.host}/api/version`, undefined, 3000);
  } catch {
    log('[aleza-local] warm-up skipped: Ollama is not running');
    return;
  }
  const steps = [['shared instructions', [saved.shared]]];
  if (saved.company) steps.push(['last company', [saved.shared, saved.company]]);
  for (const [label, messages] of steps) {
    const t0 = Date.now();
    try {
      const r = await httpJson('POST', `${cfg.host}/api/chat`, {
        model: cfg.model, messages, tools: saved.tools, stream: false, think: false,
        keep_alive: cfg.keepAlive, options: { num_ctx: cfg.numCtx, num_predict: 1 },
      });
      const d = JSON.parse(r.text);
      if (d.error) throw new Error(d.error);
      log(`[aleza-local] warm-up (${label}): ${d.prompt_eval_count ?? '?'} tok in ` +
          `${((d.prompt_eval_duration || 0) / 1e9).toFixed(1)} s (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    } catch (e) {
      log(`[aleza-local] warm-up stopped: ${e.message}`);
      return;
    }
  }
}

/**
 * Answer one in-app Aleza request with the local model. Returns { status, data }.
 * Error texts avoid the words the app's friendlyError() maps to "check the API key".
 */
export async function handleRequest(body, cfg, log = () => {}) {
  const fast = fastPath(body, log);
  if (fast) return fast;

  // "How do I ... in this software": the matching user-guide section is the answer, at once.
  const last = body.contents?.at(-1);
  const asked = last?.role === 'user' ? textOf(last.parts || []).trim() : '';
  if (asked && cfg.rag && laneOf(asked) === 'howto' && (await ensureRag(cfg, log))) {
    const found = await ragSearch(cfg, { query: asked, subject: GUIDE }, () => {});
    const g = evidence(found, GUIDE_MIN) ? guideAnswer(asked, found.results) : null;
    if (g) {
      log(`[aleza-local] lane howto: answered from the user guide, "${g.title}", no model needed`);
      return { status: 200, data: gemini([{ text: g.text }]) };
    }
  }
  const payload = toOllama(body, cfg);

  const hits = []; // every passage the model was given for this answer
  const ragOn = cfg.rag && (await ensureRag(cfg, log));
  if (ragOn) {
    payload.tools = [...(payload.tools || []), SEARCH_TOOL];
    const system = payload.messages.find((m) => m.role === 'system');
    if (system) system.content += RAG_RULES;
    else payload.messages.unshift({ role: 'system', content: RAG_RULES.trim() });

    // Search first (CA doubts: the study material; "how do I": the user guide), right after the
    // question, so every step of the app's tool loop sees the same passages and the cache holds.
    const i = lastUserText(payload.messages);
    const lane = i >= 0 ? laneOf(payload.messages[i].content) : 'chat';
    if (lane === 'doubt' || lane === 'howto') {
      const query = searchQuery(payload.messages, i);
      const args = lane === 'howto' ? { query, subject: GUIDE } : { query };
      const found = await ragSearch(cfg, args, log);
      const text = evidence(found, lane === 'howto' ? GUIDE_MIN : NOT_COVERED);
      if (text) hits.push(...found.results);
      // A "how do I" with nothing in the guide is left to the app tools; a doubt the study
      // material doesn't cover is answered as "not covered", never from memory.
      if (text || lane === 'doubt') {
        // Only for a new question: later steps of the same run extend the cached prompt anyway.
        if (i === payload.messages.length - 1) await checkpointAt(cfg, payload, i + 1, log);
        payload.messages.splice(i + 1, 0,
          { role: 'assistant', content: '', tool_calls: [{ function: { name: SEARCH_NAME, arguments: args } }] },
          { role: 'tool', tool_name: SEARCH_NAME, content: text || NOT_COVERED_TEXT });
      }
      log(`[aleza-local] lane ${lane}${text ? '' : lane === 'doubt' ? ': not covered in the study material' : ': nothing in the guide'}`);
    } else {
      log(`[aleza-local] lane ${lane}`);
    }
  } else if (cfg.rag) {
    log('[aleza-local] study material unavailable; answering without it');
  }
  if (cfg.warmup && ragOn === cfg.rag) rememberForWarmup(cfg, payload);

  let data;
  for (let round = 0; ; round++) {
    const r = await chat(cfg, payload, log);
    if (r.error) return r.error;
    data = r.data;
    const searches = (data.message?.tool_calls || []).filter((c) => SERVER_TOOLS.has(c.function?.name));
    if (!ragOn || !searches.length || round >= 2) break;
    // Run the model's own searches (and lookup_statute, which searches the bare acts and study
    // material instead of the model's memory) here; app tool calls in the same reply are
    // dropped, and the model asks for them again once it has read the passages.
    payload.messages.push({ role: 'assistant', content: data.message.content || '', tool_calls: searches });
    for (const c of searches) {
      const a = parseArgs(c.function.arguments);
      const found = await ragSearch(cfg, { query: a.query || '', subject: a.subject, section: a.section }, log);
      const text = evidence(found, a.subject === GUIDE ? GUIDE_MIN : NOT_COVERED);
      if (text) hits.push(...found.results);
      payload.messages.push({ role: 'tool', tool_name: c.function.name, content: text || NOT_COVERED_TEXT });
    }
  }
  if (data.message?.tool_calls) {
    data.message.tool_calls = data.message.tool_calls.filter((c) => !SERVER_TOOLS.has(c.function?.name));
  }
  if (data.message?.content) data.message.content = stripSourceRefs(data.message.content);
  if (hits.length && data.message?.content) {
    const userText = payload.messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
    const notes = answerNotes(data.message.content, hits, userText);
    if (notes) {
      data.message.content += notes;
      log(`[aleza-local] answer notes: ${notes.trim().replace(/\n/g, ' | ')}`);
    }
  }
  return { status: 200, data: toGemini(data) };
}
