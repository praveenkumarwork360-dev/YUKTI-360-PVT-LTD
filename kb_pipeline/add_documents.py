"""Add new or changed documents to Aleza's knowledge base - no retraining, one command.

How Aleza "learns": put the file where it belongs and run update_kb.bat (this script).
  - PDFs or Markdown notes (.md) go in  <YUKTI folder>\\corpus_active\\<Subject>\\
    (Accounting, Auditing, GST, Income_Tax, Foundation_Law, Corporate_Law, or a new folder)
  - The Yukti 360 user guide is edited in  <YUKTI folder>\\aleza\\knowledge\\yukti360-user-guide.md
    and copied in automatically (subject Yukti360_Guide, searched only for "how do I" questions)

What it does:
  1. finds files that are new, or changed since manifest.csv was written;
  2. adds or updates their manifest rows: subject = folder; level, paper and edition taken
     from that subject's other files (or --level / --paper / --edition / --doc-type);
  3. indexes only those files (ingest_chroma.py --only ...);
  4. stops the search server on 127.0.0.1:8765, so the next question loads the new index
     (Yukti 360 restarts it by itself; run_aleza.bat starts its own each time).

Usage (from <YUKTI folder>\\kb_pipeline; E:\\YUKTI on the office PC):
  .venv\\Scripts\\python.exe add_documents.py                  # pick up new/changed files
  .venv\\Scripts\\python.exe add_documents.py --dry-run        # only show what would change
  .venv\\Scripts\\python.exe add_documents.py --add D:\\notes\\x.md --subject GST [--edition TAG]
                                                             # copy files in from elsewhere first
"""
import argparse
import collections
import csv
import hashlib
import os
import shutil
import subprocess
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)  # the YUKTI folder (E:\YUKTI on the office PC; anywhere on a laptop)
CORPUS = os.path.join(ROOT, "corpus_active")
MANIFEST = os.path.join(CORPUS, "manifest.csv")
GUIDE_SUBJECT = "Yukti360_Guide"
GUIDE_SRC = os.path.join(ROOT, "aleza", "knowledge", "yukti360-user-guide.md")
EXTS = (".pdf", ".md")
SEARCH_URL = "http://127.0.0.1:8765/health"


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def copy_if_changed(src: str, subject: str) -> str:
    dst_dir = os.path.join(CORPUS, subject)
    os.makedirs(dst_dir, exist_ok=True)
    dst = os.path.join(dst_dir, os.path.basename(src))
    if not os.path.isfile(dst) or sha256(dst) != sha256(src):
        shutil.copy2(src, dst)
        print(f"copied {src} -> {dst}")
    return dst


def stop_search_server() -> None:
    try:
        urllib.request.urlopen(SEARCH_URL, timeout=3).read()
    except Exception:
        return  # not running: nothing to reload
    subprocess.run(["powershell", "-NoProfile", "-Command",
                    "Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue | "
                    "ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }"], check=False)
    print("stopped the search server on 127.0.0.1:8765; the next question loads the new index")


def main() -> None:
    ap = argparse.ArgumentParser(description="Add new or changed documents to Aleza's knowledge base")
    ap.add_argument("--add", nargs="+", metavar="PATH", help="copy these files into corpus_active\\<--subject> first")
    ap.add_argument("--subject", help="subject folder for --add (e.g. GST)")
    ap.add_argument("--level", help="level for new files (default: as the subject's other files)")
    ap.add_argument("--paper", help="paper for new files (default: as the subject's other files)")
    ap.add_argument("--edition", help="edition tag for new files (default: as the subject's other files; 'notes' for .md)")
    ap.add_argument("--doc-type", help="doc type for new files (default: study_material for PDFs, notes for .md)")
    ap.add_argument("--dry-run", action="store_true", help="show what would change, write nothing")
    ap.add_argument("--no-index", action="store_true", help="update the manifest only")
    args = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if not os.path.isfile(MANIFEST):  # check before copying anything in
        sys.exit(f"not found: {MANIFEST}. On a second PC, copy corpus_active from the office PC first "
                 "(aleza_laptop_pdfs.zip; aleza\\setup_laptop.ps1 unpacks it).")

    if args.add:
        if not args.subject:
            sys.exit("--add needs --subject (the folder under corpus_active)")
        for p in args.add:
            if not os.path.isfile(p) or not p.lower().endswith(EXTS):
                sys.exit(f"not a PDF or .md file: {p}")
            if args.dry_run:
                print(f"would copy {p} -> {os.path.join(CORPUS, args.subject)} and index it")
            else:
                copy_if_changed(p, args.subject)
    if os.path.isfile(GUIDE_SRC):
        if not args.dry_run:
            copy_if_changed(GUIDE_SRC, GUIDE_SUBJECT)
        elif not os.path.isfile(os.path.join(CORPUS, GUIDE_SUBJECT, os.path.basename(GUIDE_SRC))):
            print(f"would copy the user guide {GUIDE_SRC} -> {os.path.join(CORPUS, GUIDE_SUBJECT)} and index it")

    with open(MANIFEST, encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        fields, rows = reader.fieldnames, list(reader)
    by_rel = {r["rel_path"]: r for r in rows}

    changed, added = [], []
    for subject in sorted(os.listdir(CORPUS)):
        folder = os.path.join(CORPUS, subject)
        if not os.path.isdir(folder):
            continue
        same = [r for r in rows if r["subject"] == subject]
        common = lambda k: collections.Counter(r[k] for r in same).most_common(1)[0][0] if same else ""
        for name in sorted(os.listdir(folder)):
            path = os.path.join(folder, name)
            if not (os.path.isfile(path) and name.lower().endswith(EXTS)):
                continue
            rel, sha = f"{subject}/{name}", sha256(path)
            size = f"{os.path.getsize(path) / 1e6:.2f}"
            if rel in by_rel:
                if by_rel[rel]["sha256"] != sha:
                    by_rel[rel].update(sha256=sha, size_mb=size, pages="")
                    changed.append(name)
                continue
            md, guide = name.lower().endswith(".md"), subject == GUIDE_SUBJECT
            # --level/--paper/--edition/--doc-type apply to the --subject being added (or to all
            # new files when no subject is given), never to the user guide synced alongside
            own = (not args.subject or subject == args.subject) and not guide
            lv, pp, ed, dt = ((args.level, args.paper, args.edition, args.doc_type) if own else (None, None, None, None))
            row = dict.fromkeys(fields, "")
            row.update(
                file_name=name, rel_path=rel, subject=subject, sha256=sha, size_mb=size, original_path=path,
                level=lv or ("Software" if guide else common("level") or "Notes"),
                paper=pp or ("Yukti 360 user guide" if guide else common("paper") or subject),
                doc_type=dt or ("software_guide" if guide else "notes" if md else "study_material"),
                edition_tag=ed or ("current" if guide else "notes" if md else common("edition_tag") or "unknown"),
                set=common("set") if not guide else "yukti360",
            )
            rows.append(row)
            added.append(name)
    missing = [r["rel_path"] for r in rows if not os.path.isfile(os.path.join(CORPUS, *r["rel_path"].split("/")))]

    for n in added:
        print(f"new      {n}")
    for n in changed:
        print(f"changed  {n}")
    if missing:
        print(f"note: {len(missing)} manifest file(s) are no longer on disk (not removed): {missing[:5]}")
    if not added and not changed:
        print("nothing new or changed; the knowledge base is up to date")
        return
    if args.dry_run:
        print("(dry run: nothing written)")
        return

    shutil.copy2(MANIFEST, MANIFEST + ".bak")
    with open(MANIFEST, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)
    print(f"manifest updated: {len(added)} new, {len(changed)} changed (backup: manifest.csv.bak)")
    if args.no_index:
        return
    res = subprocess.run([sys.executable, os.path.join(HERE, "ingest_chroma.py"), "--only", *(added + changed)], cwd=HERE)
    if res.returncode != 0:
        sys.exit(f"indexing failed (exit {res.returncode})")
    stop_search_server()


if __name__ == "__main__":
    main()
