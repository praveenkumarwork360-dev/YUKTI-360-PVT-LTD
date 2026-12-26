"""Index verified Q&A pairs into ChromaDB for Aleza's Q&A bank.

Reads qa_training.jsonl from the YUKTI root, embeds each question into a
dedicated 'qa_bank' collection in chroma_db, and stores the verified answer
and metadata so the bridge can retrieve them at query time.

Re-running is safe: existing entries are updated by id, new ones are added,
and deleted entries are removed.  The main corpus collection is never touched.

Usage (from kb_pipeline):
  .venv\\Scripts\\python.exe index_qa.py              # index all Q&A pairs
  .venv\\Scripts\\python.exe index_qa.py --dry-run     # show what would change
  .venv\\Scripts\\python.exe index_qa.py --validate    # check file without indexing
"""
import collections
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

os.environ.setdefault("HF_HOME", os.path.join(ROOT, ".cache", "huggingface"))
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

QA_FILE = os.path.join(ROOT, "qa_training.jsonl")
DB_DIR = os.environ.get("CA_CHROMA_DIR", os.path.join(ROOT, "chroma_db"))
COLLECTION = "qa_bank"
MODEL_NAME = "BAAI/bge-small-en-v1.5"
QUERY_PROMPT = "Represent this sentence for searching relevant passages: "
VALID_CATEGORIES = {"gst", "income_tax", "companies_act", "auditing", "accounting",
                    "yukti", "general", "financial_mgmt", "cost_accounting",
                    "troubleshooting", "anti_hallucination"}


def load_qa(path):
    pairs = []
    errors = 0
    seen_ids = {}
    with open(path, "r", encoding="utf-8") as f:
        for lineno, line in enumerate(f, 1):
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError as e:
                print(f"  ERROR line {lineno}: bad JSON ({e})")
                errors += 1
                continue
            pid = obj.get("id", "").strip()
            if not pid:
                print(f"  ERROR line {lineno}: missing 'id'")
                errors += 1
                continue
            if not obj.get("question", "").strip():
                print(f"  ERROR line {lineno} [{pid}]: missing 'question'")
                errors += 1
                continue
            if not obj.get("answer", "").strip():
                print(f"  ERROR line {lineno} [{pid}]: missing 'answer'")
                errors += 1
                continue
            if pid in seen_ids:
                print(f"  ERROR line {lineno}: duplicate id '{pid}' (first seen line {seen_ids[pid]})")
                errors += 1
                continue
            cat = obj.get("category", "general").strip().lower()
            if cat not in VALID_CATEGORIES:
                print(f"  WARN  line {lineno} [{pid}]: unknown category '{cat}' (accepted: {', '.join(sorted(VALID_CATEGORIES))})")
            if len(obj["answer"]) < 20:
                print(f"  WARN  line {lineno} [{pid}]: answer is very short ({len(obj['answer'])} chars)")
            seen_ids[pid] = lineno
            pairs.append(obj)
    return pairs, errors


def print_summary(pairs):
    cats = collections.Counter(p.get("category", "general") for p in pairs)
    print(f"\n  {'Category':<22s} Count")
    print(f"  {'-' * 22} {'-' * 5}")
    for cat, count in sorted(cats.items(), key=lambda x: -x[1]):
        print(f"  {cat:<22s} {count:>5}")
    print(f"  {'-' * 22} {'-' * 5}")
    print(f"  {'TOTAL':<22s} {len(pairs):>5}")


def main():
    dry_run = "--dry-run" in sys.argv
    validate = "--validate" in sys.argv

    if not os.path.isfile(QA_FILE):
        print(f"Q&A file not found: {QA_FILE}")
        print("Create it with one JSON object per line: {\"id\": \"...\", \"category\": \"...\", \"question\": \"...\", \"answer\": \"...\", \"sources\": [\"...\"]}")
        sys.exit(1)

    pairs, errors = load_qa(QA_FILE)
    print(f"Loaded {len(pairs)} valid Q&A pair(s) from {QA_FILE}")
    if errors:
        print(f"  ⚠ {errors} line(s) skipped due to errors")
    print_summary(pairs)

    if not pairs:
        print("\nNothing to index.")
        return

    if validate:
        print(f"\n{'All good!' if errors == 0 else f'{errors} error(s) need fixing.'} (--validate, no indexing.)")
        return

    if dry_run:
        print("\nEntries that would be indexed:")
        for p in pairs:
            print(f"  [{p['id']}] {p.get('category','?'):22s} {p['question'][:72]}")
        print(f"\n{len(pairs)} pair(s) would be indexed (--dry-run, no changes made).")
        return

    import chromadb
    from chromadb.config import Settings
    from sentence_transformers import SentenceTransformer

    print(f"\nLoading embedding model ({MODEL_NAME})...")
    model = SentenceTransformer(MODEL_NAME, device="cpu")

    client = chromadb.PersistentClient(path=DB_DIR, settings=Settings(anonymized_telemetry=False))
    col = client.get_or_create_collection(
        COLLECTION,
        metadata={"embedding_model": MODEL_NAME, "query_prompt": QUERY_PROMPT, "purpose": "qa_bank"},
    )

    existing_ids = set(col.get()["ids"])
    new_ids = {p["id"] for p in pairs}

    removed = existing_ids - new_ids
    if removed:
        col.delete(ids=list(removed))
        print(f"Removed {len(removed)} stale entry/entries: {', '.join(sorted(removed))}")

    added = new_ids - existing_ids
    updated = new_ids & existing_ids

    ids, documents, metadatas = [], [], []
    for p in pairs:
        ids.append(p["id"])
        documents.append(p["question"])
        metadatas.append({
            "category": p.get("category", "general"),
            "answer": p["answer"],
            "sources": json.dumps(p.get("sources", []), ensure_ascii=False),
            "question": p["question"],
        })

    print(f"Embedding {len(ids)} question(s)...")
    vecs = model.encode(
        [QUERY_PROMPT + q for q in documents],
        normalize_embeddings=True,
        convert_to_numpy=True,
        show_progress_bar=True,
    )
    embeddings = [v.tolist() for v in vecs]

    col.upsert(ids=ids, documents=documents, metadatas=metadatas, embeddings=embeddings)
    print(f"\nIndexed into collection '{COLLECTION}' in {DB_DIR}:")
    print(f"  New:     {len(added)}")
    print(f"  Updated: {len(updated)}")
    print(f"  Removed: {len(removed)}")
    print(f"  Total:   {col.count()}")

    import urllib.request
    try:
        urllib.request.urlopen("http://127.0.0.1:8765/health", timeout=2)
        print("\nNote: restart the search server to load the updated qa_bank collection.")
    except Exception:
        pass

    print("\nDone.")


if __name__ == "__main__":
    main()
