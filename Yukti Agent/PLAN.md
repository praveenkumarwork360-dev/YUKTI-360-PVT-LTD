# Yukti Agent — End-to-End Plan

## What It Is
An AI-powered CA assistant that lives inside the Yukti 360 robot (AssistantStage). It answers questions about Indian tax, GST, accounting standards, ITR filing — trained on your knowledge base using RAG.

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    YUKTI 360 (React SPA)                │
│                                                         │
│  User types in robot chat → POST /api/chat              │
└──────────────────────┬──────────────────────────────────┘
                       │ HTTP
                       ▼
┌─────────────────────────────────────────────────────────┐
│               YUKTI AGENT BACKEND (FastAPI)             │
│                                                         │
│  1. Receive user query                                  │
│  2. Embed query → vector (Groq / nomic-embed)           │
│  3. Search ChromaDB → top 5 relevant chunks             │
│  4. Build prompt: system + context chunks + user query   │
│  5. Send to Groq (Llama 3.1 8B) → stream response      │
│  6. Return answer to frontend                           │
└──────┬──────────────┬───────────────────────────────────┘
       │              │
       ▼              ▼
┌─────────────┐  ┌──────────────────────────────────────┐
│  ChromaDB   │  │          Groq API (Free)             │
│  (Vector DB)│  │  - Llama 3.1 8B (chat)               │
│             │  │  - Or Llama 3.1 70B (complex queries) │
│  Stores:    │  └──────────────────────────────────────┘
│  - Tax docs │
│  - GST rules│
│  - AS/IndAS │
│  - ITR help │
└─────────────┘
```

---

## Folder Structure

```
C:\YUKTI\Yukti Agent\
├── PLAN.md                  ← this file
├── .env                     ← GROQ_API_KEY=gsk_...
├── requirements.txt         ← Python dependencies
│
├── knowledge/               ← Your domain documents
│   ├── income-tax/          ← IT Act sections, TDS rates, ITR instructions
│   ├── gst/                 ← GST Act, circulars, rate schedules
│   ├── accounting/          ← AS, Ind AS, Schedule III
│   ├── company-law/         ← Companies Act, ROC filings
│   └── general/             ← FAQs, SOPs, common queries
│
├── src/
│   ├── ingest.py            ← Reads docs → chunks → embeds → stores in ChromaDB
│   ├── server.py            ← FastAPI backend (POST /api/chat, /api/health)
│   ├── retriever.py         ← Searches ChromaDB for relevant chunks
│   ├── prompt.py            ← System prompt + context builder for the LLM
│   └── config.py            ← Settings (model, chunk size, top-k, etc.)
│
├── scripts/
│   ├── setup.sh             ← Install dependencies + pull models
│   └── run.sh               ← Start the agent server
│
├── chroma_db/               ← ChromaDB persistent storage (auto-created)
└── tests/
    └── test_queries.py      ← Test with sample CA questions
```

---

## Phase 1: MVP (This Week)

### Step 1 — Knowledge Base Preparation
**What:** Collect documents the agent will know about.
**Format:** PDF, TXT, or Markdown files in `knowledge/` subfolders.

Must-have documents:
- [ ] TDS rate chart (AY 2025-26, 2026-27)
- [ ] ITR form selection guide (ITR-1 to ITR-7, who files what)
- [ ] GST rate schedule (goods + services)
- [ ] GST return due dates (GSTR-1, 3B, 9, 9C)
- [ ] Basic accounting entries (journal, ledger rules)
- [ ] Depreciation rates (IT Act Schedule II, Companies Act)
- [ ] Section 44AD/44ADA presumptive taxation rules
- [ ] Penalty and interest provisions (234A/B/C)
- [ ] Common client FAQs your firm handles

### Step 2 — Ingestion Pipeline (`ingest.py`)
**What:** Reads documents, splits into chunks, embeds, stores in ChromaDB.

Flow:
```
PDF/TXT files
    → PyPDF2 / text loader
    → Split into 500-token chunks with 50-token overlap
    → Embed each chunk (sentence-transformers, local, free)
    → Store in ChromaDB with metadata (source file, section, topic)
```

Chunking strategy:
- Chunk size: 500 tokens (~375 words)
- Overlap: 50 tokens (preserves context across boundaries)
- Metadata: filename, page number, topic tag

### Step 3 — Retriever (`retriever.py`)
**What:** Takes user query, finds most relevant knowledge chunks.

Flow:
```
User query: "What is TDS rate on rent?"
    → Embed query (same embedding model)
    → Search ChromaDB (cosine similarity)
    → Return top 5 chunks with scores
    → Filter: only keep score > 0.3
```

### Step 4 — Prompt Engineering (`prompt.py`)
**What:** Builds the final prompt sent to Groq/Llama.

System prompt:
```
You are Aleza, the AI assistant inside Yukti 360 — a CA accounting software 
built for Indian Chartered Accountants. You are an expert in:
- Indian Income Tax Act, 1961
- Goods and Services Tax (GST)
- Indian Accounting Standards (Ind AS / AS)
- Companies Act, 2013
- Tax filing (ITR, TDS returns, GST returns)

Rules:
1. Answer ONLY from the provided context. If the context doesn't contain 
   the answer, say "I don't have information on this. Please check with 
   your senior or refer to the relevant Act/circular."
2. Always cite the source (section number, circular, standard).
3. Use Indian currency (₹), Indian date format (DD-MM-YYYY).
4. Be concise. CAs are busy — give the answer, then the explanation.
5. For rate queries, always mention the applicable Assessment Year.
6. Never give legal advice — frame as "as per the Act" or "generally."
```

Prompt template:
```
{system_prompt}

Context from knowledge base:
---
{chunk_1}
---
{chunk_2}
---
{chunk_3}
---

User question: {query}

Answer:
```

### Step 5 — API Server (`server.py`)
**What:** FastAPI server the Yukti 360 robot calls.

Endpoints:
```
POST /api/chat
  Body: { "query": "...", "company_id": "...", "history": [...] }
  Response: { "answer": "...", "sources": [...], "model": "llama-3.1-8b" }
  Streaming: SSE for real-time token display

GET /api/health
  Response: { "status": "ok", "model": "llama-3.1-8b", "docs_indexed": 142 }
```

### Step 6 — Connect to Yukti 360 Frontend
**What:** Wire the robot's chat to call the agent backend instead of the current mock.

File: `src/components/avatar/AssistantStage.tsx` → `useAssistantChat` hook
Change: Instead of local/mock responses, POST to `http://localhost:8000/api/chat`

---

## Phase 2: Improve Quality (Week 2-3)

- [ ] Add conversation memory (last 5 messages as context)
- [ ] Multi-turn follow-ups ("What about for companies?" after a TDS question)
- [ ] Hybrid search: keyword (BM25) + semantic (vector) for better retrieval
- [ ] Re-ranking: use a cross-encoder to re-rank retrieved chunks
- [ ] Add more knowledge: CBDT circulars, recent amendments, case law summaries
- [ ] Feedback loop: thumbs up/down on answers → track weak spots
- [ ] Auto-detect language (Hindi/English) and respond accordingly

---

## Phase 3: Deploy for Users (Week 4+)

### Option A — Free (Render)
```
Yukti Agent backend → Render free tier (spins down after 15min idle)
ChromaDB → embedded in the backend (persisted to disk)
Groq API → free tier (30 req/min)
Cost: ₹0/month
Limit: slow cold starts, 30 queries/min
```

### Option B — Cheap (Google Cloud, $300 credits)
```
Yukti Agent backend → Cloud Run (pay per request)
ChromaDB → Cloud Run persistent volume or Pinecone free tier
Groq API → free tier or Vertex AI Llama
Cost: ~₹500/month after credits expire
Limit: none practical
```

### Option C — Scale (AWS/GCP)
```
Yukti Agent backend → ECS/Cloud Run
Vector DB → Pinecone / Weaviate managed
LLM → Self-hosted Llama on GPU instance or Bedrock
Cost: ₹3000-8000/month
For: 100+ concurrent users
```

---

## Phase 4: Fine-Tuning (Month 2+)

Once you have enough Q&A data from real users:

1. **Collect**: Save every (question, answer, rating) from production
2. **Filter**: Keep only thumbs-up answers (500+ examples needed)
3. **Format**: Convert to instruction-tuning format (instruction/input/output)
4. **Fine-tune**: Use together.ai ($5) or Google Cloud to fine-tune Llama 3.1 8B
5. **Result**: Model that speaks "CA language" natively, needs less RAG context

---

## Tech Stack Summary

| Layer | Tool | Cost | Alternative |
|---|---|---|---|
| LLM | Groq (Llama 3.1 8B) | Free | Together AI ($0.18/M tokens) |
| Embeddings | sentence-transformers (local) | Free | Groq embeddings |
| Vector DB | ChromaDB | Free | Pinecone (free tier) |
| Backend | FastAPI (Python) | Free | Node.js/Express |
| Hosting | Render free tier | Free | Google Cloud Run |
| Frontend | Yukti 360 robot chat | Exists | — |

**Total cost to launch: ₹0**

---

## Prerequisites Before Building

1. [ ] Sign up at https://console.groq.com → get API key
2. [ ] Collect 10-20 knowledge documents (PDFs/text) for `knowledge/`
3. [ ] Python 3.10+ installed on dev machine
4. [ ] Decide: start with which topic? (ITR / GST / General Accounting)

---

## Success Metrics

- Agent answers 80%+ of common CA queries correctly
- Response time < 3 seconds
- Zero hallucination on tax rates and due dates (RAG enforced)
- Users prefer asking the robot over Googling
