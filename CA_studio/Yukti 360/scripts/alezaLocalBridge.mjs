/**
 * Aleza local bridge (dev server only).
 *
 * The in-app Aleza (src/lib/carp/agent.ts) posts Gemini-format requests to
 * /.netlify/functions/gemini-plan. On localhost, vite.config.ts hands them to this
 * module, which answers them with the Kimi API (platform.kimi.ai) instead of Google
 * Gemini, converting the request format and the reply back so agent.ts is unchanged.
 *
 *   Gemini request  -> Kimi /v1/chat/completions (OpenAI format) -> Gemini-shaped response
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
 * Settings (in .env): MOONSHOT_API_KEY (required), KIMI_MODEL (default kimi-k3),
 * KIMI_REASONING_EFFORT (low|high|max, default low), KIMI_BASE_URL (default
 * https://api.moonshot.ai/v1). RAG settings: ALEZA_RAG (1; 0 turns study-material search
 * off), ALEZA_RAG_URL (http://127.0.0.1:8765), ALEZA_RAG_LIMIT (passages per search, 4),
 * ALEZA_RAG_PYTHON, ALEZA_RAG_SERVER, ALEZA_RAG_LISTEN (0.0.0.0 shares this PC's search
 * server with your other PC).
 */
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { mkdirSync, openSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Repo root — this file lives in <repo>/CA_studio/Yukti 360/scripts/. */
const YUKTI_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export function configFromEnv(env = {}) {
  const int = (v, d) => (Number.parseInt(v, 10) > 0 ? Number.parseInt(v, 10) : d);
  return {
    apiKey: env.MOONSHOT_API_KEY || '',
    model: env.KIMI_MODEL || 'kimi-k3',
    reasoningEffort: env.KIMI_REASONING_EFFORT || 'low',
    baseUrl: (env.KIMI_BASE_URL || 'https://api.moonshot.ai/v1').replace(/\/+$/, ''),
    rag: env.ALEZA_RAG !== '0',
    ragUrl: (env.ALEZA_RAG_URL || 'http://127.0.0.1:8765').replace(/\/+$/, ''),
    ragLimit: int(env.ALEZA_RAG_LIMIT, 4),
    ragPython: env.ALEZA_RAG_PYTHON || path.join(YUKTI_ROOT, 'kb_pipeline', '.venv', 'Scripts', 'python.exe'),
    ragServer: env.ALEZA_RAG_SERVER || path.join(YUKTI_ROOT, 'aleza', 'ca_corpus_server.py'),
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

/** Gemini generateContent body -> OpenAI-format body for Kimi API. */
export function toKimi(body, cfg) {
  const messages = [];
  const system = textOf(body.systemInstruction?.parts || []);
  if (system) {
    const { shared, company } = splitSystem(system);
    messages.push({ role: 'system', content: shared });
    if (company) messages.push({ role: 'system', content: company });
  }

  let callCounter = 0;
  let pendingCalls = [];

  for (const turn of body.contents || []) {
    const parts = turn.parts || [];
    if (turn.role === 'model') {
      const fcs = parts.filter((p) => p.functionCall);
      const toolCalls = fcs.map((p) => {
        const id = `tc_${callCounter++}`;
        return { id, type: 'function', function: { name: p.functionCall.name, arguments: JSON.stringify(p.functionCall.args || {}) } };
      });
      pendingCalls = toolCalls.map((tc) => ({ id: tc.id, name: tc.function.name }));
      const content = textOf(parts, (p) => !p.thought);
      messages.push({
        role: 'assistant',
        ...(content ? { content } : {}),
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      });
      continue;
    }
    const responses = parts.filter((p) => p.functionResponse);
    for (const p of responses) {
      const name = p.functionResponse.name;
      const match = pendingCalls.find((c) => c.name === name);
      const id = match ? match.id : `tc_${callCounter++}`;
      if (match) pendingCalls = pendingCalls.filter((c) => c !== match);
      messages.push({
        role: 'tool',
        tool_call_id: id,
        content: JSON.stringify(p.functionResponse.response ?? {}),
      });
    }
    const text = textOf(parts);
    if (text) messages.push({ role: 'user', content: text });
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

  return {
    model: cfg.model,
    messages,
    ...(tools.length ? { tools } : {}),
    stream: true,
    stream_options: { include_usage: true },
    reasoning_effort: cfg.reasoningEffort,
    max_tokens: 4096,
  };
}

/** Kimi (OpenAI-format) response -> Gemini generateContent response. */
export function toGemini(data) {
  const choice = (data.choices || [])[0] || {};
  const msg = choice.message || {};
  const parts = [];
  if (msg.reasoning_content) parts.push({ text: msg.reasoning_content, thought: true });
  const content = (msg.content || '').trim();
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
      finishReason: choice.finish_reason === 'length' ? 'MAX_TOKENS' : 'STOP',
    }],
    usageMetadata: {
      promptTokenCount: data.usage?.prompt_tokens ?? 0,
      candidatesTokenCount: data.usage?.completion_tokens ?? 0,
      totalTokenCount: data.usage?.total_tokens ?? 0,
    },
    modelVersion: `kimi:${data.model || ''}`,
  };
}

function parseArgs(args) {
  if (typeof args !== 'string') return args || {};
  try { return JSON.parse(args); } catch { return {}; }
}

/** JSON over node:http — used for the local RAG search server only. */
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
          enum: ['Accounting', 'Auditing', 'GST', 'Income_Tax', 'Foundation_Law', 'Corporate_Law',
                 'Cost_Management_Accounting', 'Strategic_Management', 'Advanced_Financial_Mgmt',
                 'Financial_Reporting', 'Advanced_Auditing', 'Yukti360_Guide'],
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

═══════════
ALEZA — SENIOR CA RULES
═══════════
You are Aleza, a senior Chartered Accountant. Sole knowledge: ICAI May-2027 study material, bare acts/notes (search_study_material, lookup_statute), Yukti 360 user guide (subject Yukti360_Guide). Your hands: the app tools.

CA doubts (accounting, tax, GST, audit, law):
• Answer ONLY from returned passages. Not covered → say so, suggest what to check; never use memory.
• Structure: direct answer (1–2 sentences) → basis (rule/section) → conditions/exceptions → short example → Yukti 360 steps if relevant.
• Missing key fact (entity type, turnover, year, status) → ask, don't guess.
• Apply limits/rates/periods exactly as written, to the right case (goods vs services, State, person type, year). Compare user's amount with the limit first.
• Cite "ICAI study material for May 2027 exams onward". Edition label ≠ effective date.
• Exercise passages = practice Qs, not facts. "quiz item - may be false" = not facts. AY-titled notes: ICAI material prevails.

Software Qs: user-guide passages, exact page/button/field names, numbered steps, offer to open the page.
User's books/data: app tools, edits need user confirmation.
Follow-ups: search again; never fill from memory.

Always: plain words, ≤120 words, no file/page names, no invented figures/rates/sections. Not covered → say so.`;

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

/* ── Smart reasoning_effort routing ───────────────────────────────────────── */

const COMPLEX_PATTERNS = [
  /\b(reconcil\w+|mismatch|discrepanc\w+|not (matching|tallying))\b/i,
  /\b(differ(ence|s|ent|entiate)|vs\.?|versus|compar\w+|distinguish|contrast)\b/i,
  /\b(calculat\w+|comput\w+|work out|determine the (amount|tax|liability|profit|loss|depreciation|itc))\b/i,
  /\b(red ?flags?|warning signs?|risk indicators?|fraud|suspicious|irregularit\w+|manipulation)\b/i,
  /\b(step.?by.?step|procedure|process|workflow|how (should|would|do) (i|we) (handle|deal|treat|account|report|file|claim))\b/i,
  /\b(multiple|several|various|all the|list all|every|comprehensive)\b.*\b(section|provision|rule|condition|exception|requirement|compliance|deadline)\b/i,
  /\b(rcm|reverse charge|rule 3[67]|rule 4[23]|itc reversal|blocked credit)\b|section 17\(5\)/i,
  /\b(1961|2025|old act|new act|erstwhile|replaced|transition|migration)\b/i,
  /\b(audit trail|caro|form 3cd|clause\s+\d+|directors.?\s+report|section 135|csr)\b/i,
  /\b(deferred tax|cash flow.*analys\w+|ratio.*analys\w+|financial.*analys\w+)\b/i,
  /\b(set.?off|carry forward|inter.?head|intra.?head|order of|priority of)\b/i,
  /\b(penalt\w+|prosecution|late fee|consequence|non.?compliance|interest\s+(under|u\/s|on late))\b/i,
];

const SIMPLE_PATTERNS = [
  /^(open|go to|take me|show|navigate)\b/i,
  /^(what is|define|meaning of|full form of)\b(?!.*\b(differ\w+|vs\.?|versus|compar\w+|between|1961|2025|reconcil\w+|calculat\w+|penalt\w+|red ?flag)\b).*\??\s*$/i,
  /^(where|which (page|menu|tab|button|screen))\b/i,
  /^(hi|hello|hey|thanks|thank you|ok|okay|bye|good)\b/i,
];

/**
 * Choose reasoning_effort based on question complexity.
 * Returns 'low' for navigation/simple lookups, 'high' for analytical/multi-step questions.
 * A strong Q&A match (score >= 0.85) keeps it 'low' since we already have the verified answer.
 */
export function reasoningFor(question, lane, qaScore = 0) {
  const q = String(question || '').trim();
  if (!q || lane === 'page' || lane === 'chat') return 'low';
  if (SIMPLE_PATTERNS.some((rx) => rx.test(q))) return 'low';
  if (qaScore >= 0.85) return 'low';
  if (lane === 'howto') return 'low';
  if (COMPLEX_PATTERNS.some((rx) => rx.test(q))) return 'high';
  if (q.split(/\s+/).length >= 25) return 'high';
  return 'low';
}

/* ── Q&A bank: verified reference answers ─────────────────────────────────── */

async function qaSearch(cfg, query, log) {
  try {
    const r = await httpJson('POST', `${cfg.ragUrl}/search_qa`, { query, limit: 2, threshold: 0.72 }, 10000);
    const d = JSON.parse(r.text);
    if (r.status !== 200 || !d.results?.length) return null;
    log(`[aleza-local] Q&A bank: ${d.count} match(es) for "${query.slice(0, 60)}" (best score ${d.results[0].score})`);
    return d.results;
  } catch {
    return null;
  }
}

function qaBlock(hits) {
  return '\n\n═══════════\nVERIFIED REFERENCE ANSWERS (from our Q&A bank — use these as your primary guide)\n═══════════\n'
    + hits.map((h, i) => `[QA-${i + 1}] Q: ${h.question}\nA: ${h.answer}\nSources: ${h.sources}`).join('\n\n')
    + '\n\nWhen a Verified Reference Answer closely matches the user\'s question, follow its structure, '
    + 'tone and content closely. You may supplement with study-material passages but do not contradict the verified answer.';
}

const DEEP_REASONING_RULES = `

═══════════
DEEP REASONING MODE (complex question detected)
═══════════
This question needs careful multi-step analysis. Follow this structure:
1. VERIFY: Cross-check every fact against the retrieved passages and Q&A bank before stating it. If a figure, rate, limit, or section number is not in the passages, say "not in my material" — do not fill from memory.
2. STRUCTURE: State the direct answer first (1–2 sentences), then walk through the applicable provisions/rules step by step. Cite the section or rule for each step.
3. COMPARE: When comparing (e.g., old vs. new Act, two treatments, reconciliation), lay out both sides clearly before giving the conclusion.
4. CALCULATE: Show the working — inputs, formula, result. State which provision prescribes each rate or limit.
5. FLAG GAPS: If the user's question lacks a key fact (entity type, turnover, year, state) that changes the answer, ask for it explicitly rather than assuming.
6. YUKTI STEPS: Where applicable, end with the exact Yukti 360 screens and steps to execute the action.
Keep the answer under 200 words for complex questions (more room than simple ones). Still no file names, page numbers, or invented figures.`;

const FEW_SHOT_QA = `

═══════════
TONE & FORMAT EXAMPLES (follow this style)
═══════════
Q: What is the due date for filing GSTR-1?
A: GSTR-1 must be filed by the 11th of the month following the tax period for monthly filers. Quarterly filers (under QRMP scheme, turnover up to ₹5 crore) must file by the 13th of the month following the quarter. Late filing attracts a late fee of ₹50 per day (₹20 for nil returns), capped at ₹10,000.

Q: Can a company declare dividend without adequate profits?
A: A company can declare dividend out of accumulated profits from previous years only if it complies with the Companies (Declaration and Payment of Dividend) Rules, 2014. It must transfer a percentage of profits to reserves as prescribed. Dividend cannot exceed the average of the rates at which dividends were declared in the three preceding financial years. The company must have no default in repayment of deposits or interest thereon.`;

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

/* ── One request (Kimi API via fetch) ──────────────────────────────────────── */

async function chat(cfg, payload, log) {
  if (!cfg.apiKey) {
    return { error: { status: 503, data: { error: 'MOONSHOT_API_KEY is not set in .env — Aleza cannot reach the Kimi API.' } } };
  }
  const started = Date.now();
  let ttft = 0;
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const text = await res.text();
      let parsed; try { parsed = JSON.parse(text); } catch { parsed = { error: { message: text.slice(0, 300) } }; }
      const errMsg = parsed.error?.message || parsed.error || `HTTP ${res.status}`;
      return { error: { status: 502, data: { error: `Kimi API (${cfg.model}) failed: ${errMsg}` } } };
    }
    // Streaming: reassemble SSE chunks into one standard OpenAI response
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream')) {
      // Non-streaming fallback (server ignored stream: true)
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { data = { error: { message: text.slice(0, 300) } }; }
      if (data.error) return { error: { status: 502, data: { error: `Kimi API: ${data.error?.message || data.error}` } } };
      ttft = Date.now() - started;
      const choice = (data.choices || [])[0] || {};
      const calls = (choice.message?.tool_calls || []).map((c) => c.function?.name).join(', ');
      log(`[aleza-local] ${cfg.model}: ${data.usage?.prompt_tokens ?? '?'}→${data.usage?.completion_tokens ?? '?'} tok, ` +
          `ttft ${(ttft / 1000).toFixed(1)}s, total ${((Date.now() - started) / 1000).toFixed(1)}s` +
          (calls ? ` | tools: ${calls}` : '') + (choice.finish_reason === 'length' ? ' | CUT OFF' : ''));
      return { data };
    }
    // Parse SSE stream
    let content = '', reasoning = '', model = '', finishReason = '';
    const toolCalls = new Map(); // index -> {id, type, function: {name, arguments}}
    let usage = {};
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
        let chunk; try { chunk = JSON.parse(line.slice(6)); } catch { continue; }
        if (!ttft && chunk.choices?.[0]?.delta?.content) ttft = Date.now() - started;
        if (chunk.model) model = chunk.model;
        if (chunk.usage) usage = chunk.usage;
        const delta = chunk.choices?.[0]?.delta;
        if (!delta) { finishReason = chunk.choices?.[0]?.finish_reason || finishReason; continue; }
        if (delta.content) content += delta.content;
        if (delta.reasoning_content) reasoning += delta.reasoning_content;
        finishReason = chunk.choices?.[0]?.finish_reason || finishReason;
        for (const tc of delta.tool_calls || []) {
          const idx = tc.index ?? 0;
          if (!toolCalls.has(idx)) toolCalls.set(idx, { id: tc.id || '', type: 'function', function: { name: '', arguments: '' } });
          const acc = toolCalls.get(idx);
          if (tc.id) acc.id = tc.id;
          if (tc.function?.name) acc.function.name += tc.function.name;
          if (tc.function?.arguments) acc.function.arguments += tc.function.arguments;
        }
      }
    }
    const data = {
      model,
      choices: [{ message: { role: 'assistant', content, ...(reasoning ? { reasoning_content: reasoning } : {}), ...(toolCalls.size ? { tool_calls: [...toolCalls.values()] } : {}) }, finish_reason: finishReason }],
      usage,
    };
    const calls = [...toolCalls.values()].map((c) => c.function?.name).join(', ');
    log(`[aleza-local] ${cfg.model}: ${usage.prompt_tokens ?? '?'}→${usage.completion_tokens ?? '?'} tok, ` +
        `ttft ${(ttft / 1000).toFixed(1)}s, total ${((Date.now() - started) / 1000).toFixed(1)}s` +
        (calls ? ` | tools: ${calls}` : '') + (finishReason === 'length' ? ' | CUT OFF' : ''));
    return { data };
  } catch (e) {
    return { error: { status: 503, data: { error: `Kimi API is not reachable (${e.code || e.message}). Check your internet connection.` } } };
  }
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

/* ── Warm-up: start the RAG search server early ───────────────────────────── */

export async function warmUp(cfg, log = () => {}) {
  if (cfg.rag) ensureRag(cfg, log).catch(() => {});
  if (!cfg.apiKey) log('[aleza-local] warning: MOONSHOT_API_KEY is not set in .env — Aleza will not work');
  else log(`[aleza-local] ready: Kimi API (${cfg.model}), reasoning_effort=${cfg.reasoningEffort}`);
}

/**
 * Answer one in-app Aleza request via the Kimi API. Returns { status, data }.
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
  const payload = toKimi(body, cfg);

  const hits = []; // every passage the model was given for this answer
  let bestQa = null; // best Q&A hit (for fallback if model returns empty)
  const ragOn = cfg.rag && (await ensureRag(cfg, log));
  if (ragOn) {
    payload.tools = [...(payload.tools || []), SEARCH_TOOL];
    const system = payload.messages.find((m) => m.role === 'system');
    if (system) system.content += RAG_RULES + FEW_SHOT_QA;
    else payload.messages.unshift({ role: 'system', content: RAG_RULES.trim() + FEW_SHOT_QA });

    const i = lastUserText(payload.messages);
    const lane = i >= 0 ? laneOf(payload.messages[i].content) : 'chat';
    if (lane === 'doubt' || lane === 'howto') {
      const query = searchQuery(payload.messages, i);
      const args = lane === 'howto' ? { query, subject: GUIDE } : { query };
      const retrievalT0 = Date.now();
      const [found, qaHits] = await Promise.all([
        ragSearch(cfg, args, log),
        lane === 'doubt' ? qaSearch(cfg, query, log) : null,
      ]);
      const retrievalMs = Date.now() - retrievalT0;
      const text = evidence(found, lane === 'howto' ? GUIDE_MIN : NOT_COVERED);
      if (text) hits.push(...found.results);
      let preContent = text || (lane === 'doubt' ? NOT_COVERED_TEXT : null);
      if (qaHits?.length && preContent) preContent = qaBlock(qaHits) + '\n\n' + preContent;
      else if (qaHits?.length) preContent = qaBlock(qaHits);
      if (preContent || lane === 'doubt') {
        const preId = `presearch_${Date.now()}`;
        payload.messages.splice(i + 1, 0,
          { role: 'assistant', content: '', tool_calls: [{ id: preId, type: 'function', function: { name: SEARCH_NAME, arguments: JSON.stringify(args) } }] },
          { role: 'tool', tool_call_id: preId, content: preContent || NOT_COVERED_TEXT });
      }

      // Smart reasoning_effort routing
      if (qaHits?.[0]?.score >= 0.80) bestQa = qaHits[0];
      const bestQaScore = qaHits?.[0]?.score ?? 0;
      const effort = reasoningFor(payload.messages[i].content, lane, bestQaScore);
      payload.reasoning_effort = effort;
      if (effort === 'high') {
        const sys = payload.messages.find((m) => m.role === 'system');
        if (sys) sys.content += DEEP_REASONING_RULES;
      }

      log(`[aleza-local] lane ${lane} | reasoning=${effort} | retrieval ${(retrievalMs / 1000).toFixed(1)}s${text ? '' : lane === 'doubt' ? ' | not covered' : ' | nothing in guide'}${qaHits?.length ? ` | +${qaHits.length} Q&A (best ${bestQaScore.toFixed(2)})` : ''}`);
    } else {
      log(`[aleza-local] lane ${lane} | reasoning_effort=low`);
    }
  } else if (cfg.rag) {
    log('[aleza-local] study material unavailable; answering without it');
  }
  // For non-doubt lanes (data, chat) where reasoning wasn't set above, keep low
  if (!payload.reasoning_effort) payload.reasoning_effort = cfg.reasoningEffort;

  let data;
  for (let round = 0; ; round++) {
    const r = await chat(cfg, payload, log);
    if (r.error) return r.error;
    data = r.data;
    const msg = (data.choices || [])[0]?.message || {};
    const searches = (msg.tool_calls || []).filter((c) => SERVER_TOOLS.has(c.function?.name));
    if (!ragOn || !searches.length || round >= 2) break;
    payload.messages.push({ role: 'assistant', content: msg.content || '', tool_calls: searches });
    for (const c of searches) {
      const a = parseArgs(c.function.arguments);
      const found = await ragSearch(cfg, { query: a.query || '', subject: a.subject, section: a.section }, log);
      const text = evidence(found, a.subject === GUIDE ? GUIDE_MIN : NOT_COVERED);
      if (text) hits.push(...found.results);
      payload.messages.push({ role: 'tool', tool_call_id: c.id, content: text || NOT_COVERED_TEXT });
    }
  }
  // Retry once with low effort if reasoning consumed all tokens (content empty)
  const firstMsg = (data.choices || [])[0]?.message || {};
  if (!firstMsg.content?.trim() && firstMsg.reasoning_content) {
    log('[aleza-local] empty content after reasoning — retrying with low effort');
    payload.reasoning_effort = 'low';
    const r2 = await chat(cfg, payload, log);
    if (!r2.error) data = r2.data;
  }
  const finalMsg = (data.choices || [])[0]?.message;
  // Last resort: if still no content and Q&A bank has a strong match, use the verified answer
  if (!finalMsg?.content?.trim() && bestQa?.answer) {
    log(`[aleza-local] model produced no content — using Q&A bank answer (score ${bestQa.score.toFixed(2)})`);
    if (finalMsg) finalMsg.content = bestQa.answer;
    else data.choices = [{ message: { role: 'assistant', content: bestQa.answer }, finish_reason: 'stop' }];
  }
  if (finalMsg?.tool_calls) {
    finalMsg.tool_calls = finalMsg.tool_calls.filter((c) => !SERVER_TOOLS.has(c.function?.name));
  }
  if (finalMsg?.content) finalMsg.content = stripSourceRefs(finalMsg.content);
  if (hits.length && finalMsg?.content) {
    const userText = payload.messages.filter((m) => m.role === 'user').map((m) => typeof m.content === 'string' ? m.content : '').join('\n');
    const notes = answerNotes(finalMsg.content, hits, userText);
    if (notes) {
      finalMsg.content += notes;
      log(`[aleza-local] answer notes: ${notes.trim().replace(/\n/g, ' | ')}`);
    }
  }
  return { status: 200, data: toGemini(data) };
}
