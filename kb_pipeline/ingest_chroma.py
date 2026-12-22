"""Chunk + embed the active CA corpus into a persistent ChromaDB store.

Input : <YUKTI folder>\\corpus_active\\manifest.csv (and the PDFs it lists)
Output: <YUKTI folder>\\chroma_db, collection "ca_kb_may2027"
(the YUKTI folder is the repo this file is in: E:\\YUKTI on the office PC, anywhere on a laptop)

Markdown notes (.md, e.g. the Yukti 360 user guide) are read directly: one 'page' per
'## ' section, title = the first '# ' heading. New files are added by add_documents.py.

Per PDF
  1. pdftotext (xpdf 4.06, ships with Git for Windows; reads the AES-encrypted ICAI
     PDFs) -> one text block per page (split on form feed), so page numbers are exact.
  2. Clean: drop the "(c) The Institute of Chartered Accountants of India" footer, bare
     page labels ("4.12", "iv"), running headers/footers (lines repeated at the top or
     bottom of >=30% of pages), private-use glyphs; normalise bullets and spaces.
  3. Chunk: sentence-aware, ~350 model tokens with ~60 tokens overlap. A chunk may run
     across a page break: page_number = first page, page_end = last page.
  4. Embed with BAAI/bge-small-en-v1.5 (384-d, normalised, cosine) and upsert.

Every chunk's metadata: subject, level, paper, doc_type, edition_tag, set, file_name,
rel_path, doc_title, page_number, page_end, chunk_index, n_tokens, sha256, file_chunks.
Each chunk's text starts with a context line, e.g. "[Foundation P1 Accounting | BANK
RECONCILIATION STATEMENT]", so the chapter is known to the embedding and to a reader.
Queries must use the same model, with the query prompt stored in the collection metadata.

Usage (from <YUKTI folder>\\kb_pipeline):
  .venv\\Scripts\\python.exe ingest_chroma.py --only FILE [FILE ...] --show 3   # test, no writes
  .venv\\Scripts\\python.exe ingest_chroma.py              # index new/changed files; prune files
                                                           # no longer listed in manifest.csv
  .venv\\Scripts\\python.exe ingest_chroma.py --rebuild    # drop the collection, index everything
"""
import argparse
import collections
import csv
import datetime
import os
import re
import shutil
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the YUKTI folder


def find_pdftotext() -> str:
    """pdftotext.exe: the PDFTOTEXT environment variable, else on PATH, else the copy that comes
    with Git for Windows (per-user or Program Files install; ucrt64 or mingw64). '' if none."""
    if os.environ.get("PDFTOTEXT"):
        return os.environ["PDFTOTEXT"]
    if shutil.which("pdftotext"):
        return shutil.which("pdftotext")
    roots = []
    git = shutil.which("git")
    if git:  # ...\Git\cmd\git.exe or ...\Git\mingw64\bin\git.exe -> ...\Git
        d = os.path.dirname(git)
        for _ in range(3):
            d = os.path.dirname(d)
            roots.append(d)
    roots += [os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "Git"),
              os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), "Git")]
    for root in roots:
        for flavour in ("ucrt64", "mingw64", "clang64"):
            exe = os.path.join(root, flavour, "bin", "pdftotext.exe")
            if os.path.isfile(exe):
                return exe
    return ""


PDFTOTEXT = find_pdftotext()
CORPUS = os.path.join(ROOT, "corpus_active")
MANIFEST = os.path.join(CORPUS, "manifest.csv")
DB_DIR = os.path.join(ROOT, "chroma_db")
COLLECTION = "ca_kb_may2027"
MODEL = "BAAI/bge-small-en-v1.5"
QUERY_PROMPT = "Represent this sentence for searching relevant passages: "
CHUNK_TOKENS = 350      # target chunk size (model tokens); hard cap stays under 512
OVERLAP_TOKENS = 60     # tokens carried over from the end of the previous chunk
MIN_TAIL_TOKENS = 60    # a smaller last chunk is merged into the previous one
MIN_CHUNK_TOKENS = 15   # drop crumbs (unless it is the file's only chunk)
EMBED_BATCH = 32
UPSERT_BATCH = 2000

COPYRIGHT = re.compile(r"©\s*The\s+Institute\s+of\s+Chartered\s+Accountants\s+of\s+India", re.I)
PAGE_LABEL = re.compile(r"^(?:\d{1,2}\.\d{1,3}|[ivxlc]{1,7}|\d{1,4})$", re.I)
EDGE_LABEL = re.compile(r"^\d{1,2}\.\d{1,3}\s+|\s+\d{1,2}\.\d{1,3}$")  # "4.12 ACCOUNTING"
PRIVATE_USE = re.compile(r"[\ue000-\uf8ff]")
BULLET = re.compile(r"^[\u2022\u25cf\u25aa\u25a0\u2666\u27a2\u25ba\u2023\u2043]\s*")
INLINE_BULLET = re.compile(r"\s*[\u2666\u2022\u25cf]\s+")  # "able to: ♦ Learn ♦ Understand"
RUPEE = re.compile(r"`\s*(?=\d)")  # ICAI's Rupee font extracts as a backtick: "` 10,000"
SENT_SPLIT = re.compile(r"(?<=[.!?;:])\s+(?=[\"“'(\[]?[A-Z0-9])")
# words that may legitimately start many pages; never treat them as running headers
KEEP_WORDS = {"solution", "solutions", "illustration", "answer", "answers", "question",
              "questions", "example", "note", "notes", "particulars"}


# ---------------------------------------------------------------- extraction
def extract_pages(path: str) -> list[str]:
    if not (PDFTOTEXT and os.path.isfile(PDFTOTEXT)):  # only PDFs need it; .md notes never do
        sys.exit(f"pdftotext not found{f' at {PDFTOTEXT}' if PDFTOTEXT else ''}: it reads the PDFs. "
                 "It comes with Git for Windows; or set the PDFTOTEXT environment variable to pdftotext.exe")
    res = subprocess.run([PDFTOTEXT, "-enc", "UTF-8", "-q", path, "-"],
                         capture_output=True, timeout=900)
    if res.returncode != 0:
        raise RuntimeError(f"pdftotext exit {res.returncode}: {res.stderr[:200]!r}")
    text = res.stdout.decode("utf-8", errors="replace")
    n = text.count("\f")  # pdftotext ends every page with a form feed
    return text.split("\f")[:n] if n else [text]


def _edge_key(line: str) -> str:
    return EDGE_LABEL.sub("", line).strip().lower()


def _rejoin(lines: list[str]) -> list[str]:
    """Re-join wrapped lines: a line starting lower-case continues the previous one
    unless that one ended a sentence (also stitches flow-chart word fragments)."""
    out = []
    for ln in lines:
        if out and ln[:1].islower() and not out[-1].endswith((".", ":", ";", "?", "!")):
            out[-1] += " " + ln
        else:
            out.append(ln)
    return out


def clean_pages(pages: list[str]) -> tuple[list[list[str]], dict[str, tuple[int, str]]]:
    """Return (kept lines of each page, running headers: key -> (pages seen, original text))."""
    page_lines = [[COPYRIGHT.sub("", PRIVATE_USE.sub("", ln)).strip()
                   for ln in RUPEE.sub("₹", p).splitlines()]  # page-wide: "`" may end a line
                  for p in pages]  # footer + glyphs removed first, so they never count as headers
    edge, original = collections.Counter(), {}
    for lines in page_lines:
        nb = [ln for ln in lines if ln and not PAGE_LABEL.match(ln)]
        for ln in set(nb[:3] + nb[-3:]):
            edge[_edge_key(ln)] += 1
            original.setdefault(_edge_key(ln), EDGE_LABEL.sub("", ln).strip())
    n = len(pages)
    running = {k for k, c in edge.items()
               if k and n >= 4 and c >= max(3, 0.3 * n) and len(k) <= 90 and k not in KEEP_WORDS}
    out = []
    for lines in page_lines:
        nb_idx = [i for i, ln in enumerate(lines) if ln]
        edges = set(nb_idx[:3] + nb_idx[-3:])
        kept = []
        for i, ln in enumerate(lines):
            if not ln:
                continue
            ln = COPYRIGHT.sub("", PRIVATE_USE.sub("", ln)).strip()
            if not ln:
                continue
            if i in edges and (PAGE_LABEL.match(ln) or _edge_key(ln) in running):
                continue
            ln = RUPEE.sub("₹", ln)
            parts = INLINE_BULLET.split(ln)
            for item in [parts[0]] + ["- " + p for p in parts[1:]]:
                item = re.sub(r"[ \t\u00a0]+", " ", BULLET.sub("- ", item)).strip()
                if item:
                    kept.append(item)
        out.append(_rejoin(kept))
    return out, {k: (edge[k], original[k]) for k in running}


def doc_title(running: dict[str, tuple[int, str]], paper: str) -> str:
    """The chapter/unit title = most frequent running header that is not the paper name."""
    letters = lambda s: re.sub(r"[^a-z]", "", s.lower())
    paper_key = letters(re.sub(r"^P\w*\s+", "", paper))  # "P2 Corporate and Other Laws" -> "corporateandotherlaws"
    cands = [(c, txt) for k, (c, txt) in running.items()
             if len(letters(k)) >= 4 and letters(k) != paper_key]
    return max(cands)[1] if cands else ""


# ---------------------------------------------------------------- chunking
def make_units(page_lines: list[list[str]], tok) -> list[tuple[str, int, int]]:
    """(text, page_number, n_tokens) units; lines longer than a chunk are split by
    sentence, then by token windows cut at character offsets (keeps original casing)."""
    flat = [(ln, p + 1) for p, lines in enumerate(page_lines) for ln in lines]
    if not flat:
        return []
    counts = [len(ids) for ids in tok([t for t, _ in flat], add_special_tokens=False)["input_ids"]]
    units = []
    for (text, page), n in zip(flat, counts):
        if n <= CHUNK_TOKENS:
            units.append((text, page, n))
            continue
        for sent in SENT_SPLIT.split(text):
            enc = tok(sent, add_special_tokens=False, return_offsets_mapping=True)
            ids, offs = enc["input_ids"], enc["offset_mapping"]
            if len(ids) <= CHUNK_TOKENS:
                units.append((sent, page, len(ids)))
                continue
            for s in range(0, len(ids), CHUNK_TOKENS):
                e = min(s + CHUNK_TOKENS, len(ids))
                units.append((sent[offs[s][0]:offs[e - 1][1]], page, e - s))
    return units


def chunk_units(units: list[tuple[str, int, int]]) -> list[dict]:
    groups, cur, cur_tok, n_new = [], [], 0, 0
    for u in units:
        if cur and n_new and cur_tok + u[2] > CHUNK_TOKENS:
            groups.append(cur)
            overlap, t = [], 0
            for v in reversed(cur):  # carry the tail of this chunk into the next
                if t + v[2] > OVERLAP_TOKENS:
                    break
                overlap.insert(0, v)
                t += v[2]
            cur, cur_tok, n_new = overlap, t, 0
        cur.append(u)
        cur_tok += u[2]
        n_new += 1
    if cur and n_new:
        # merge a small tail into the previous chunk when it still fits
        new_tail = cur[len(cur) - n_new:]
        tail_tok = sum(u[2] for u in new_tail)
        if groups and tail_tok < MIN_TAIL_TOKENS and sum(u[2] for u in groups[-1]) + tail_tok <= 480:
            groups[-1] = groups[-1] + new_tail
        else:
            groups.append(cur)
    chunks = []
    for g in groups:
        n_tok = sum(u[2] for u in g)
        if n_tok < MIN_CHUNK_TOKENS and len(groups) > 1:
            continue
        chunks.append({"text": "\n".join(u[0] for u in g), "page_number": g[0][1],
                       "page_end": g[-1][1], "n_tokens": n_tok})
    return chunks


def md_pages(path: str) -> tuple[list[list[str]], str]:
    """A Markdown note (the Yukti 360 user guide, or notes you write) as 'pages': one per
    '## ' section, each a list of plain lines; title = its first '# ' heading."""
    text = open(path, encoding="utf-8").read().replace("\r\n", "\n")
    title = next((ln[2:].strip() for ln in text.splitlines() if ln.startswith("# ")), "")
    pages, cur = [], []
    for ln in text.splitlines():
        if ln.startswith("## ") and cur:
            pages.append(cur)
            cur = []
        s = re.sub(r"\*\*|__|`", "", ln).strip()       # bold, code marks
        s = re.sub(r"^#{1,6}\s*", "", s)                 # headings become plain lines
        s = re.sub(r"^[-*+]\s+", "- ", s)                # bullets
        if s and not re.fullmatch(r"[-=*_\s|]+", s):     # skip rules / table borders
            cur.append(s)
    if cur:
        pages.append(cur)
    return pages, title


def chunk_file(row: dict, tok) -> tuple[list[dict], int, str]:
    """Chunks of one PDF or Markdown note; each chunk's text starts with a short context
    line, e.g. "[Foundation P1 Accounting | BANK RECONCILIATION STATEMENT]"."""
    path = os.path.join(CORPUS, *row["rel_path"].split("/"))
    if path.lower().endswith(".md"):
        page_lines, title = md_pages(path)
    else:
        pages = extract_pages(path)
        page_lines, running = clean_pages(pages)
        title = doc_title(running, row["paper"])
    header = f"[{row['level']} {row['paper']}" + (f" | {title}]" if title else "]")
    header_tok = len(tok(header, add_special_tokens=False)["input_ids"])
    chunks = chunk_units(make_units(page_lines, tok))
    for c in chunks:
        c["text"] = header + "\n" + c["text"]
        c["n_tokens"] += header_tok
    return chunks, len(page_lines), title


# ---------------------------------------------------------------- main
def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="+", help="file_name(s) from the manifest")
    ap.add_argument("--show", type=int, default=0, help="test mode: print N chunks per file, write nothing")
    ap.add_argument("--rebuild", action="store_true", help="drop the collection first")
    args = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # Windows console is cp1252
    os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
    # the embedding model's files: the same local copy the search server reads (no download)
    os.environ.setdefault("HF_HOME", os.path.join(ROOT, ".cache", "huggingface"))
    os.environ.setdefault("HF_HUB_OFFLINE", "1")

    if not os.path.isfile(MANIFEST):
        sys.exit(f"not found: {MANIFEST}. On a second PC, copy corpus_active from the office PC "
                 "(aleza_laptop_pdfs.zip; aleza\\setup_laptop.ps1 unpacks it).")
    rows = list(csv.DictReader(open(MANIFEST, encoding="utf-8")))
    all_shas = {r["sha256"] for r in rows}
    if args.only:
        rows = [r for r in rows if r["file_name"] in set(args.only)]
        if not rows:
            sys.exit("no manifest rows match --only")

    from sentence_transformers import SentenceTransformer
    import torch
    torch.set_num_threads(os.cpu_count() or 4)
    print(f"loading {MODEL} ...", flush=True)
    model = SentenceTransformer(MODEL, device="cpu")
    model.max_seq_length = 512
    tok = model.tokenizer

    if args.show:  # ---------------- test mode: no database writes
        for r in rows:
            chunks, n_pages, title = chunk_file(r, tok)
            sizes = sorted(c["n_tokens"] for c in chunks)
            print(f"\n=== {r['file_name']}  doc_title={title!r}  pages={n_pages}  chunks={len(chunks)}  tokens "
                  f"min/median/max={sizes[0]}/{sizes[len(sizes) // 2]}/{sizes[-1]}")
            for i, c in enumerate(chunks[:args.show]):
                print(f"--- chunk {i}  p.{c['page_number']}-{c['page_end']}  {c['n_tokens']} tokens\n{c['text'][:900]}")
        return

    import chromadb
    from chromadb.config import Settings
    client = chromadb.PersistentClient(path=DB_DIR, settings=Settings(anonymized_telemetry=False))
    if args.rebuild and COLLECTION in [c.name for c in client.list_collections()]:
        client.delete_collection(COLLECTION)
        print(f"dropped collection {COLLECTION}")
    col = client.get_or_create_collection(
        COLLECTION, embedding_function=None, configuration={"hnsw": {"space": "cosine"}},
        metadata={"embedding_model": MODEL, "query_prompt": QUERY_PROMPT,
                  "chunk_tokens": CHUNK_TOKENS, "overlap_tokens": OVERLAP_TOKENS,
                  "manifest": MANIFEST, "corpus": "ICAI study material, editions for May 2027 onward",
                  "created_at": datetime.datetime.now().isoformat(timespec="seconds")})

    # what is already in the store: chunks per file hash, and the expected count
    have = col.get(include=["metadatas"])
    have_n = collections.Counter(m["sha256"] for m in have["metadatas"])
    want_n = {m["sha256"]: m["file_chunks"] for m in have["metadatas"]}
    for sha in [s for s in have_n if s not in all_shas]:
        col.delete(where={"sha256": sha})
        print(f"pruned chunks of a file no longer in the manifest (sha {sha[:12]})")

    t0, done, total_chunks = time.time(), 0, 0
    for i, r in enumerate(rows, 1):
        sha = r["sha256"]
        if have_n.get(sha) and have_n[sha] == want_n.get(sha):
            continue  # already fully indexed
        t1 = time.time()
        if have_n.get(sha):
            col.delete(where={"sha256": sha})  # partial earlier run: redo this file
        chunks, n_pages, title = chunk_file(r, tok)
        if not chunks:
            print(f"[{i:3}/{len(rows)}] {r['file_name']}: no text, skipped")
            continue
        vecs = model.encode([c["text"] for c in chunks], batch_size=EMBED_BATCH,
                            normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=False)
        metas = [{
            "subject": r["subject"], "level": r["level"], "paper": r["paper"],
            "doc_type": r["doc_type"], "edition_tag": r["edition_tag"], "set": r["set"],
            "file_name": r["file_name"], "rel_path": r["rel_path"], "sha256": sha, "doc_title": title,
            "page_number": c["page_number"], "page_end": c["page_end"],
            "chunk_index": k, "n_tokens": c["n_tokens"], "file_chunks": len(chunks),
        } for k, c in enumerate(chunks)]
        ids = [f"{sha[:16]}-{k:05d}" for k in range(len(chunks))]
        for s in range(0, len(chunks), UPSERT_BATCH):
            col.upsert(ids=ids[s:s + UPSERT_BATCH], embeddings=vecs[s:s + UPSERT_BATCH].tolist(),
                       documents=[c["text"] for c in chunks[s:s + UPSERT_BATCH]],
                       metadatas=metas[s:s + UPSERT_BATCH])
        done += 1
        total_chunks += len(chunks)
        print(f"[{i:3}/{len(rows)}] {r['subject']:14} {r['file_name'][:52]:52} pages={n_pages:4} "
              f"chunks={len(chunks):4}  {time.time() - t1:5.1f}s", flush=True)
    print(f"\nindexed {done} files / {total_chunks} chunks this run in {time.time() - t0:.0f}s")

    # ------------------------------------------------ summary from the store itself
    metas = col.get(include=["metadatas"])["metadatas"]
    by_subj = collections.defaultdict(lambda: {"chunks": 0, "files": set(), "levels": set()})
    for m in metas:
        s = by_subj[m["subject"]]
        s["chunks"] += 1
        s["files"].add(m["file_name"])
        s["levels"].add(m["level"])
    print(f"\nChromaDB {DB_DIR}  collection '{COLLECTION}'  model {MODEL}")
    print(f"{'subject':16} {'files':>5} {'chunks':>7}  levels")
    for subj in sorted(by_subj):
        s = by_subj[subj]
        print(f"{subj:16} {len(s['files']):5} {s['chunks']:7}  {', '.join(sorted(s['levels']))}")
    print(f"{'TOTAL':16} {sum(len(s['files']) for s in by_subj.values()):5} {col.count():7}")


if __name__ == "__main__":
    main()
