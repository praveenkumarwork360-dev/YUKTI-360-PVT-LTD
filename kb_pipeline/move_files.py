"""Execute the confirmed file-move plan (move_plan.csv).

Pre-flight - nothing moves unless ALL checks pass:
  * every source file exists and its SHA-256 still matches the plan
  * no destination file exists yet
Then for each file: create the folder, os.rename (same drive; on Windows it fails
rather than overwrite), append a row to the move log (flushed per row), re-hash the
moved file. Finally writes corpus_active\\manifest.csv and removes source folders that
are left empty (never the source root itself, never a folder that still has files).

Usage (from E:\\YUKTI\\kb_pipeline):
  .venv\\Scripts\\python.exe move_files.py --dry-run     # checks only
  .venv\\Scripts\\python.exe move_files.py               # move
Undo: undo_moves.py (reads the move log and moves every file back).
"""
import argparse
import collections
import csv
import datetime
import hashlib
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PLAN = os.path.join(HERE, "move_plan.csv")
SRC_ROOT = r"E:\YUKTI\Foundation Books"
ACTIVE = r"E:\YUKTI\corpus_active"
ARCHIVE = r"E:\YUKTI\_archive_excluded"
LOG = os.path.join(ARCHIVE, "move_log.csv")
MANIFEST = os.path.join(ACTIVE, "manifest.csv")
MANIFEST_FIELDS = ["file_name", "rel_path", "subject", "level", "paper", "doc_type",
                   "edition_tag", "set", "pages", "size_mb", "sha256", "original_path"]


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def folder_of(row: dict) -> str:
    if row["bucket"] == "ACTIVE":
        return os.path.join(ACTIVE, row["subject"])
    return os.path.join(ARCHIVE, row["bucket"])


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="run the checks, move nothing")
    args = ap.parse_args()

    rows = list(csv.DictReader(open(PLAN, encoding="utf-8-sig")))
    print(f"plan: {len(rows)} files from {PLAN}")

    # ---- pre-flight --------------------------------------------------------
    problems = []
    for r in rows:
        if not os.path.isfile(r["src"]):
            problems.append(f"missing source: {r['src']}")
        elif sha256(r["src"]) != r["sha256"]:
            problems.append(f"changed since inventory: {r['src']}")
        if os.path.exists(r["dest"]):
            problems.append(f"destination already exists: {r['dest']}")
    if os.path.exists(LOG):
        problems.append(f"move log already exists (earlier run?): {LOG}")
    dest_count = collections.Counter(folder_of(r) for r in rows)
    for folder in sorted(dest_count, key=lambda k: (not k.startswith(ACTIVE), k)):
        print(f"  {dest_count[folder]:4}  -> {folder}")
    if problems:
        print(f"\nPRE-FLIGHT FAILED ({len(problems)} problems); nothing was moved:")
        for p in problems[:25]:
            print("   ", p)
        sys.exit(1)
    print("pre-flight OK: all sources present, hashes match, no destination exists")
    if args.dry_run:
        print("dry run: nothing moved")
        return

    # ---- move --------------------------------------------------------------
    os.makedirs(ARCHIVE, exist_ok=True)
    with open(LOG, "w", newline="", encoding="utf-8") as lf:
        log = csv.writer(lf)
        log.writerow(["timestamp", "src", "dest", "sha256", "bucket"])
        for i, r in enumerate(rows, 1):
            os.makedirs(os.path.dirname(r["dest"]), exist_ok=True)
            os.rename(r["src"], r["dest"])
            log.writerow([datetime.datetime.now().isoformat(timespec="seconds"),
                          r["src"], r["dest"], r["sha256"], r["bucket"]])
            lf.flush()
            if sha256(r["dest"]) != r["sha256"]:
                sys.exit(f"HASH MISMATCH after move, stopping: {r['dest']}")
            if i % 100 == 0:
                print(f"  moved {i}/{len(rows)}")
    print(f"moved {len(rows)} files; log: {LOG}")

    # ---- manifest of the active corpus --------------------------------------
    active = sorted((r for r in rows if r["bucket"] == "ACTIVE"),
                    key=lambda r: (r["subject"], r["level"], r["dest"]))
    with open(MANIFEST, "w", newline="", encoding="utf-8") as mf:
        w = csv.DictWriter(mf, fieldnames=MANIFEST_FIELDS)
        w.writeheader()
        for r in active:
            w.writerow({
                "file_name": os.path.basename(r["dest"]),
                "rel_path": os.path.relpath(r["dest"], ACTIVE).replace("\\", "/"),
                "subject": r["subject"], "level": r["level"], "paper": r["paper"],
                "doc_type": r["doc_type"], "edition_tag": r["edition_tag"], "set": r["set"],
                "pages": r["pages"], "size_mb": r["size_mb"], "sha256": r["sha256"],
                "original_path": r["src"],
            })
    print(f"manifest: {len(active)} rows -> {MANIFEST}")

    # ---- remove folders left empty under the source root ----------------------
    for dirpath, _dirs, _files in os.walk(SRC_ROOT, topdown=False):
        if os.path.normcase(dirpath) != os.path.normcase(SRC_ROOT) and not os.listdir(dirpath):
            os.rmdir(dirpath)
            print(f"removed empty folder: {dirpath}")
    left = [os.path.join(d, f) for d, _, fs in os.walk(SRC_ROOT) for f in fs]
    print(f"files left in {SRC_ROOT}: {len(left)}")


if __name__ == "__main__":
    main()
