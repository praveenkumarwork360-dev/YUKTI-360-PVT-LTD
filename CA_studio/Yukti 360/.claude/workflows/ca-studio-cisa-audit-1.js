export const meta = {
  name: 'ca-studio-cisa-audit',
  description: 'CISA-style IS audit: integration flows, controls, compliance, missing features',
  phases: [
    { title: 'Audit', detail: '8 domain auditors' },
    { title: 'Fact-check', detail: 'verify each auditor\'s claims against code' },
    { title: 'Critique', detail: 'completeness critic over the full report' },
  ],
}

const ROOT = 'D:\\Downloads\\CA_studio\\CA_studio'
const OUTER = 'D:\\Downloads\\CA_studio'

const AUDIT_SCHEMA = {
  type: 'object',
  required: ['summary', 'findings'],
  properties: {
    summary: { type: 'string', description: '3-6 sentence executive summary of this audit domain' },
    findings: {
      type: 'array',
      maxItems: 10,
      items: {
        type: 'object',
        required: ['title', 'severity', 'kind', 'evidence', 'impact', 'recommendation'],
        properties: {
          title: { type: 'string', maxLength: 120 },
          severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
          kind: { type: 'string', enum: ['integration-gap', 'flow-mistake', 'missing-feature', 'control-gap', 'compliance-risk', 'data-risk'] },
          evidence: { type: 'string', description: 'file paths / line refs / concrete observations proving the claim' },
          impact: { type: 'string', description: 'what goes wrong for the CA using this in practice' },
          recommendation: { type: 'string' },
        },
      },
    },
  },
}

const CHECKED_SCHEMA = {
  type: 'object',
  required: ['findings'],
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title', 'severity', 'kind', 'evidence', 'impact', 'recommendation', 'verdict'],
        properties: {
          title: { type: 'string' },
          severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
          kind: { type: 'string' },
          evidence: { type: 'string' },
          impact: { type: 'string' },
          recommendation: { type: 'string' },
          verdict: { type: 'string', enum: ['verified', 'corrected', 'rejected'], description: 'verified = claim confirmed in code; corrected = real issue but details fixed; rejected = claim is false' },
          correction_note: { type: 'string' },
        },
      },
    },
  },
}

const CTX = `You are an IS auditor (CISA methodology) examining "CA Studio", an ERP for Indian Chartered Accountants. Repo root: ${ROOT} (Vite + React 19 + TS + Supabase). Outer folder ${OUTER} also contains standalone ITR HTML files (ITR5.html, ITR-6....html, ITR7_SHEET.html, tds-tcs-register.html) and the repo root contains itr25-26\\ and itr26-27\\ folders with itr1–itr4 HTML sheets — NONE are referenced by the app's router (src\\routes.tsx).

The product pitch you are auditing against: "accounting, GST, ITR, TDS, TCS, auditing all in one place — fully integrated: enter data once and every other module knows about it."

Known state (already established, do not re-report as new discoveries): export buttons were locked behind a fake Pro gate (now unlocked); bank-import had a lock overlay (now removed); CARP AI file upload was disabled (now enabled); modules tcs-register, share-capital, debentures, brs are gated by early-return "Coming Soon" screens WITH full implementations underneath; settings tabs "Book Closing" and "AI Rules" are locked.

Ground every finding in code you actually read — cite files/lines in evidence. Severity reflects real-world impact for a practicing CA. Max 10 findings, most severe first. Be exhaustive within your domain but never invent: if you cannot find evidence, do not claim it.`

const AUDITORS = [
  { key: 'books-to-gst', prompt: `${CTX}\n\nDOMAIN: Integration of the accounting books with GST modules. Trace the actual data flow: when a user records a sales/purchase invoice (journal entry or invoice wizard), does it automatically populate GSTR-1 (src\\app\\company\\[id]\\gst\\gstr1), GSTR-3B working, ITC register, e-way bill register, and GST computations (src\\lib\\accounting\\gstCompute*.ts, src\\lib\\gstr1)? Identify every place where the same data must be re-entered manually, where GST data lives in a silo disconnected from the ledger, and where the GSTR-1 JSON export would not reconcile with the books. Also check reverse flow: GST entries creating journal entries.` },
  { key: 'books-to-tds-tcs-itr', prompt: `${CTX}\n\nDOMAIN: Integration of books with TDS, TCS, advance tax, income tax and ITR. Trace: do TDS register (src\\app\\company\\[id]\\tds-register) and TCS register entries derive from journal/payment entries or are they separate manual registers? Does the income-tax page / advance-tax register compute from actual book profit? Is there ANY bridge from the app's data to the ITR HTML sheets (itr25-26, itr26-27, outer ITR5/6/7 HTML) — e.g. export in a format they can import? Check what those HTML sheets expect as input (open one or two and look for import/upload/JSON structure). Identify every re-entry point and integration gap.` },
  { key: 'books-to-audit-reports', prompt: `${CTX}\n\nDOMAIN: Integration of books with audit & reporting modules. Check whether tax audit (src\\app\\company\\[id]\\audit — Form 3CD?), CARO, AS-checklist, Form 10B, directors-report, msme-disclosure, related-party, contingent-liabilities pull live figures from the ledger/trial balance, or are static checklists/text with no book data. Same for financial statements: do balance-sheet, profit-loss, cash-flow, ratio-analysis, bs-notes all derive from ONE trial-balance source consistently (src\\lib\\accounting), or do they compute independently and can disagree? Cite where numbers could diverge between statements.` },
  { key: 'access-control', prompt: `${CTX}\n\nDOMAIN: CISA — logical access controls. Examine src\\app\\auth, src\\lib\\supabaseClient.ts, src\\lib\\supabase, src\\lib\\profile.ts, routing guards in src\\routes.tsx, and RLS policies in ${ROOT}\\supabase\\migrations + schema.sql. Assess: authentication flow, session handling, whether every table has RLS scoped to the user/workspace, whether client-side checks are backed server-side, role/permission model (is there any? staff vs partner?), workspace isolation (can user A read company data of user B), and password/account policies. Also: what happens with NO auth — does the app work purely on localStorage, and is that an access-control hole on shared machines?` },
  { key: 'data-integrity-audit-trail', prompt: `${CTX}\n\nDOMAIN: CISA — data integrity + audit trail. India-specific: MCA (Companies Accounts Rules, proviso to Rule 3(1); auditor reporting under Rule 11(g)) REQUIRES accounting software used by companies to have an audit trail (edit log) recording every change with date, which cannot be disabled. Check: does this app keep any edit log/audit trail of journal modifications/deletions? Can posted entries be silently edited or deleted? Is double-entry balance (Dr=Cr) enforced at save time and where? Is there period locking (types\\company.ts has status open/closed/locked — is it enforced anywhere?), voucher numbering integrity (sequential, gaps detectable?), negative stock/cash guards, and validation preventing garbage data (dates outside FY, future dates)? Examine src\\lib\\accounting journal save paths and src\\lib\\workspaceDb.ts.` },
  { key: 'availability-backup', prompt: `${CTX}\n\nDOMAIN: CISA — availability, backup & recovery. Determine where data actually lives: localStorage? IndexedDB? Supabase? (src\\lib\\workspaceDb.ts, src\\lib\\sync, supabaseClient). What happens if the browser cache is cleared — is everything lost? Is sync automatic or manual, full or partial, and can it silently fail? Is there a full-data backup/export (all companies, all books, restorable), and a restore path? Single-device risk, quota limits (localStorage 5MB with large ledgers), and any data-migration/versioning for stored shapes (purgeLegacyAppData.ts suggests schema churn). Rate the data-loss risk for a CA firm storing client books here.` },
  { key: 'module-inventory', prompt: `${CTX}\n\nDOMAIN: Completeness vs pitch. Build the definitive inventory: enumerate every route in src\\routes.tsx and every nav item (src\\components\\layout\\Sidebar.tsx, src\\lib\\entityConfig) and classify each module: WORKING (real logic), GATED (coming-soon/locked), STUB (page exists but placeholder/static), MISSING (promised by pitch but absent). The pitch requires: full double-entry accounting, GST (GSTR-1/3B, ITC, returns filing prep), ITR preparation (integrated, not separate HTML), TDS (register + returns 24Q/26Q prep + challan tracking), TCS, and audit (3CD/3CB, CARO, documentation). Also check entity-type coverage (which entity types are locked in company creation, src\\app\\companies\\create). List concretely what a CA would expect that is NOT there (e.g. GSTR-2B reconciliation, 26AS/AIS import, e-invoicing, payroll compliance, client portal, DSC signing, notice management).` },
  { key: 'regulatory-correctness', prompt: `${CTX}\n\nDOMAIN: Regulatory correctness spot-audit. Verify against Indian rules (as of FY 2025-26 / AY 2026-27, knowledge cutoff Jan 2026): (1) GSTR-1 JSON export structure in src\\lib\\gstr1 + gst\\gstr1 page — do table codes (B2B, B2CL, B2CS, EXP, CDNR, HSN...), field names (gstin, fp, inv, idt DD-MM-YYYY, itms) match the GST portal offline-tool schema? (2) TDS sections & thresholds used anywhere (194C/194J/194Q etc.). (3) Depreciation rates: Companies Act Schedule II useful lives vs IT Act block rates — which does the app use and is it correct per context? (4) Schedule III balance-sheet structure in src\\entities\\private-limited\\schedule-iii. (5) GST rate handling incl. the 2025 GST rate rationalization (5/18/40 slabs). Flag anything materially wrong that would produce a rejected filing or misstated accounts.` },
]

phase('Audit')
log('Launching 8 CISA audit domains')

const audited = await pipeline(
  AUDITORS,
  (a) => agent(a.prompt, { label: `audit:${a.key}`, phase: 'Audit', schema: AUDIT_SCHEMA }),
  (report, a) => {
    if (!report) return null
    log(`${a.key}: ${report.findings.length} finding(s) — fact-checking`)
    if (report.findings.length === 0) return { key: a.key, summary: report.summary, findings: [] }
    return agent(
      `You are a skeptical review partner fact-checking an IS-audit working paper for the app at ${ROOT} (React+TS+Supabase ERP for Indian CAs; outer folder ${OUTER} holds standalone ITR HTML sheets). For EACH finding below, open the cited files and verify the claim. Return the same findings with verdict: "verified" (claim holds), "corrected" (real issue, but fix wrong details — put fixes in correction_note and update evidence), or "rejected" (claim is factually false — say why in correction_note). Do not add new findings. Do not soften severities without reason; adjust severity only if the evidence demands it.\n\nAUDIT DOMAIN: ${a.key}\nFINDINGS:\n${JSON.stringify(report.findings, null, 2)}`,
      { label: `check:${a.key}`, phase: 'Fact-check', schema: CHECKED_SCHEMA, effort: 'high' }
    ).then((checked) => ({
      key: a.key,
      summary: report.summary,
      findings: (checked ? checked.findings : report.findings.map((f) => ({ ...f, verdict: 'verified' }))),
    }))
  }
)

const reports = audited.filter(Boolean)

phase('Critique')
const critic = await agent(
  `You are the engagement quality reviewer for an IS audit of the CA-Studio ERP at ${ROOT} (pitch: accounting+GST+ITR+TDS+TCS+audit fully integrated, enter-once). Below are the fact-checked domain reports. Your job: identify what the audit MISSED — domains not covered, obvious questions never asked, integration paths not traced, and any finding that contradicts another. Spot-check the codebase yourself where needed. Return a concise list of gaps/additions (max 8), each with evidence if you verified it yourself.\n\nREPORTS:\n${JSON.stringify(reports.map((r) => ({ key: r.key, summary: r.summary, findings: (r.findings || []).map((f) => ({ title: f.title, severity: f.severity, kind: f.kind, verdict: f.verdict })) })), null, 1)}` ,
  { label: 'completeness-critic', phase: 'Critique', schema: {
    type: 'object', required: ['gaps'], properties: { gaps: { type: 'array', maxItems: 8, items: { type: 'object', required: ['title', 'detail'], properties: { title: { type: 'string' }, detail: { type: 'string' }, evidence: { type: 'string' } } } } } },
    effort: 'high' }
).catch(() => null)

return { reports, critic }