# Yukti 360 — Master Plan

**Goal:** Replace Tally, Winman, ClearTax, and every other CA tool. One platform. Every compliance. Zero portal visits.

---

## Architecture: Three-Tier System

```
┌─────────────────────────────────────────────────────────┐
│  YUKTI 360 WEB APP (React SPA)                          │
│  Accounting · Computation · Forms · Reports · AI        │
│  ↕ localStorage (offline-first) ↕ Supabase (cloud)     │
└──────────────────────┬──────────────────────────────────┘
                       │  local HTTP / WebSocket
┌──────────────────────┴──────────────────────────────────┐
│  YUKTI AGENT (local Node.js / Electron companion)       │
│  Playwright scripts · Portal sessions · File I/O        │
│  Manages: IT portal, GST portal, TRACES, MCA portal     │
└──────────────────────┬──────────────────────────────────┘
                       │
┌──────────────────────┴──────────────────────────────────┐
│  GOVERNMENT PORTALS                                      │
│  incometax.gov.in · gst.gov.in · tdscpc.gov.in · mca    │
└─────────────────────────────────────────────────────────┘
```

**Why this design:**
- Playwright CANNOT run in a browser — needs a local process
- Government portals block server-side automation (IP bans, CAPTCHAs)
- CA's machine is the only trusted origin for portal logins
- Web app stays deployable (Render/Netlify) for the UI; Agent is a lightweight desktop install
- Agent exposes `http://localhost:PORT/api` — the web app calls it like any backend

**Agent ↔ Web App protocol:**
```
POST /api/portal/login    { portal: "it"|"gst"|"traces", credentials }
POST /api/portal/download { portal, action: "ais"|"26as"|"prefill"|"gstr2b" }
POST /api/portal/file     { portal, action: "itr-upload"|"gstr1-file", data }
GET  /api/portal/status   → { sessions: { it: {active,expiry}, gst: {...} } }
WS   /ws/portal/progress  → streaming logs during long operations
```

**Sandbox.co.in removal plan:**
- `src/lib/gst/sandbox/` — entire directory replaced with Agent bridge
- `netlify/functions/gst-sandbox.js` — retire
- `netlify/functions/_shared/sandboxCore.mjs` — retire
- GST session management moves to Agent (Playwright handles OTP flow natively)
- Keep the internal data structures (GSTR-1 JSON builder, parsers, stores) — only the transport changes

---

## What's Built vs What's Needed

### ACCOUNTING (95% done)
| Module | Status | Gap |
|---|---|---|
| Journal / Ledger / TB | Done | — |
| Balance Sheet / P&L | Done | — |
| Cash Flow (AS-3) / Funds Flow | Done | — |
| Trading Account | Done | — |
| Bank Import (CSV → Journal) | Done | — |
| BRS | Done | — |
| Fixed Assets + Depreciation | Done | — |
| Inventory (FIFO/LIFO/WAvg) | Done | — |
| Debtors / Creditors / Ageing | Done | — |
| Bills Payable / Receivable | Done | — |
| Ratio Analysis | Done | — |
| 14 entity configs | Done | — |
| Double-entry validation | Done | — |
| Tally import | Done | — |

### GST (70% done — filing blocked on Agent)
| Module | Status | Gap |
|---|---|---|
| GSTR-1 data entry (B2B/B2CS/CDN/HSN/EXP) | Done | B2CS `typ`, HSN `rt`, CDNR `pos/inv_typ` fields (see Phase 1 plan) |
| GSTR-1 JSON generator | Done | Strip internal keys, emit new required fields |
| GSTR-2A/2B download + display | Done via Sandbox | Move to Agent |
| GSTR-3B computation (books/GSTR-1/2B/portal sources) | Done | — |
| ITC reconciliation | Done | — |
| GST ledgers (cash/credit/liability) | Done | — |
| Books ↔ Portal bridge | Done | — |
| GSTIN public search | Done | Keep — no auth needed |
| E-Invoice generation | Done via Sandbox | Move to Agent or keep API (NIC has public API) |
| E-Way Bill | Done via Sandbox | Move to Agent |
| **GSTR-1 e-filing** | **Phase 1 plan exists** | **Blocked: needs Agent for OTP + file** |
| **GSTR-3B e-filing** | **Not started** | **Needs Agent** |
| **GSTR-9 / 9C** | **Not started** | **Annual return — build after monthly returns work** |
| **HSN 2-digit/4-digit/6-digit enforcement** | Soft warning | Turnover-linked hard rule |

### ITR (60% done — forms built, automation needed)
| Module | Status | Gap |
|---|---|---|
| ITR-1 through ITR-7 form UIs | Done (7 vanilla-JS apps) | — |
| Entity → form routing | Done (`itrForms.ts`) | — |
| Draft save/restore (S state → localStorage) | Done (`itrPersistence.ts`) | — |
| Company → form prefill (PAN, name, DOB, address) | Done (`itrPrefill.ts`) | — |
| Parent ↔ iframe bridge | Done (`itrBridge.ts`) | — |
| Export return JSON | Done (each form's `buildReturn`) | — |
| **AIS download** | **Not automated** | **Agent: login → navigate → download JSON** |
| **26AS download** | **Not automated** | **Agent: login → navigate → download** |
| **Pre-fill XML download** | **Not automated** | **Agent: download → parse → inject into S** |
| **ITR e-filing (upload + verify)** | **Manual (opens portal)** | **Agent: upload JSON → DSC/EVC → get ACK** |
| **Tax computation from books** | **Partial** | **Books → taxable income → map to ITR fields** |
| **AIS ↔ Books reconciliation** | **Not built** | **Match AIS TDS/SFT entries with journal entries** |

### TDS/TCS (30% done — computation only)
| Module | Status | Gap |
|---|---|---|
| TDS computation (sections, rates, thresholds) | Done (`tdsCompute.ts`) | — |
| TCS computation | Done (`tcsCompute.ts`) | — |
| TDS/TCS bridge to journals | Done (`tdsTcsBridge.ts`) | — |
| TDS Register page | Done | — |
| TCS Register page | Done | — |
| **24Q/26Q/27Q return preparation** | **Not built** | **Build challan + deductee data → FVU format** |
| **TRACES portal integration** | **Not built** | **Agent: login → download → upload FVU** |
| **Form 16/16A generation** | **Not built** | **From 24Q/26Q data → PDF** |
| **Lower deduction certificate tracking** | **Not built** | — |
| **26QB/26QC/26QD (property/rent/contractor TDS)** | **Not built** | — |

### AUDIT & COMPLIANCE (40% done)
| Module | Status | Gap |
|---|---|---|
| Statutory audit framework | Done | — |
| CARO report | Done | — |
| AS checklist | Done | — |
| Directors report | Done | — |
| Accounting policies | Done | — |
| Related party | Done | — |
| Segment reporting | Done | — |
| MSME disclosure + ageing | Done | — |
| **Tax audit (Form 3CA/3CB/3CD)** | **Not built** | **Critical — every CA needs this** |
| **ROC annual returns (AOC-4, MGT-7)** | **Not built** | **MCA portal via Agent** |
| **Board resolutions / minutes** | **Not built** | — |

### CLIENT MANAGEMENT (20% done)
| Module | Status | Gap |
|---|---|---|
| Multi-company support | Done | — |
| Company 360 (CIN enrichment) | Done | — |
| **Deadline tracker (ITR/GST/TDS/ROC per client)** | **Not built** | **Critical for CA practice** |
| **Bulk filing (file GST for 50 clients)** | **Not built** | **Agent queues** |
| **Client documents vault** | **Partial (workspace)** | **Expand: receipts, certificates, notices** |
| **Fee tracking / billing** | **Not built** | — |

---

## Phase 1: ITR Automation (IMMEDIATE)

### 1A. Agent Bridge Layer
Build the local Agent server that the web app connects to.

```
yukti-agent/
  src/
    server.ts           Express/Fastify on localhost:7360
    portals/
      itPortal.ts       Playwright: IT portal login, navigation, download, upload
      gstPortal.ts      Playwright: GST portal (Phase 2)
      tracesPortal.ts   Playwright: TRACES (Phase 3)
    bridge/
      auth.ts           Credential vault (encrypted at rest, AES-256-GCM)
      session.ts        Portal session manager (cookies, tokens, expiry)
      progress.ts       WebSocket progress emitter
    scripts/
      downloadAis.ts    Navigate to AIS → download JSON
      download26as.ts   Navigate to 26AS → download text/PDF
      downloadPrefill.ts Download pre-fill XML for specific ITR + AY
      uploadItr.ts      Upload return JSON → submit → EVC/DSC → ACK number
```

**Agent ↔ Web App handshake:**
1. Web app pings `localhost:7360/api/health` on page load
2. If Agent not running → show "Install Yukti Agent" banner with download link
3. If Agent running → show green "Agent Connected" indicator
4. All portal operations route through Agent

### 1B. AIS Download + Parse

**IT portal AIS structure (what the download gives):**
```json
{
  "aisData": {
    "panNumber": "XXXXX1234X",
    "assessmentYear": "2026-27",
    "tdsDetails": [
      {*
        "section": "192",
        "tanOfDeductor": "DELX00001A",
        "nameOfDeductor": "ABC Pvt Ltd",
        "amountPaid": 1200000,
        "taxDeducted": 120000,
        "taxDeposited": 120000
      }
    ],
    "tcsDetails": [...],
    "sftInfo": [
      {
        "sftType": "SFT-005",
        "description": "Cash deposits",
        "reportedBy": "SBI",
        "amount": 500000
      }
    ],
    "otherInfo": {
      "interestIncome": [...],
      "dividendIncome": [...],
      "saleOfSecurities": [...],
      "foreignRemittance": [...]
    }
  }
}
```

**Flow:** Agent downloads AIS JSON → web app parses → maps to:
- TDS entries → pre-fill salary / interest / professional income sections
- SFT entries → flag for CA review (high-value transactions)
- Tax payments → pre-fill advance tax / self-assessment paid

### 1C. Pre-fill XML → ITR Form Injection

The IT portal provides a pre-fill XML for each ITR form. Structure varies per form but core:
```xml
<Prefill>
  <PersonalInfo>
    <PAN>XXXXX1234X</PAN>
    <Name>RAHUL KUMAR</Name>
    <DOB>1990-01-15</DOB>
    <AadhaarNo>XXXX XXXX 1234</AadhaarNo>
    <Address>...</Address>
  </PersonalInfo>
  <TaxesPaid>
    <TDSonSalary>
      <TDSonSalaryDtls>
        <EmployerOrDeductorOrCollector>
          <TAN>DELX00001A</TAN>
          <Name>ABC PVT LTD</Name>
        </EmployerOrDeductorOrCollector>
        <IncChrgSal>1200000</IncChrgSal>
        <TotalTDSSal>120000</TotalTDSSal>
      </TDSonSalaryDtls>
    </TDSonSalary>
    <AdvanceTax>...</AdvanceTax>
  </TaxesPaid>
  <ScheduleIF>...</ScheduleIF>
</Prefill>
```

**Flow:** Agent downloads XML → web app parses → maps to Yukti form `S` paths → `writeState()` injects into iframe.

### 1D. Automated ITR Filing

```
┌─────────────┐    ┌─────────────┐    ┌──────────────┐    ┌─────────────┐
│  Yukti Form  │───→│ buildReturn │───→│  Agent Upload │───→│  IT Portal  │
│  (S state)   │    │  (JSON)     │    │  (Playwright) │    │  (e-verify) │
└─────────────┘    └─────────────┘    └──────────────┘    └─────────────┘
                                           │
                                      ┌────┴────┐
                                      │  EVC OTP │ ← user enters in Yukti UI
                                      │  or DSC  │ ← Agent triggers DSC signer
                                      └─────────┘
                                           │
                                      ┌────┴────┐
                                      │   ACK    │ → stored in Yukti
                                      └─────────┘
```

**Agent script: uploadItr.ts**
1. Navigate to `eportal.incometax.gov.in`
2. Login (PAN + password from encrypted vault)
3. Navigate: e-File → Income Tax Returns → File Income Tax Return
4. Select AY, ITR form, filing mode (original/revised)
5. Choose "Upload pre-prepared return"
6. Upload the JSON from `buildReturn()`
7. If validation passes → proceed to verification
8. EVC: generate OTP → relay to Yukti UI → user enters → Agent submits
9. Capture ACK number → return to web app → store in company record

### 1E. Books → ITR Field Mapping

**The critical bridge that no one builds well.** Map accounting data directly to ITR schedules:

| Books Source | ITR-1 | ITR-3 | ITR-6 |
|---|---|---|---|
| Salary ledger (gross) | `IncomeFromSal.Salary` | `ScheduleS.Salary` | N/A |
| House Property ledger | `IncFromHP.GrossRent` | `ScheduleHP` | `ScheduleHP` |
| Interest income ledger | `IncFromOS.IntrstFrmSavBnk` | `ScheduleOS` | `ScheduleOS` |
| Depreciation register | N/A | `ScheduleDEP` | `ScheduleDEP` |
| P&L net profit | N/A | `ScheduleBP.NetProfitLossFromBusProfession` | `ScheduleBP` |
| Balance Sheet | N/A | `ScheduleAL` (ITR-3 assets/liab) | `ScheduleBS` |
| TDS register | `TDSonSalaries[]` | `ScheduleTDS1/2` | `ScheduleTDS1/2` |
| Advance Tax entries | `AdvanceTax[]` | `ScheduleIT` | `ScheduleIT` |
| 80C/80D/80G deductions | `Deductions80[]` | `Chapter VIA` | `Chapter VIA` |

Build: `src/lib/accounting/itrMapper.ts` — reads trial balance + specific ledgers + TDS register → emits a partial `S` object per ITR form → `writeState()` fills the form.

---

## Phase 2: GST Automation (after ITR)

### 2A. Replace Sandbox with Agent

**Current flow (Sandbox API):**
```
Browser → Netlify Function → Sandbox.co.in → GST Portal
         (gst-sandbox.js)    (GSP middleman)
```

**New flow (Agent):**
```
Browser → Agent (localhost:7360) → Playwright → GST Portal
                                   (direct)
```

**What Agent handles for GST:**
- Login: username + OTP (Playwright types OTP, waits for SMS/app)
- GSTR-2A/2B download: navigate → download JSON → return to web app
- GSTR-1 save/file: upload JSON → proceed → EVC → file → get ARN
- GSTR-3B file: fill values or upload → offset → EVC → file → get ARN
- E-Invoice: NIC portal or keep API (NIC has well-documented REST API, no GSP needed)
- E-Way Bill: NIC portal

### 2B. GST Portal JSON Schemas (reference)

**GSTR-1 save body (what we upload):**
```json
{
  "gstin": "29XXXXXXXXX1Z5",
  "ret_period": "072026",
  "b2b": [{
    "ctin": "27XXXXXXXXX1Z5",
    "inv": [{
      "inum": "INV001",
      "idt": "15-07-2026",
      "val": 118000,
      "pos": "27",
      "rchrg": "N",
      "inv_typ": "R",
      "itms": [{
        "num": 1,
        "itm_det": {
          "txval": 100000,
          "rt": 18,
          "iamt": 18000,
          "camt": 0,
          "samt": 0,
          "csamt": 0
        }
      }]
    }]
  }],
  "b2cs": [{
    "sply_ty": "INTRA",
    "rt": 18,
    "typ": "OE",
    "txval": 50000,
    "camt": 4500,
    "samt": 4500,
    "csamt": 0
  }],
  "hsn": {
    "data": [{
      "num": 1,
      "hsn_sc": "8471",
      "uqc": "NOS",
      "qty": 100,
      "rt": 18,
      "txval": 500000,
      "iamt": 0,
      "camt": 45000,
      "samt": 45000,
      "csamt": 0
    }]
  },
  "cdnr": [{
    "ctin": "27XXXXXXXXX1Z5",
    "nt": [{
      "ntty": "C",
      "nt_num": "CN001",
      "nt_dt": "20-07-2026",
      "pos": "27",
      "rchrg": "N",
      "inv_typ": "R",
      "val": 11800,
      "itms": [{
        "num": 1,
        "itm_det": { "txval": 10000, "rt": 18, "iamt": 0, "camt": 900, "samt": 900, "csamt": 0 }
      }]
    }]
  }],
  "nil": {
    "inv": [{
      "sply_ty": "INTRB2B",
      "nil_amt": 0,
      "expt_amt": 0,
      "ngsup_amt": 0
    }]
  },
  "doc_issue": {
    "doc_det": [{
      "doc_num": 1,
      "docs": [{
        "num": 1,
        "from": "INV001",
        "to": "INV050",
        "totnum": 50,
        "cancel": 2,
        "net_issue": 48
      }]
    }]
  }
}
```

**GSTR-3B structure:**
```json
{
  "gstin": "29XXXXXXXXX1Z5",
  "ret_period": "072026",
  "sup_details": {
    "osup_det": { "txval": 500000, "iamt": 0, "camt": 45000, "samt": 45000, "csamt": 0 },
    "osup_zero": { "txval": 0, "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 },
    "osup_nil_exmp": { "txval": 0 },
    "isup_rev": { "txval": 0, "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 },
    "osup_nongst": { "txval": 0 }
  },
  "itc_elg": {
    "itc_avl": [
      { "ty": "IMPG", "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 },
      { "ty": "IMPS", "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 },
      { "ty": "ISRC", "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 },
      { "ty": "ISD", "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 },
      { "ty": "OTH", "iamt": 0, "camt": 30000, "samt": 30000, "csamt": 0 }
    ],
    "itc_rev": [
      { "ty": "RUL", "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 },
      { "ty": "OTH", "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 }
    ],
    "itc_net": { "iamt": 0, "camt": 30000, "samt": 30000, "csamt": 0 },
    "itc_inelg": [
      { "ty": "RUL", "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 },
      { "ty": "OTH", "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 }
    ]
  },
  "intr_ltfee": {
    "intr_details": { "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 },
    "ltfee_details": { "iamt": 0, "camt": 0, "samt": 0, "csamt": 0 }
  },
  "inward_sup": {
    "isup_details": [
      { "ty": "GST", "inter": 0, "intra": 0 },
      { "ty": "NONGST", "inter": 0, "intra": 0 }
    ]
  }
}
```

---

## Phase 3: TDS/TCS Automation

### 3A. TDS Return Builder

**24Q (Salary TDS — quarterly):**
```
Form 24Q structure (FVU format):
  Batch Header: BH, form, quarter, TAN, PAN of employer, etc.
  Challan Detail: CD, BSR code, challan date, amount, etc.
  Deductee Detail: DD, PAN, name, section 192, amount, TDS deducted, etc.
```

Build: `src/lib/tds/returnBuilder.ts`
- Reads TDS register (from `tdsTcsBridge.ts`)
- Groups by quarter, section, challan
- Generates RPU-compatible text format OR direct TRACES upload

**26Q (Non-salary TDS — quarterly):**
Same structure, different sections (194A interest, 194C contractor, 194J professional, etc.)

### 3B. TRACES Portal via Agent

Agent scripts:
- `downloadForm16.ts` — login → download → PDF
- `downloadForm16A.ts` — per deductee, per quarter
- `upload26Q.ts` — login → upload FVU → submit
- `downloadJustification.ts` — TRACES justification report

### 3C. Form 16/16A Generation
From 24Q/26Q data → populate the statutory format → PDF/print.

---

## Phase 4: ROC/MCA Compliance

| Filing | Frequency | Portal |
|---|---|---|
| AOC-4 (financial statements) | Annual | MCA V3 |
| MGT-7 (annual return) | Annual | MCA V3 |
| DIR-3 KYC | Annual | MCA V3 |
| ADT-1 (auditor appointment) | Annual | MCA V3 |
| INC-20A (business commencement) | One-time | MCA V3 |
| Charge forms (CHG-1, CHG-4) | Event-based | MCA V3 |
| Board resolution templates | As needed | Internal |

Agent handles MCA V3 portal login + form pre-fill + filing. Web app generates the data.

---

## Phase 5: Practice Management (the killer feature)

What makes a CA STAY on Yukti 360 vs switch to Tally every quarter:

### 5A. Deadline Dashboard
```
┌──────────────────────────────────────────────┐
│  November 2026                                │
│  ─────────────────────────────────────────── │
│  7 Nov  — TDS deposit (Oct)         42 clients│
│  11 Nov — GSTR-1 (Oct)             38 clients │
│  13 Nov — GSTR-1 (Oct, QRMP)       12 clients│
│  20 Nov — GSTR-3B (Oct)            38 clients │
│  25 Nov — GST payment (Oct, QRMP)  12 clients│
│  30 Nov — ITR (audit cases, belated)  5 clients│
│  30 Nov — Tax audit report (3CA/3CD) 5 clients│
└──────────────────────────────────────────────┘
```

Auto-computed from: entity type + turnover + registration dates + filing status.

### 5B. Bulk Operations via Agent Queue
CA selects 50 clients → "File GSTR-3B for all" → Agent queues 50 Playwright sessions (sequential, 2-3 min each) → real-time progress → collect all ARNs.

### 5C. Client Portal
Read-only view for the assessee:
- Their filings (GST, ITR, TDS)
- Their financial statements
- Pending documents needed from them
- Secure document upload

---

## Competitive Edge — Why CAs Will Switch

| Feature | Tally Prime | Winman | ClearTax | **Yukti 360** |
|---|---|---|---|---|
| Accounting | Yes | No | No | **Yes** |
| GST filing | Via GSP (₹) | Manual | Yes (₹₹) | **Direct (free)** |
| ITR filing | No | Yes (₹) | Yes (₹₹) | **Direct (free)** |
| TDS filing | No | Yes (₹) | Partial | **Direct (free)** |
| Books → ITR auto-map | No | No | No | **Yes** |
| AIS reconciliation | No | No | Partial | **Yes** |
| Multi-entity (14 types) | No | Partial | Partial | **Yes** |
| AI assistant | No | No | No | **Yes (Aleza)** |
| Portal automation | No | No | No | **Yes (Agent)** |
| Offline-first | Yes | Yes | No | **Yes** |
| Modern UI | No | No | Yes | **Yes** |
| Per-client cost | ₹0 | ₹50-100 | ₹100-500 | **₹0** |

**The moat:** Direct portal automation eliminates the ₹50-500/client/year that CAs pay GSPs and ITR platforms. For a CA with 200 clients, that's ₹10K-1L/year saved. Plus zero context-switching — everything in one window.

---

## Files to Create (Phase 1)

```
yukti-agent/                          # NEW: companion desktop app
  package.json
  tsconfig.json
  src/
    index.ts                          # Express server on localhost:7360
    portals/itPortal.ts               # Playwright IT portal automation
    bridge/auth.ts                    # Encrypted credential vault
    bridge/session.ts                 # Portal session tracking
    bridge/progress.ts                # WebSocket progress emitter
    scripts/downloadAis.ts            # AIS download script
    scripts/download26as.ts           # 26AS download script
    scripts/downloadPrefill.ts        # Pre-fill XML download
    scripts/uploadItr.ts              # ITR upload + e-verify

src/lib/agent/                        # NEW: Agent bridge in web app
  agentClient.ts                      # HTTP client to localhost:7360
  agentStatus.ts                      # Connection status hook
  useAgent.ts                         # React hook: useAgent()

src/lib/accounting/
  itrMapper.ts                        # NEW: Books → ITR field mapper
  aisParser.ts                        # NEW: AIS JSON → structured data
  aisReconciler.ts                    # NEW: AIS ↔ books reconciliation

src/app/company/[id]/income-tax/
  components/AgentStatus.tsx           # NEW: Agent connection indicator
  components/AisView.tsx               # NEW: AIS data viewer
  components/PrefillButton.tsx         # NEW: "Auto-fill from books" button
  lib/itrPrefill.ts                    # EXTEND: add AIS + pre-fill XML injection
```

---

## Portal Data I Need From You

To build the Agent scripts, I need the actual DOM selectors and navigation flows. When you share your Playwright tool, I'll need:

1. **IT Portal flow:** Login page selectors, OTP entry, AIS page navigation, download button selectors, pre-fill download flow, ITR upload page flow
2. **GST Portal flow:** Login + OTP, return dashboard selectors, GSTR-1/3B page flows, file button flows
3. **TRACES flow:** Login, 26Q upload page, Form 16 download page

If you can capture a recording (Playwright codegen: `npx playwright codegen incometax.gov.in`), that gives me the exact selectors.

---

## Immediate Next Steps

1. **You share the Playwright IT portal tool** — I study it, understand the flow, build the Agent server around it
2. **I build `itrMapper.ts`** — books → ITR field mapping (can start now, no portal needed)
3. **I build `aisParser.ts`** — AIS JSON parser (need a sample AIS JSON from you, or I work from the known schema)
4. **I build the Agent bridge** — `agentClient.ts` + `useAgent()` hook in the web app
5. **We test end-to-end** — download AIS → parse → prefill → build return → upload → e-verify
