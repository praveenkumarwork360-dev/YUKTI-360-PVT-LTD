"""ca-corpus: FastMCP server over the CA May-2027 knowledge base (ChromaDB).

Fully local - no API keys, no network: Hugging Face is forced offline and the
embedding model is read from the local cache (E:\\YUKTI\\.cache\\huggingface).

Matches the ingestion in E:\\YUKTI\\kb_pipeline\\ingest_chroma.py:
  store       E:\\YUKTI\\chroma_db            (override with env CA_CHROMA_DIR)
  collection  ca_kb_may2027
  embeddings  BAAI/bge-small-en-v1.5, normalised, cosine; the query prompt is read
              from the collection metadata ("query_prompt") exactly as stored at ingestion

Tools
  search_ca_corpus(query, subject=None, edition_tag=None, limit=6)
  get_page_context(file_name, page_number)
Each result: text, subject, level, paper, file_name, page_number, page_end,
edition_tag, doc_title, section (+ score for search).
section: "text" (study material), "exercise" (end-of-chapter TEST YOUR KNOWLEDGE questions:
True/False statements and MCQ options that may be deliberately wrong) or "answers" (the
ANSWERS/HINTS that follow). Found from the headings when the server starts; search ranks
exercise questions slightly lower (EXERCISE_PENALTY) so study text wins close calls.

Run with E:\\YUKTI\\kb_pipeline\\.venv\\Scripts\\python.exe:
  python ca_corpus_server.py                      # stdio (Aleza starts it this way)
  python ca_corpus_server.py --http --port 8765   # http://127.0.0.1:8765/mcp
"""
import os

# Before any Hugging Face import: never touch the network, use the E: cache.
os.environ.setdefault("HF_HOME", r"E:\YUKTI\.cache\huggingface")
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

import argparse
import difflib
import re
import sys
import threading
from typing import Annotated, Any

from fastmcp import FastMCP
from fastmcp.exceptions import ToolError
from pydantic import Field

DB_DIR = os.environ.get("CA_CHROMA_DIR", r"E:\YUKTI\chroma_db")
COLLECTION = "ca_kb_may2027"
EXPECTED_MODEL = "BAAI/bge-small-en-v1.5"
SUBJECTS = ("Accounting", "Auditing", "GST", "Income_Tax", "Foundation_Law", "Corporate_Law")
RESULT_FIELDS = ("subject", "level", "paper", "file_name", "page_number", "page_end",
                 "edition_tag", "doc_title")
DEFAULT_LIMIT, MAX_LIMIT = 6, 15
EXERCISE_PENALTY = 0.03  # subtracted from an exercise-question passage's search score
# Section headings in ICAI chapters (uppercase, on a line of their own).
QUIZ_HEADING = re.compile(r"^[ \t]*TEST YOUR KNOWLEDGE[ \t]*$", re.M)
ANSWERS_HEADING = re.compile(r"^[ \t]*(ANSWERS?|HINTS)([ \t]*(/|AND|&|TO)[ \t]*[A-Z ]+)?[ \t]*$", re.M)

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
    for s in SUBJECTS:
        if _key(s) == k:
            return s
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
    r["section"] = get_store().section_of(meta)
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
    limit: Annotated[int | None, Field(description=f"Passages to return, 1-{MAX_LIMIT} "
                                                   f"(default {DEFAULT_LIMIT}).")] = DEFAULT_LIMIT,
) -> dict[str, Any]:
    """Semantic search over ICAI CA study material applicable to the May 2027 examinations
    onward. Returns the best-matching passages, each with subject, level, paper, file_name,
    page_number, page_end and edition_tag to cite, and section: text / exercise / answers
    (exercise = quiz questions that may be deliberately false)."""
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
    n = max(1, min(MAX_LIMIT, limit or DEFAULT_LIMIT))
    filters = ([{"subject": subj}] if subj else []) + ([{"edition_tag": tag}] if tag else [])
    where = None if not filters else filters[0] if len(filters) == 1 else {"$and": filters}
    # Fetch extra candidates so study text can outrank near-tied exercise questions.
    res = s.col.query(query_embeddings=[s.embed(q)], n_results=min(3 * n, 45), where=where,
                      include=["documents", "metadatas", "distances"])
    cands = [_result(d, m, 1.0 - dist)
             for d, m, dist in zip(res["documents"][0], res["metadatas"][0], res["distances"][0])]
    hits = sorted(cands, key=lambda h: h["score"] - (EXERCISE_PENALTY if h["section"] == "exercise" else 0),
                  reverse=True)[:n]
    return {"query": q, "subject": subj, "edition_tag": tag, "count": len(hits), "results": hits}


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
