"""ca-corpus: FastMCP server over the CA May-2027 knowledge base (ChromaDB).

Fully local - no API keys, no network: Hugging Face is forced offline and the
embedding model is read from the local cache (E:\\YUKTI\\.cache\\huggingface).

Matches the ingestion in E:\\YUKTI\\kb_pipeline\\ingest_chroma.py:
  store       E:\\YUKTI\\chroma_db            (override with env CA_CHROMA_DIR)
  collection  ca_kb_may2027
  embeddings  BAAI/bge-small-en-v1.5, normalised, cosine; the query prompt is read
              from the collection metadata ("query_prompt") exactly as stored at ingestion

Tools
  search_ca_corpus(query, subject=None, edition_tag=None, section=None, limit=6)
  get_page_context(file_name, page_number)
Each result: text, subject, level, paper, file_name, page_number, page_end, edition_tag,
doc_title (chapter title), section, file_pages, exercises_from_page, answers_from_page,
has_mcq (study text that also holds a practice MCQ), and for search: score + via.
Search is hybrid: semantic (bge-small, ChromaDB) ranks most results, and KEYWORD_SLOTS of them
go to the best keyword (BM25, SQLite FTS5 in memory, built at start-up) matches the semantic
ranking missed - e.g. a heading like "ORDER OF SET-OFF OF LOSSES" that a long question buries.
section: "text" (study material), "exercise" (end-of-chapter TEST YOUR KNOWLEDGE questions:
True/False statements and MCQ options that may be deliberately wrong) or "answers" (the
ANSWERS/HINTS that follow). Found from the headings when the server starts; search ranks
exercise questions slightly lower (EXERCISE_PENALTY) so study text wins close calls.

Run with E:\\YUKTI\\kb_pipeline\\.venv\\Scripts\\python.exe:
  python ca_corpus_server.py                      # stdio (Aleza starts it this way)
  python ca_corpus_server.py --http --port 8765   # http://127.0.0.1:8765/mcp
"""
import os

# The YUKTI folder this file sits in (E:\YUKTI on the office PC; wherever the repo is cloned on
# another PC). The store and the model cache are found from here, not from a fixed drive letter.
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Before any Hugging Face import: never touch the network, use the local cache.
os.environ.setdefault("HF_HOME", os.path.join(ROOT, ".cache", "huggingface"))
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

import argparse
import asyncio
import difflib
import re
import sqlite3
import sys
import threading
from typing import Annotated, Any

from fastmcp import FastMCP
from fastmcp.exceptions import ToolError
from starlette.requests import Request
from starlette.responses import JSONResponse
from pydantic import Field

DB_DIR = os.environ.get("CA_CHROMA_DIR", os.path.join(ROOT, "chroma_db"))
COLLECTION = "ca_kb_may2027"
EXPECTED_MODEL = "BAAI/bge-small-en-v1.5"
SUBJECTS = ("Accounting", "Auditing", "GST", "Income_Tax", "Foundation_Law", "Corporate_Law")
# The Yukti 360 user guide (how to use the software): searched only when asked for by name,
# so study answers never mix in software steps and "how do I" questions search only the guide.
GUIDE_SUBJECT = "Yukti360_Guide"
RESULT_FIELDS = ("subject", "level", "paper", "file_name", "page_number", "page_end",
                 "edition_tag", "doc_title")
DEFAULT_LIMIT, MAX_LIMIT = 6, 15
EXERCISE_PENALTY = 0.03  # subtracted from an exercise-question passage's search score
# Section headings in ICAI chapters (uppercase, on a line of their own).
QUIZ_HEADING = re.compile(r"^[ \t]*TEST YOUR KNOWLEDGE[ \t]*$", re.M)
ANSWERS_HEADING = re.compile(r"^[ \t]*(ANSWERS?|HINTS)([ \t]*(/|AND|&|TO)[ \t]*[A-Z ]+)?[ \t]*$", re.M)
# Some chapters put MCQs inside the study text with no heading: a question-like stem line
# followed by four short options (a)-(d). Plain (a)-(d) clause lists in the Act do not match.
IN_TEXT_MCQ = re.compile(
    r"(?im)^[^\n]*(?:\?|which of the following|correct (?:order|option|answer|statement|sequence|priority)"
    r"|\bis\s*:|\bare\s*:|\bwould be\s*:|choose|select)[^\n]*\n(?:[^\n]{0,200}\n)?(?:[ \t]*Options?[ \t]*\n)?"
    r"[ \t]*\(a\)[^\n]{0,160}\n[ \t]*\(b\)[^\n]{0,160}\n[ \t]*\(c\)[^\n]{0,160}\n[ \t]*\(d\)")
MCQ_CONTINUED = re.compile(r"\A(?:\[[^\]\n]*\]\s*)?\([b-d]\)[^\n]{0,160}\n[ \t]*\([c-d]\)")  # options split off
SECTIONS = {"text": "text", "studytext": "text", "exercise": "exercise", "exercises": "exercise",
            "quiz": "exercise", "practice": "exercise", "mcq": "exercise", "mcqs": "exercise",
            "answers": "answers", "answer": "answers", "answerkey": "answers", "hints": "answers"}
# The publisher's notice on page 1 of each module ("This Study Material has been prepared by
# the faculty of the Board of Studies ..."): it matches any question that mentions "study
# material" yet answers none, so search never returns it (15 of the 11,685 chunks).
FRONT_MATTER = re.compile(r"has been prepared by the faculty of the Board of Studies|has not been "
                          r"specifically discussed by the Council|No part of this publication may be "
                          r"reproduced", re.I)
KEYWORD_SLOTS = 2  # of 6 results, taken by the best BM25 matches not already ranked
KEYWORD_FLOOR = 0.08  # a keyword match must score within this of the weakest semantic pick
_STOP = frozenset(
    "a an and are as at be by can could do does for from give how i i'm if in is it its me my of on or our "
    "please show so tell than that the their them then there these they this to under up us was we what "
    "when where which who why will with would you your about into also only any each just more most must "
    "need want know explain simple words study material".split())

# Local models often write "income tax", "Company Law", "" or "null" - accept those.
_ALIASES = {
    "accounts": "Accounting", "advancedaccounting": "Accounting",
    "audit": "Auditing", "auditingandethics": "Auditing",
    "goodsandservicestax": "GST", "indirecttax": "GST",
    "directtax": "Income_Tax", "incometaxlaw": "Income_Tax",
    "businesslaw": "Foundation_Law", "businesslaws": "Foundation_Law",
    "corporatelaws": "Corporate_Law", "companylaw": "Corporate_Law",
    "corporateandotherlaws": "Corporate_Law",
}
_EMPTY = {"", "none", "null", "all", "any"}


def _key(value: str) -> str:
    return re.sub(r"[^a-z]", "", value.lower())


def _norm_subject(value: str | None) -> str | None:
    if value is None or _key(value) in _EMPTY:
        return None
    k = _key(value)
    for s in SUBJECTS + (GUIDE_SUBJECT,):
        if _key(s) == k:
            return s
    if k in ("guide", "userguide", "software", "yukti360", "yukti", "app"):
        return GUIDE_SUBJECT
    if k in _ALIASES:
        return _ALIASES[k]
    raise ToolError(f"unknown subject {value!r}; use one of {', '.join(SUBJECTS)}, or omit it")


class _Store:
    """The ChromaDB collection plus the query embedder, loaded once."""

    def __init__(self) -> None:
        import chromadb
        from chromadb.config import Settings
        from sentence_transformers import SentenceTransformer

        client = chromadb.PersistentClient(path=DB_DIR, settings=Settings(anonymized_telemetry=False))
        try:
            self.col = client.get_collection(COLLECTION, embedding_function=None)
        except Exception as e:
            raise RuntimeError(f"collection {COLLECTION!r} not found in {DB_DIR} - run "
                               f"kb_pipeline\\ingest_chroma.py first ({e})") from e
        meta = self.col.metadata or {}
        if meta.get("embedding_model") != EXPECTED_MODEL:
            raise RuntimeError(f"collection was embedded with {meta.get('embedding_model')!r}, "
                               f"this server expects {EXPECTED_MODEL!r}")
        self.query_prompt = meta.get("query_prompt", "")
        self.model = SentenceTransformer(EXPECTED_MODEL, device="cpu")
        everything = self.col.get(include=["metadatas", "documents"])
        metas = everything["metadatas"]
        self.n_chunks = len(metas)
        self.edition_tags = sorted({m["edition_tag"] for m in metas})
        self.last_page: dict[str, int] = {}
        by_file: dict[str, list[tuple[int, str]]] = {}
        for m, d in zip(metas, everything["documents"]):
            self.last_page[m["file_name"]] = max(self.last_page.get(m["file_name"], 0), m["page_end"])
            by_file.setdefault(m["file_name"], []).append((m["chunk_index"], d))
        # file -> (first exercise chunk, first answers chunk); None when the heading is absent
        self.sections: dict[str, tuple[int | None, int | None]] = {}
        for f, chunks in by_file.items():
            chunks.sort()
            quiz = self._first_heading(chunks, QUIZ_HEADING)
            answers = self._first_heading(chunks, ANSWERS_HEADING, after=quiz) if quiz is not None else None
            self.sections[f] = (quiz, answers)
        # Where each chapter's quiz and answer key start, for "where do I find X" answers.
        page_of = {(m["file_name"], m["chunk_index"]): m["page_number"] for m in metas}
        self.nav = {f: (page_of.get((f, q)) if q is not None else None,
                        page_of.get((f, a)) if a is not None else None) for f, (q, a) in self.sections.items()}
        # Keyword index (BM25) over the same chunks; rowid = position in self.ids.
        self.ids: list[str] = everything["ids"]
        self.fts = sqlite3.connect(":memory:", check_same_thread=False)
        self.fts_lock = threading.Lock()
        self.fts.execute("CREATE VIRTUAL TABLE fts USING fts5(body, subject UNINDEXED, edition_tag UNINDEXED, "
                         "section UNINDEXED, tokenize='porter unicode61')")
        self.fts.executemany("INSERT INTO fts(rowid, body, subject, edition_tag, section) VALUES (?,?,?,?,?)",
                             [(i, d, m["subject"], m["edition_tag"], self.section_of(m))
                              for i, (m, d) in enumerate(zip(metas, everything["documents"]))])

    @staticmethod
    def _first_heading(chunks: list[tuple[int, str]], rx: re.Pattern, after: int | None = None) -> int | None:
        """Chunk index where a section starts: the chunk holding the heading, or the next chunk
        when the heading sits in the second half of it (that chunk is mostly the earlier section)."""
        for ci, d in chunks:
            if after is not None and ci < after:
                continue
            m = rx.search(d)
            if m:
                return ci if m.start() < len(d) / 2 else ci + 1
        return None

    def section_of(self, meta: dict) -> str:
        quiz, answers = self.sections.get(meta["file_name"], (None, None))
        ci = meta["chunk_index"]
        if quiz is None or ci < quiz:
            return "text"
        return "answers" if answers is not None and ci >= answers else "exercise"

    def keyword_ids(self, query: str, k: int, subject: str | None, tag: str | None,
                    section: str | None) -> list[str]:
        """Chunk ids ranked by BM25 on the query's content words (study text and answers only,
        unless a section is asked for)."""
        words = [w for w in re.findall(r"[a-z][a-z0-9]+|\d{2,4}", query.lower())
                 if w not in _STOP and set(w) != {"0"}]
        if not words:
            return []
        sql, args = "SELECT rowid FROM fts WHERE fts MATCH ?", [" OR ".join(f'"{w}"' for w in dict.fromkeys(words))]
        for col, val in (("subject", subject), ("edition_tag", tag), ("section", section)):
            if val:
                sql += f" AND {col} = ?"
                args.append(val)
        if not section:
            sql += " AND section != 'exercise'"
        if not subject:
            sql += " AND subject != ?"
            args.append(GUIDE_SUBJECT)
        sql += " ORDER BY bm25(fts) LIMIT ?"
        args.append(k)
        with self.fts_lock:
            return [self.ids[r[0]] for r in self.fts.execute(sql, args)]

    def embed(self, text: str) -> list[float]:
        vec = self.model.encode([self.query_prompt + text], normalize_embeddings=True,
                                convert_to_numpy=True, show_progress_bar=False)
        return vec[0].tolist()


_store: _Store | None = None
_store_lock = threading.Lock()


def get_store() -> _Store:
    global _store
    with _store_lock:
        if _store is None:
            try:
                _store = _Store()
            except RuntimeError as e:
                raise ToolError(str(e)) from e
    return _store


def _result(doc: str, meta: dict, score: float | None = None) -> dict[str, Any]:
    r: dict[str, Any] = {"text": doc}
    r.update({k: meta.get(k) for k in RESULT_FIELDS})
    s = get_store()
    r["section"] = s.section_of(meta)
    if r["section"] == "text" and (IN_TEXT_MCQ.search(doc) or MCQ_CONTINUED.search(doc)):
        r["has_mcq"] = True
    quiz_page, answers_page = s.nav.get(meta["file_name"], (None, None))
    r.update(file_pages=s.last_page.get(meta["file_name"]), exercises_from_page=quiz_page,
             answers_from_page=answers_page)
    if score is not None:
        r["score"] = round(float(score), 4)
    return r


mcp = FastMCP(
    "ca-corpus",
    instructions=(
        "Search ICAI Chartered Accountancy study material in the editions applicable to the "
        "May 2027 examinations onward: Accounting (Foundation P1, Intermediate P1), "
        "Foundation_Law (Foundation P2 Business Laws), Corporate_Law (Intermediate P2), "
        "Income_Tax (Intermediate P3A, Income-tax Act 2025 as amended by Finance Act 2026, "
        "and that Act), GST (Intermediate P3B), Auditing (Intermediate P5). Every passage "
        "carries file_name and page_number for citation, and a section: 'text', 'exercise' "
        "(quiz questions that may be deliberately false - never state them as facts) or "
        "'answers'."),
)


@mcp.tool(annotations={"readOnlyHint": True})
def search_ca_corpus(
    query: Annotated[str, Field(description="What to look for, in plain words, e.g. "
                                            "'time limit to carry forward business loss'.")],
    subject: Annotated[str | None, Field(description="Optional filter: one of Accounting, Auditing, "
                                                     "GST, Income_Tax, Foundation_Law, Corporate_Law. "
                                                     "Omit to search all subjects.")] = None,
    edition_tag: Annotated[str | None, Field(description="Optional edition filter, e.g. "
                                                         "'Jul2026_May2027-Jan2028'. Omit unless the "
                                                         "user asks about a specific edition.")] = None,
    section: Annotated[str | None, Field(description="Optional: 'exercise' for practice / quiz questions "
                                                     "(MCQs, True/False), 'answers' for their answer key, "
                                                     "'text' for study text only. Omit for normal "
                                                     "questions.")] = None,
    limit: Annotated[int | None, Field(description=f"Passages to return, 1-{MAX_LIMIT} "
                                                   f"(default {DEFAULT_LIMIT}).")] = DEFAULT_LIMIT,
) -> dict[str, Any]:
    """Search ICAI CA study material applicable to the May 2027 examinations onward (meaning
    plus keywords). Returns the best-matching passages, each with subject, level, paper,
    file_name, page_number, page_end and edition_tag to cite, the chapter title and page count,
    and section: text / exercise / answers (exercise = quiz questions that may be deliberately
    false)."""
    q = (query or "").strip()
    if not q:
        raise ToolError("query is empty")
    s = get_store()
    subj = _norm_subject(subject)
    tag = None
    if edition_tag is not None and _key(edition_tag) not in _EMPTY:
        tag = next((t for t in s.edition_tags if t.lower() == edition_tag.strip().lower()), None)
        if tag is None:
            raise ToolError(f"unknown edition_tag {edition_tag!r}; valid: {', '.join(s.edition_tags)}")
    sec = None
    if section is not None and _key(section) not in _EMPTY:
        sec = SECTIONS.get(_key(section))
        if sec is None:
            raise ToolError(f"unknown section {section!r}; use text, exercise or answers, or omit it")
    n = max(1, min(MAX_LIMIT, limit or DEFAULT_LIMIT))
    filters = ([{"subject": subj}] if subj else [{"subject": {"$ne": GUIDE_SUBJECT}}]) + \
              ([{"edition_tag": tag}] if tag else [])
    where = None if not filters else filters[0] if len(filters) == 1 else {"$and": filters}
    q_emb = s.embed(q)
    # Fetch extra candidates so study text can outrank near-tied exercise questions; a section
    # filter is applied after the query, so it needs a deeper pool.
    res = s.col.query(query_embeddings=[q_emb], n_results=150 if sec else min(3 * n, 45), where=where,
                      include=["documents", "metadatas", "distances"])
    cands = [(cid, _result(d, m, 1.0 - dist)) for cid, d, m, dist in
             zip(res["ids"][0], res["documents"][0], res["metadatas"][0], res["distances"][0])
             if not FRONT_MATTER.search(d)]
    if sec:
        cands = [c for c in cands if c[1]["section"] == sec]
    penalty = 0.0 if sec == "exercise" else EXERCISE_PENALTY
    cands.sort(key=lambda c: c[1]["score"] - (penalty if c[1]["section"] == "exercise" else 0), reverse=True)
    slots = 0 if n == 1 else 1 if n <= 3 else KEYWORD_SLOTS
    picked = cands[:n - slots]
    taken = {cid for cid, _ in picked}
    extra = [cid for cid in s.keyword_ids(q, 45, subj, tag, sec) if cid not in taken][:slots]
    if extra:
        got = s.col.get(ids=extra, include=["documents", "metadatas", "embeddings"])
        rows = {cid: (d, m, e) for cid, d, m, e in zip(got["ids"], got["documents"], got["metadatas"],
                                                       got["embeddings"])}
        floor = min((r["score"] for _, r in picked), default=0.0) - KEYWORD_FLOOR
        for cid in extra:
            d, m, e = rows[cid]
            if FRONT_MATTER.search(d):
                continue
            score = float(sum(a * b for a, b in zip(q_emb, e)))  # cosine: both vectors are normalised
            if score >= floor:  # a keyword-only hit far off in meaning is noise
                picked.append((cid, _result(d, m, score) | {"via": "keyword"}))
                taken.add(cid)
    picked += [c for c in cands if c[0] not in taken][:n - len(picked)]
    hits = [r if "via" in r else r | {"via": "semantic"} for _, r in picked]
    return {"query": q, "subject": subj, "edition_tag": tag, "section": sec, "count": len(hits),
            "results": hits}


@mcp.tool(annotations={"readOnlyHint": True})
def get_page_context(
    file_name: Annotated[str, Field(description="Exact file_name from a search result, "
                                                "e.g. '93398bos-aps5909-ch3u3.pdf'.")],
    page_number: Annotated[int, Field(description="1-based page number in that PDF.")],
) -> dict[str, Any]:
    """Return all indexed text on one page of one study-material PDF (the passages covering
    that page, in reading order). Use it to read around a search hit or to check a figure
    before citing it."""
    s = get_store()
    name = os.path.basename((file_name or "").strip().strip("'\""))
    if name not in s.last_page:
        by_lower = {k.lower(): k for k in s.last_page}
        found = by_lower.get(name.lower()) or by_lower.get(name.lower() + ".pdf")
        if not found:
            close = difflib.get_close_matches(name, list(s.last_page), n=3, cutoff=0.6)
            raise ToolError(f"file_name {name!r} is not in the corpus"
                            + (f"; did you mean: {', '.join(close)}" if close else ""))
        name = found
    last = s.last_page[name]
    if not 1 <= page_number <= last:
        raise ToolError(f"{name} has indexed pages 1-{last}; got page {page_number}")
    res = s.col.get(where={"$and": [{"file_name": name}, {"page_number": {"$lte": page_number}},
                                    {"page_end": {"$gte": page_number}}]},
                    include=["documents", "metadatas"])
    hits = sorted(zip(res["documents"], res["metadatas"]), key=lambda dm: dm[1]["chunk_index"])
    return {"file_name": name, "page_number": page_number, "last_page": last,
            "count": len(hits), "results": [_result(d, m) for d, m in hits]}


# ── Plain JSON routes for local apps (HTTP mode only; bound to 127.0.0.1 by default) ──
# Yukti 360's dev server (scripts/alezaLocalBridge.mjs) calls these so the in-app Aleza
# can search the same study material as the command-line Aleza, without an MCP client.

def _passages_text(data: dict, cite: bool = True) -> str:
    """Passages as the in-app model sees them: chapter and quiz labels, plus file and pages
    when cite is true. Without them the model has nothing to cite, so answers stay clean."""
    import aleza as A  # same directory; shares the quiz/answer-key labelling with the CLI
    hits = data.get("results") or []
    if not hits:
        return "No passages found in the ICAI study material. Try other words, or say it isn't covered."
    blocks, seen = [], set()
    for i, h in enumerate(hits, 1):
        pages = (f"p. {h['page_number']}" if h["page_end"] == h["page_number"]
                 else f"p. {h['page_number']}-{h['page_end']}")
        chapter = ("" if h["file_name"] in seen else A._chapter_line(h) if cite
                   else f"\nchapter: {(h.get('doc_title') or '').title()}")
        seen.add(h["file_name"])
        body = (A._mark_quiz(h["text"]) if h.get("section") == "exercise" else
                A._mark_answers(h["text"]) if h.get("section") == "answers" else h["text"])
        where = f"{h['file_name']} | {pages} | " if cite else ""
        blocks.append(f"[{i}] {where}{h['subject']} {h['level']} {h.get('paper') or ''} | "
                      f"{A.SECTION_LABEL.get(A._section(h), 'study text')}{chapter}\n{body}")
    rule = ("cite each fact as (file name, p. N)." if cite else
            "do not mention file names, page numbers or passage numbers.")
    return ("\n\n".join(blocks) + f"\n\nAnswer only from these passages; {rule} "
            "Lines marked 'quiz item - may be false' are practice statements, not facts.")


QA_COLLECTION = "qa_bank"
_qa_col = None
_qa_lock = threading.Lock()


def _get_qa_col():
    """Lazy-load the qa_bank collection (separate from the main corpus)."""
    global _qa_col
    with _qa_lock:
        if _qa_col is None:
            import chromadb
            from chromadb.config import Settings
            try:
                client = chromadb.PersistentClient(path=DB_DIR, settings=Settings(anonymized_telemetry=False))
                _qa_col = client.get_collection(QA_COLLECTION, embedding_function=None)
            except Exception:
                pass  # collection doesn't exist yet — return None
    return _qa_col


@mcp.custom_route("/search_qa", methods=["POST"])
async def search_qa_route(request: Request) -> JSONResponse:
    """Search the Q&A bank for a verified answer matching the user's question."""
    try:
        body = await request.json()
    except Exception:
        return JSONResponse({"error": "body must be JSON"}, status_code=400)
    query = str((body or {}).get("query") or "").strip()
    if not query:
        return JSONResponse({"error": "query is required"}, status_code=400)
    limit = min(int(body.get("limit", 3)), 10)
    threshold = float(body.get("threshold", 0.72))
    col = _get_qa_col()
    if col is None or col.count() == 0:
        return JSONResponse({"count": 0, "results": []})
    s = get_store()
    q_emb = s.embed(query)
    res = col.query(query_embeddings=[q_emb], n_results=limit, include=["documents", "metadatas", "distances"])
    hits = []
    for doc, meta, dist in zip(res["documents"][0], res["metadatas"][0], res["distances"][0]):
        score = round(1.0 - float(dist), 4)
        if score >= threshold:
            hits.append({
                "question": meta.get("question", doc),
                "answer": meta.get("answer", ""),
                "category": meta.get("category", ""),
                "sources": meta.get("sources", "[]"),
                "score": score,
            })
    return JSONResponse({"query": query, "count": len(hits), "results": hits})


@mcp.custom_route("/health", methods=["GET"])
async def health_route(_request: Request) -> JSONResponse:
    return JSONResponse({"ok": True, "ready": _store is not None})


@mcp.custom_route("/search", methods=["POST"])
async def search_route(request: Request) -> JSONResponse:
    try:
        body = await request.json()
    except Exception:
        return JSONResponse({"error": "body must be JSON"}, status_code=400)
    query = str((body or {}).get("query") or "").strip()
    if not query:
        return JSONResponse({"error": "query is required"}, status_code=400)
    kwargs = {k: body[k] for k in ("subject", "section", "edition_tag", "limit") if body.get(k) not in (None, "")}
    fn = getattr(search_ca_corpus, "fn", search_ca_corpus)
    try:
        data = await asyncio.to_thread(fn, query=query, **kwargs)
    except ToolError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return JSONResponse({**data, "text": _passages_text(data, cite=body.get("cite", True) is not False)})


def _warm() -> None:
    try:
        get_store()
    except Exception as e:  # reported again, as a tool error, on the first call
        print(f"ca-corpus: warm-up failed: {e}", file=sys.stderr)


def main() -> None:
    ap = argparse.ArgumentParser(description="ca-corpus MCP server (local ChromaDB)")
    ap.add_argument("--http", action="store_true", help="serve streamable HTTP instead of stdio")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8765)
    args = ap.parse_args()
    threading.Thread(target=_warm, daemon=True).start()  # load model + DB while the client connects
    if args.http:
        mcp.run(transport="http", host=args.host, port=args.port, show_banner=False)
    else:
        mcp.run(show_banner=False)  # stdio: nothing else may write to stdout


if __name__ == "__main__":
    main()
