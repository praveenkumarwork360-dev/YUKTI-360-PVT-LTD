"""Permanently delete the confirmed duplicate PDFs (no Recycle Bin).

Reads duplicate_delete_plan.csv (delete_path, keep_path, sha256, size_bytes). A file is
deleted only if ALL hold, checked right before deleting:
  * it lies inside E:\\YUKTI\\_archive_excluded\\duplicates
  * its kept original exists and is a different file
  * both still hash to the planned SHA-256
Originals are only read. Each deletion is logged to
E:\\YUKTI\\_archive_excluded\\duplicates_deleted_log.csv; emptied folders are removed.

Usage:  .venv\\Scripts\\python.exe delete_duplicates.py duplicate_delete_plan.csv
"""
import csv
import datetime
import hashlib
import os
import sys

DUP_DIR = r"E:\YUKTI\_archive_excluded\duplicates"
LOG = r"E:\YUKTI\_archive_excluded\duplicates_deleted_log.csv"


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def main(plan_csv: str) -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    rows = list(csv.DictReader(open(plan_csv, encoding="utf-8")))
    dup_root = os.path.normcase(os.path.abspath(DUP_DIR)) + os.sep
    deleted, freed, skipped = 0, 0, []
    new_log = not os.path.exists(LOG)
    with open(LOG, "a", newline="", encoding="utf-8") as lf:
        log = csv.writer(lf)
        if new_log:
            log.writerow(["timestamp", "deleted_path", "kept_original", "sha256", "size_bytes"])
        for r in rows:
            d, k, h = r["delete_path"], r["keep_path"], r["sha256"]
            if not os.path.normcase(os.path.abspath(d)).startswith(dup_root):
                skipped.append((d, "not inside the duplicates folder"))
            elif not os.path.isfile(d):
                skipped.append((d, "already gone"))
            elif not os.path.isfile(k) or os.path.samefile(d, k):
                skipped.append((d, f"kept original missing or same file: {k}"))
            elif sha256(d) != h or sha256(k) != h:
                skipped.append((d, "hash no longer matches the plan"))
            else:
                size = os.path.getsize(d)
                os.remove(d)
                log.writerow([datetime.datetime.now().isoformat(timespec="seconds"), d, k, h, size])
                lf.flush()
                deleted += 1
                freed += size
    for dirpath, _dirs, _files in os.walk(DUP_DIR, topdown=False):  # remove emptied folders
        if not os.listdir(dirpath):
            os.rmdir(dirpath)
    print(f"planned: {len(rows)}   deleted: {deleted}   skipped: {len(skipped)}")
    print(f"disk space freed: {freed / 1048576:.1f} MB ({freed:,} bytes)")
    for path, why in skipped:
        print(f"   skipped {path}: {why}")
    print(f"log: {LOG}")
    print(f"duplicates folder {'still exists' if os.path.isdir(DUP_DIR) else 'removed (empty)'}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
