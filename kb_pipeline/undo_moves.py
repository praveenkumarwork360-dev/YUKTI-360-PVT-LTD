"""Undo move_files.py: move every file in the move log back to where it came from.

Refuses to overwrite: if an original location is occupied, that file is skipped and
reported. Does not delete corpus_active\\manifest.csv or the ChromaDB store.

Usage:  .venv\\Scripts\\python.exe undo_moves.py [--dry-run]
"""
import argparse
import csv
import os

LOG = r"E:\YUKTI\_archive_excluded\move_log.csv"

ap = argparse.ArgumentParser()
ap.add_argument("--dry-run", action="store_true")
args = ap.parse_args()

rows = list(csv.DictReader(open(LOG, encoding="utf-8")))
moved, skipped = 0, []
for r in reversed(rows):
    if not os.path.isfile(r["dest"]) or os.path.exists(r["src"]):
        skipped.append(r["dest"])
        continue
    if not args.dry_run:
        os.makedirs(os.path.dirname(r["src"]), exist_ok=True)
        os.rename(r["dest"], r["src"])
    moved += 1
print(f"{'would move' if args.dry_run else 'moved'} back: {moved};  skipped: {len(skipped)}")
for s in skipped[:20]:
    print("   skipped:", s)
