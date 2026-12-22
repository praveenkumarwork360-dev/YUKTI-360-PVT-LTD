// Tests scripts/alezaLocalBridge.mjs's study-material (RAG) wiring against the REAL search
// server on 127.0.0.1:8765 and a FAKE Ollama (records each payload, replies from a script).
// Usage (from CA_studio\Yukti 360, with the search server answering - npm run dev starts it):
//   node scripts/aleza-tests/test_bridge_rag.mjs [bridge.mjs] [captured request.json]
// Defaults: ../alezaLocalBridge.mjs and bot_request_sample.json (a real app request, demo company).
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [bridgePath = path.join(here, '..', 'alezaLocalBridge.mjs'),
  requestPath = path.join(here, 'bot_request_sample.json')] = process.argv.slice(2);
const b = await import(pathToFileURL(bridgePath).href);
const base = JSON.parse(readFileSync(requestPath, 'utf8'));

let replies = [];
const seen = [];
const fake = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    if (req.method === 'GET') { res.setHeader('content-type', 'application/json'); res.end('{"version":"fake"}'); return; }
    const body = JSON.parse(raw);
    seen.push(body);
    // a 1-token cache-checkpoint call doesn't take the scripted answer meant for the real call
    const message = body.options?.num_predict === 1 ? { role: 'assistant', content: '' }
      : replies.shift() || { role: 'assistant', content: 'fallback' };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ model: 'fake', message, done_reason: 'stop', prompt_eval_count: 1, eval_count: 1 }));
  });
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
const cfg = { ...b.configFromEnv({}), host: `http://127.0.0.1:${fake.address().port}`,
  warmFile: path.join(os.tmpdir(), 'aleza-test-warmup.json') };   // never inside the repo
const logs = [];
const log = (l) => logs.push(l);

let fails = 0;
const check = (name, ok, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); };
const ask = (q) => ({ ...base, contents: [{ role: 'user', parts: [{ text: q }] }] });
const names = (p) => (p.tools || []).map((t) => t.function.name);

// A: study question -> searched first, passages placed right after the question
replies = [{ role: 'assistant', content: 'Cash book vs pass book is in (93955bos-aps6170-ch3.pdf, p. 7).' }];
seen.length = 0;
let out = await b.handleRequest(ask('where is cash book vs pass book covered in the study material?'), cfg, log);
check('A study question: cache checkpoint first, ending at the question, 1-token answer',
  seen.length === 2 && seen[0].messages.at(-1).role === 'user' && seen[0].options.num_predict === 1, `${seen.length} model calls`);
let p = seen[1];
const toolMsg = p.messages.find((m) => m.role === 'tool' && m.tool_name === b.SEARCH_NAME);
check('A study question: search tool offered to the model', names(p).includes(b.SEARCH_NAME), `${names(p).length} tools`);
check('A study question: study-material rules added to the system prompt', p.messages[0].content.includes('AS A SENIOR CHARTERED ACCOUNTANT'));
check('A study question: passages injected right after the question',
  p.messages.at(-2).tool_calls?.[0]?.function?.name === b.SEARCH_NAME && p.messages.at(-1) === toolMsg);
check('A study question: passages from the BRS chapter, without file names or pages',
  /Bank Reconciliation Statement/i.test(toolMsg?.content || '') && !/\.pdf|\| p\. \d/.test(toolMsg?.content || ''), toolMsg?.content.split('\n')[0]);
const textA = out.data.candidates[0].content.parts[0].text;
check('A study question: answer shown without the PDF reference', out.status === 200 && textA === 'Cash book vs pass book is in.', JSON.stringify(textA));

// B: app command -> no automatic search; the model searches itself, then navigates
replies = [
  { role: 'assistant', content: '', tool_calls: [{ function: { name: b.SEARCH_NAME, arguments: { query: 'trial balance meaning' } } }] },
  { role: 'assistant', content: '', tool_calls: [{ function: { name: 'navigate_to_page', arguments: { page: 'trial-balance' } } }] },
];
seen.length = 0;
out = await b.handleRequest(ask('open the trial balance and check whether it tallies'), cfg, log);
check('B app command: no automatic search', !seen[0].messages.some((m) => m.role === 'tool'));
check("B app command: the model's own search runs in the bridge", seen.length === 2 &&
  seen[1].messages.at(-1).role === 'tool' && seen[1].messages.at(-1).content.includes('study text'), `${seen.length} model calls`);
const parts = out.data.candidates[0].content.parts;
check('B app command: browser gets only the app tool call',
  parts.length === 1 && parts[0].functionCall?.name === 'navigate_to_page');

// A2: a later step of the same run (app tool result after the question) -> no new checkpoint
replies = [{ role: 'assistant', content: 'done' }];
seen.length = 0;
await b.handleRequest({ ...base, contents: [
  { role: 'user', parts: [{ text: 'what is a bank reconciliation statement? open its page too' }] },
  { role: 'model', parts: [{ functionCall: { name: 'navigate_to_page', args: { page: 'brs' } } }] },
  { role: 'user', parts: [{ functionResponse: { name: 'navigate_to_page', response: { success: true } } }] },
] }, cfg, log);
check('A2 later step of a run: no extra checkpoint call', seen.length === 1, `${seen.length} model calls`);

// E: notes under answers built from study material
const hits = [{ file_name: 'a-ch3.pdf', page_number: 7, page_end: 8, text: 'Bank charges of Rs 5,000 were debited; the time limit is 8 years and the rate is 18 per cent.' },
  { file_name: 'a-ch3.pdf', page_number: 12, page_end: 12, text: 'Cheques issued but not presented.' }];
let n = b.answerNotes('A cash book is kept by the business.', hits, 'question');
check('E clean answer: no source line added', n === '', JSON.stringify(n));
n = b.answerNotes('Charges were ₹5,000 at 18% for 8 years (a-ch3.pdf, p. 7).', hits, 'q');
check('E figures that are in the passages are not flagged', n === '', JSON.stringify(n));
n = b.answerNotes('Pay ₹7,500 within 10 days for 3 years (a-ch3.pdf, p. 7).', hits, 'q');
check('E invented amount and periods flagged', n.includes('₹7,500') && n.includes('10 days') && n.includes('3 years') && !n.includes('yea₹'), n.trim());
const st = b.stripSourceRefs('A cash book is kept by you (93955bos-aps6170-ch3.pdf, p. 7-8) [2]. Limit is ₹40 lakh (section 22).\n**File:** \`93955bos-aps6170-ch3.pdf\`\n**Pages:** 7-8\nDone (p. 12).');
check('E source references removed, other brackets kept', st === 'A cash book is kept by you. Limit is ₹40 lakh (section 22).\n\nDone.', JSON.stringify(st));
n = b.answerNotes('My turnover of ₹35 lakh (a-ch3.pdf, p. 7)', hits, 'I have a turnover of 35 lakh');
check("E figures from the user's own message are not flagged", n === '', JSON.stringify(n));

// S: company-specific lines move after the tools; the shared part is the same for every company
const sysText = base.systemInstruction.parts.map((x) => x.text).join('');
const other = sysText.replace('"Demo Traders" (Proprietorship)', '"Sharma & Co" (Partnership Firm)');
const s1 = b.splitSystem(sysText), s2 = b.splitSystem(other);
check('S split: company name is no longer in the shared part', !s1.shared.includes('Demo Traders') && s1.company.includes('"Demo Traders" (Proprietorship)'));
check('S split: shared part identical for two companies', s1.shared === s2.shared && s1.company !== s2.company,
  `shared ~${Math.round(s1.shared.length / 3.45)} tok, company part ~${Math.round(s1.company.length / 3.45)} tok`);
check('S split: entity notes go with the company part', s1.company.includes('ENTITY-WISE KNOWLEDGE') && !s1.shared.includes('ENTITY-WISE KNOWLEDGE'));
check('S split: nothing lost', s1.shared.length + s1.company.length > sysText.length - 200);
check('S split: unknown prompt is left whole', b.splitSystem('hello').shared === 'hello' && b.splitSystem('hello').company === '');
const firstReal = seen.length ? null : null;
replies = [{ role: 'assistant', content: 'ok' }];
seen.length = 0;
await b.handleRequest(ask('list the last five journal entries'), cfg, log);
check('S request: company part sent as a second system message after the tools', seen[0].messages[1].role === 'system' &&
  seen[0].messages[1].content.startsWith('COMPANY CONTEXT') && seen[0].messages[0].content.includes('AS A SENIOR CHARTERED ACCOUNTANT'));

// W: warm-up reads the saved shared part, then the last company's part
const saved = JSON.parse(readFileSync(cfg.warmFile, 'utf8'));
check('W saved after a question', saved.shared?.role === 'system' && saved.company?.content.startsWith('COMPANY CONTEXT') && saved.tools.length === 51);
seen.length = 0;
await b.warmUp(cfg, log);
check('W warm-up: shared part, then shared + company, 1 token each', seen.length === 2 && seen[0].messages.length === 1 &&
  seen[1].messages.length === 2 && seen.every((x) => x.options.num_predict === 1 && x.tools.length === 51), `${seen.length} calls`);
seen.length = 0;
await b.warmUp({ ...cfg, warmup: false }, log);
check('W ALEZA_WARMUP=0: no warm-up', seen.length === 0);

// F: plain page commands open the page at once, with no model call
seen.length = 0;
let fp = await b.handleRequest(ask('open to ledger page'), cfg, log);
let fpPart = fp.data.candidates[0].content.parts[0];
check('F page command: navigate_to_page(ledger) with no model call', seen.length === 0 &&
  fpPart.functionCall?.name === 'navigate_to_page' && fpPart.functionCall.args.page === 'ledger', JSON.stringify(fpPart));
fp = await b.handleRequest({ ...base, contents: [
  { role: 'user', parts: [{ text: 'open to ledger page' }] },
  { role: 'model', parts: [fpPart] },
  { role: 'user', parts: [{ functionResponse: { name: 'navigate_to_page', response: { success: true, data: { navigated_to: 'ledger' } } } }] },
] }, cfg, log);
check('F page command: one-line reply after the page opens, still no model call', seen.length === 0 &&
  fp.data.candidates[0].content.parts[0].text === 'Opened the Ledger page.', fp.data.candidates[0].content.parts[0].text);
replies = [{ role: 'assistant', content: 'model answer' }];
await b.handleRequest(ask('open ledger of cash account'), cfg, log);
check('F more than a page name goes to the model', seen.length === 1);

// Q: the instant reply: plain sentences, no file names or pages, never the disclaimer page
const qa = await b.quickAnswer('what is the difference between cash book and pass book, in simple words?', cfg, () => {});
check('Q instant reply: "Quick answer:" with no file names or pages', !!qa && qa.text.startsWith('Quick answer:') && !/\.pdf|\bp\. \d/.test(qa.text), qa && qa.text.split('\n')[1]);
const qb = await b.quickAnswer('Explain how a Senior CA would approach verifying an entry or compliance requirement, and what checks are there?', cfg, () => {});
check('Q instant reply: never the front-matter disclaimer', !qb || !/Board of Studies|Study Material has been prepared/i.test(qb.text), qb ? qb.text.split('\n')[1] : 'no instant reply');

// L: lookup_statute is answered from the documents inside the bridge, never by the app
replies = [
  { role: 'assistant', content: '', tool_calls: [{ function: { name: 'lookup_statute', arguments: { query: 'tax audit of accounts' } } }] },
  { role: 'assistant', content: 'Tax audit applies when turnover exceeds the limit.' },
];
seen.length = 0;
out = await b.handleRequest(ask('hello there'), cfg, log);
const lastTool = seen[1]?.messages.at(-1);
check('L lookup_statute searched in the documents by the bridge', seen.length === 2 && lastTool?.role === 'tool' &&
  lastTool.tool_name === 'lookup_statute' && lastTool.content.length > 200, lastTool && lastTool.content.slice(0, 60));
check('L the app never sees lookup_statute', !out.data.candidates[0].content.parts.some((p) => p.functionCall));

// N: a question the study material doesn't cover -> told to say so, not to answer from memory
replies = [{ role: 'assistant', content: 'That is not covered in your study material.' }];
seen.length = 0;
await b.handleRequest(ask('What is the capital of France?'), cfg, log);
const nTool = seen.at(-1).messages.find((m) => m.role === 'tool');
check('N not covered: the model is told to say so', !!nTool && nTool.content.startsWith('NOT COVERED'), nTool && nTool.content.slice(0, 50));

// H: "how do I" in the software -> the matching user-guide section at once, no model
seen.length = 0;
out = await b.handleRequest(ask('How do I create a journal entry in this software?'), cfg, log);
const hText = out.data.candidates[0].content.parts[0].text || '';
check('H how-to: answered from the user guide at once, no model call', seen.length === 0 && hText.startsWith('The New Entry dialog'), hText.split('\n')[0]);
replies = [{ role: 'assistant', content: 'I can help with Yukti 360.' }];
seen.length = 0;
await b.handleRequest(ask('How do I bake a cake in this app?'), cfg, log);
check('H unrelated how-to: no guide answer, goes to the model with no passages', seen.length >= 1 && !seen.at(-1).messages.some((m) => m.role === 'tool'));

// C: search switched off -> nothing added
replies = [{ role: 'assistant', content: 'ok' }];
seen.length = 0;
await b.handleRequest(ask('what is a bank reconciliation statement?'), { ...cfg, rag: false }, log);
check('C ALEZA_RAG=0: no search tool, no passages', !names(seen[0]).includes(b.SEARCH_NAME) && !seen[0].messages.some((m) => m.role === 'tool'));

// D: Ollama down -> clear "offline" error, never an API-key message
out = await b.handleRequest(ask('what is a bank reconciliation statement?'), { ...cfg, host: 'http://127.0.0.1:9' }, log);
check('D Ollama down: 503 "offline" error (no API-key wording)', out.status === 503 &&
  /offline/i.test(out.data.error) && !/api key|missing|auth/i.test(out.data.error), out.data.error.slice(0, 70));

console.log('\nbridge log:\n  ' + logs.join('\n  '));
fake.close();
process.exit(fails ? 1 : 0);
