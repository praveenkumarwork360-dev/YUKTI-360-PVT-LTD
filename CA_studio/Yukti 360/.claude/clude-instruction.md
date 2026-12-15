# Yukti 360 — agent instructions

Reuse this file at the start of any coding session. It describes the repo as it is. `docs/MASTER-PLAN.md` is the roadmap; do not treat planned folders (`yukti-agent/`, `src/lib/agent/`) as existing code. The root `README.md` describes an old Python tool layer and is not the app.



Product: one workspace for an Indian CA practice — books, GST, income-tax returns, TDS/TCS, and audit working papers. Package name: `ca-software`. Dev server: `http://localhost:3000` (`strictPort`).

## Commands

```bash
npm run dev       # Vite on port 3000
npm run lint      # eslint .
npm run verify    # node scripts/verify_all.mjs (also runs as prebuild)
npm run build     # verify, then vite build
npm run preview
```

TypeScript is `strict`, `noEmit`. Path alias `@/*` → `src/*`. `radix-ui` resolves to `src/shims/radix-ui`. Stack: React 19, React Router 7, Vite 6, Tailwind 4, Zod 4. UI pieces: lucide-react, sonner, recharts, cmdk. Documents: xlsx, jspdf, pdfjs-dist. The 3D avatar (`three`, `@react-three/*`) must stay on a lazy import so it does not enter the first-paint bundle.

Copy `.env.example` to `.env`. Empty Supabase vars mean fully offline. Never commit `.env`. Never prefix server secrets with `VITE_` (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `SANDBOX_*`).

## How the app is shaped

This is a Vite SPA, not Next.js. Folders like `src/app/company/[id]/` are a route map only. The real router is `src/routes.tsx` (`createBrowserRouter`, lazy pages via `lazyPage`).

Three runtimes, only the first is the web app:

1. **Web app** — React UI. Source of truth in the browser: `localStorage` key `ca_offline_db_v2` (`src/lib/offlineDb.ts`). Optional mirror: Supabase (`src/lib/sync/cloudSync.ts`, `src/lib/supabaseClient.ts`). Schema: `supabase/migrations/`.
2. **IT portal extension** — `it-portal-extension/`. Chrome/Edge helper for incometax.gov.in. Encrypted vault. It fills login fields; the human completes OTP and submit.
3. **Portal agent** — described in `docs/MASTER-PLAN.md` (localhost:7360, Playwright). Not in this repo. Do not scaffold it unless the task says so. GST portal calls today go through Sandbox.co.in (`netlify/functions/gst-sandbox.js`, `netlify/functions/_shared/sandboxCore.mjs`). Vite mirrors that function in dev.

AI assistant in the product UI is **Aleza**. Implementation is **CARP**: `src/lib/carp/` (Gemini tool-calling, tools run in the browser). Gemini is called only through `/.netlify/functions/gemini-plan` (dev middleware in `vite.config.ts`). Model: `VITE_GEMINI_MODEL` (default `gemini-3-flash-preview`). Destructive tools (`delete_journal_entry`, `bulk_delete_entries`, `delete_entity_data`, `bulk_move_to_ledger`) confirm before they run.

## Where code lives

| Area | Path | Rule |
|---|---|---|
| Routes | `src/routes.tsx` | Add a page here or it is unreachable |
| Pages | `src/app/company/[id]/<feature>/page.tsx` | Thin UI. Shared across entity types |
| Company shell | `src/app/company/[id]/layout.tsx` | Sidebar, header, Aleza panel, shortcuts |
| Sidebar visibility | `src/lib/entityConfig/*.ts` via `getEntityConfig` | `always` / `conditional` / `never` — do not hard-code nav in the page |
| Books DB | `src/lib/offlineDb.ts` | Only public functions. No raw `localStorage` for books |
| Journal math | `src/lib/accounting/*Compute.ts`, `validation.ts` | Statements read journals; they do not store a second ledger |
| Chart of accounts | `src/lib/masterCOA` (and `migrations/migrateCOAGroups.ts`) | Classify lines here |
| Entity labels | `src/lib/constants/entityTypes.ts` | 14 legal forms |
| Entity domain | `src/entities/<kebab>/` | Legal-form data only. **Built: `private-limited/`** |
| Entity init | `src/entities/initEntity.ts` | Called on company create. Only `pvt_ltd` has an initializer |
| GST | `src/lib/gst/`, `src/lib/gstr1/`, `src/app/company/[id]/gst/` | Keep JSON builders and stores if transport changes |
| ITR shell | `src/app/company/[id]/income-tax/` | React host around the vanilla forms |
| ITR forms | `public/tax-utilities/yukti/itr1` … `itr7` | Vanilla JS, A.Y. 2026-27. See that folder’s README |
| Hooks | `src/hooks/` | `useCompany`, `usePvtLtdData`, `useEntityConfig` |
| Types | `src/types/` | `company.ts`, `journal.ts` |

`docs/sandbox-gst-api/` is vendor schema reference. Do not hand-edit it to “fix” app behaviour.

## Data rules

`DbSchema` in `offlineDb.ts`:

- `companies`
- `journal_entries`
- `book_periods`
- `entity_data` — `{ company_id, module, section, data }`
- `custom_accounts`

Writes go through `offlineDb` helpers (`create` / `update` / `delete` / `upsertEntityData` / `getEntityData`). After journal create, update, or delete, the existing code emits `JOURNAL_DATA_CHANGED_EVENT` (`src/lib/journalSync.ts`) so open reports refresh. Invoice mutations emit `INVOICE_DATA_CHANGED_EVENT`. Keep that.

Journal invariant (`validateJournalEntry`, same band as the Supabase trigger):

- At least one line, valid date, account name on every line.
- Debit and credit are finite and non-negative.
- A line is not both debit and credit.
- `|totalDebit − totalCredit| ≤ 0.05`.
- Entry codes are permanent identifiers. Do not rename `entry_code` on update.

Entity blobs: `upsertEntityData(companyId, moduleKey, section, data)`. Private limited uses module `pvt_ltd` and the section keys in `src/entities/private-limited/SPEC.md` (`classification`, `compliance_calendar`, `ifc_package`, `registers`, `filing_trackers`, `audit`, `schedule_iii`).

ITR drafts are also `entity_data`, via `income-tax/lib/itrPersistence.ts` — not a new store.

Cloud: with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` set, `cloudSync` mirrors. RLS is per `user_id`. Without those vars the schema stays dormant. Do not require Supabase for a feature to work offline.

## Entity work

Build order and the two-layer split are in `src/entities/README.md`.

- **Nav spec** — `src/lib/entityConfig/<file>.ts` (which routes exist, Schedule III vs traditional statements, audit form).
- **Domain module** — `src/entities/<folder>/` (classification, compliance, registers, filings). Storage is `entity_data`, not a second journal.

Unless the task names another `entity_type`, edit `src/entities/private-limited/` plus the shared files the task actually needs. Do not add `opc/`, `llp/`, or other entity folders. Do not fork `offlineDb` into an entity folder.

New private-limited feature:

1. Domain logic → `src/entities/private-limited/<area>/`.
2. New persisted blob → a new `section` string, types, and an init default in `init.ts`.
3. UI → expose it from `src/hooks/usePvtLtdData.ts` and a page under `src/app/company/[id]/`.
4. New sidebar item → flag in `pvtLtd.ts`, route in `routes.tsx`, and the sidebar filter that already reads `getEntityConfig`.

Company pages are shared. Branch on `company.entity_type` or `usePvtLtdData()` inside the page. Schedule III vs traditional format comes from the entity config (`profitLossFormat`, `balanceSheetFormat`).

## GST

- GSTR-1 entry, JSON, and validation: `src/lib/gstr1/`.
- GSTR-3B from books / GSTR-1 / GSTR-2B / ledgers: `src/lib/gst/gstr3b/`.
- Portal download, e-invoice, e-way bill: `src/lib/gst/sandbox/`. The browser posts to `/.netlify/functions/gst-sandbox`; the function holds the Sandbox key.
- Test vs prod host matters (`SANDBOX_HOST`). A test key on the prod host returns 403.
- Public GSTIN search needs no session.

Do not delete the Sandbox client unless the task is the agent-bridge migration in the master plan. If transport changes, keep the GSTR JSON builders, parsers, and stores.

## Income tax (ITR)

React shell (do not draw a second page title, A.Y. caption, or due-date strip — the form already has a header):

| File | Job |
|---|---|
| `income-tax/lib/itrForms.ts` | Entity → form, catalogue, iframe URL |
| `income-tax/lib/itrBridge.ts` | Read/write the iframe’s `S` state |
| `income-tax/lib/itrPersistence.ts` | Snapshot / restore drafts |
| `income-tax/lib/itrPrefill.ts` | PAN, name, address from the company |
| `components/ItrFrame.tsx` | Iframe, size, autosave |
| `components/ItrTabs.tsx` | Hidden when the company has one chosen form |

The form chosen at company create lives on `company.entity_details.itrForm`.

Vanilla forms live in `public/tax-utilities/yukti/`. Read `public/tax-utilities/yukti/README.md` before editing one. Hard constraints:

- Script order in `index.html` matches `src/_loadorder.json`. Do not sort scripts.
- `95_shell.js` stays last on ITR-1/3/5/6/7. ITR-2 keeps `70_export.js`, `80_io.js`, `90_wiring.js` last.
- Do not unwrap IIFEs (ITR-7 `cg`/`pti`/`si`/`vda`, ITR-5/6 `cg`).
- One section per `30_sec_<id>.js`. Shared renderers live in `95_shell.js`.
- Addons are authored in `.itr-build/addons/` and copied by `split.mjs`. Do not retype a form from `ITR ORIGINAL/`.
- Re-check with `.itr-build/verify.mjs` and `runtime-check.mjs` after a split change.

`it-portal-extension` never stores a portal password in plain text, never submits OTP, and never clicks final login. Selector fixes belong in `it-portal-extension/src/selectors.js`.

## UI conventions

- Pages are default-exported function components. Many files start with `'use client'`.
- Styling is Tailwind on the page. Match the surrounding page (spacing, `text-xs` / slate text for empty and loading states).
- Icons: `lucide-react`. Toasts: `sonner`.
- Indian number display: `src/lib/utils/currencyFormat.ts`. Dates: `src/lib/utils/dateUtils.ts`.
- Company scope comes from `useCompany()` (`company`, `companyId`). Do not invent a second company id.
- Loading and missing company: short inline text, same pattern as `income-tax/page.tsx`.
- A new route is wired in `src/routes.tsx` and gated by `entityConfig` when it is entity-specific.
- Keep the eager JS graph small. Do not import `three`, `jspdf`, `xlsx`, or `pdfjs-dist` from the root layout or a shared header.

After a UI, layout, routing, or displayed-data change, run the app and exercise the flow in the browser (click, type, navigate), including any other page that reads the same state.

## Editing rules

- Read the file and the nearest README or `SPEC.md` before changing behaviour.
- Match names, types, and error handling already in that folder.
- Change only what the task needs. Do not rename public exports, storage keys, or event names as a drive-by.
- Do not bump `ca_offline_db_v2` unless the task is an explicit migration. A key bump wipes every local company.
- Money and tax figures go through the existing compute and `validateJournalEntry`. Do not invent a second tolerance.
- Secrets stay in `.env` and Netlify env. Client code calls the proxy paths, not Sandbox or Gemini directly.
- Do not commit `.env`, credential vaults, or sample returns that contain real PANs.
- Verify with `npm run lint` on touched TS, and `npm run verify` when the change is in ITR split files, load order, or the verify script.

## Task routing

| Task | Start here |
|---|---|
| Sidebar item missing / extra | `src/lib/entityConfig/<entity>.ts`, then `Sidebar.tsx` |
| Journal, TB, P&L, balance sheet, cash flow | `src/lib/accounting/`, then the page under `src/app/company/[id]/` |
| New voucher field | `src/types/journal.ts`, `validation.ts`, `offlineDb.ts`, manual entry UI |
| Private limited compliance, IFC, registers | `src/entities/private-limited/SPEC.md` |
| GSTR-1 JSON or validation | `src/lib/gstr1/` |
| GSTR-3B figure wrong | `src/lib/gst/gstr3b/` (which source: books, GSTR-1, 2B, portal) |
| GST portal / e-invoice / e-way | `src/lib/gst/sandbox/` and `netlify/functions/_shared/sandboxCore.mjs` |
| ITR field, rule, or section | `public/tax-utilities/yukti/<form>/src/30_sec_*.js` or `61_rules_*.js` |
| ITR prefill from company | `income-tax/lib/itrPrefill.ts` |
| Aleza tool or prompt | `src/lib/carp/` |
| Auth / sync | `src/lib/authGate.ts`, `src/lib/supabaseClient.ts`, `src/lib/sync/cloudSync.ts` |
| What is unfinished | `docs/MASTER-PLAN.md` — plan only, confirm against the tree before building |
