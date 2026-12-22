"""Check that two PCs have the same Yukti 360 setup: the same code, study material, model and tools.

The office PC and the laptop share code through git. The study material, the model and the Python
packages do not travel by git, so this records what one PC has and compares another PC with it.

  kb_pipeline\\.venv\\Scripts\\python.exe aleza\\pc_snapshot.py --save office-pc
      writes aleza\\pc_snapshots\\office-pc.json (commit it)
  kb_pipeline\\.venv\\Scripts\\python.exe aleza\\pc_snapshot.py --compare office-pc [--save laptop]
      compares this PC with the saved one and prints a table. Exit code 1 if anything differs in a
      way that matters; differences that are normal between two PCs are marked "expected".

Compared: the git commit and the files git carries; each top-level item of the YUKTI folder; the
study material (passages per document); corpus_active (every file against manifest.csv); the
search's language files; the Python packages; Ollama's models aleza and qwen3.5:4b; the tools
(git, Node, npm, pdftotext); and the app's .env. No secrets are read or stored: of the app's .env
only the setting names are kept, with whether each one is set and whether Aleza's lines point at
another PC. Yukti Agent\\.env is never opened.
"""
import argparse
import collections
import csv
import datetime
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the YUKTI folder
SNAP_DIR = os.path.join(ROOT, "aleza", "pc_snapshots")
SNAP_GIT = "aleza/pc_snapshots/"
VENV_PY = os.path.join(ROOT, "kb_pipeline", ".venv", "Scripts", "python.exe")
OLLAMA = "http://127.0.0.1:11434"
# Top-level items git does not carry, and why they may differ between two PCs.
LOCAL_ONLY = {
    ".cache": "download caches; the search's language files in it are compared below",
    ".ollama": "the office PC keeps Ollama's models here; other PCs use Ollama's own folder",
    "_archive_excluded": "books set aside, not used by Aleza; a copy is on the pendrive (CA books)",
    "aleza_laptop_data.zip": "package for moving the study material between PCs",
    "aleza_laptop_pdfs.zip": "package for moving the PDFs between PCs",
    "chroma_db": "the study material: compared below by its contents",
    "corpus_active": "the PDFs: compared below, file by file",
    "Foundation Books": "empty since 18-12-2026 (its books were sorted into corpus_active and "
                        "_archive_excluded); git keeps no empty folders",
    ".claude": "Claude Code's own settings on each PC",
    ".cursor": "editor settings", ".vscode": "editor settings", ".idea": "editor settings",
}


def sha_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def sha_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def run(cmd: list) -> tuple:
    try:
        r = subprocess.run(cmd, capture_output=True, cwd=ROOT, timeout=600)
        return r.returncode, r.stdout.decode("utf-8", "replace")
    except (OSError, subprocess.SubprocessError):
        return -1, ""


def ollama_api(path: str, body: dict | None = None):
    try:
        req = urllib.request.Request(OLLAMA + path, headers={"Content-Type": "application/json"},
                                     data=None if body is None else json.dumps(body).encode())
        with urllib.request.urlopen(req, timeout=15) as r:
            return json.load(r)
    except Exception:
        return None


# ---------------------------------------------------------------- what this PC has
def git_part() -> dict:
    head = run(["git", "rev-parse", "HEAD"])[1].strip()
    tracked = [p for p in run(["git", "ls-files", "-z"])[1].split("\0") if p and not p.startswith(SNAP_GIT)]
    changed = [line[3:].strip().strip('"') for line in run(["git", "status", "--porcelain", "--untracked-files=all"])[1].splitlines()
               if line.strip() and SNAP_GIT not in line]
    generated = [c for c in changed if "node_modules/.vite/" in c or c.endswith(".tsbuildinfo")]
    return {"head": head, "branch": run(["git", "branch", "--show-current"])[1].strip(),
            "tracked_files": len(tracked), "uncommitted": len(changed) - len(generated),
            "uncommitted_generated": len(generated),
            "tracked_by_top": dict(collections.Counter(p.split("/")[0] for p in tracked))}


def top_level(tracked_by_top: dict) -> dict:
    out = {}
    for name in sorted(os.listdir(ROOT), key=str.lower):
        if name == ".git":
            continue
        path, n, size = os.path.join(ROOT, name), 0, 0
        if os.path.isdir(path):
            for dirpath, _, files in os.walk(path):
                for f in files:
                    try:
                        size += os.path.getsize(os.path.join(dirpath, f))
                        n += 1
                    except OSError:
                        pass
        else:
            n, size = 1, os.path.getsize(path)
        out[name] = {"in_git": tracked_by_top.get(name, 0), "files": n, "mb": round(size / 1e6)}
    return out


def study_material() -> dict:
    db = os.path.join(ROOT, "chroma_db")
    if not os.path.isfile(os.path.join(db, "chroma.sqlite3")):
        return {"present": False}
    try:
        import chromadb
        from chromadb.config import Settings
    except ImportError:
        return {"present": True, "checked": False}
    col = chromadb.PersistentClient(path=db, settings=Settings(anonymized_telemetry=False)).get_collection("ca_kb_may2027")
    per_doc = collections.Counter(m.get("sha256", "?") for m in col.get(include=["metadatas"])["metadatas"])
    return {"present": True, "checked": True, "passages": sum(per_doc.values()), "documents": len(per_doc),
            "fingerprint": sha_text("\n".join(f"{k}:{v}" for k, v in sorted(per_doc.items())))}


def corpus() -> dict:
    base = os.path.join(ROOT, "corpus_active")
    manifest = os.path.join(base, "manifest.csv")
    if not os.path.isfile(manifest):
        return {"present": False}
    with open(manifest, encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    state = collections.Counter()
    for r in rows:
        p = os.path.join(base, *r["rel_path"].split("/"))
        state["missing" if not os.path.isfile(p) else "ok" if sha_file(p) == r["sha256"].lower() else "changed"] += 1
    files = [f for _, _, fs in os.walk(base) for f in fs]
    return {"present": True, "documents": len(rows), "files_ok": state["ok"], "files_changed": state["changed"],
            "files_missing": state["missing"], "pdfs_on_disk": sum(f.lower().endswith(".pdf") for f in files),
            "fingerprint": sha_text("\n".join(sorted(f"{r['rel_path']}|{r['sha256'].lower()}" for r in rows)))}


def language_files() -> dict:
    base = os.path.join(ROOT, ".cache", "huggingface", "hub")
    if not os.path.isdir(base):
        return {"present": False}
    items = []
    for dirpath, dirs, files in os.walk(base):
        dirs[:] = [d for d in dirs if d not in (".locks", ".no_exist")]  # bookkeeping, not model files
        for f in files:
            p = os.path.join(dirpath, f)
            items.append(os.path.relpath(p, base).replace(os.sep, "/") + "|" + sha_file(p))
    return {"present": True, "files": len(items), "fingerprint": sha_text("\n".join(sorted(items)))}


def python_packages() -> dict:
    if not os.path.isfile(VENV_PY):
        return {"present": False}
    version = run([VENV_PY, "-c", "import platform; print(platform.python_version())"])[1].strip()
    pkgs = sorted(x.strip() for x in run([VENV_PY, "-m", "pip", "freeze"])[1].splitlines() if x.strip() and not x.startswith("#"))
    lock_path = os.path.join(ROOT, "aleza", "requirements-lock.txt")
    with open(lock_path, encoding="utf-8") as f:
        locked = sorted(x.strip() for x in f if x.strip() and not x.startswith("#"))
    return {"present": True, "python": version, "packages": len(pkgs), "fingerprint": sha_text("\n".join(pkgs)),
            "same_as_requirements_lock": pkgs == locked}


def ollama_part() -> dict:
    version = ollama_api("/api/version")
    if not version:
        return {"running": False}
    tags = ollama_api("/api/tags") or {}
    out = {"running": True, "version": version.get("version"),
           "models": {m["name"]: m.get("digest", "")[:12] for m in tags.get("models", [])}}
    show = ollama_api("/api/show", {"model": "aleza"})
    if show:  # the weights it is built on + its settings: the same on two PCs built from the same files
        weights = sorted(set(re.findall(r"sha256[-:]([0-9a-f]{64})", show.get("modelfile", ""))))
        out["aleza_fingerprint"] = sha_text("|".join([",".join(weights), show.get("parameters", ""),
                                                      show.get("template", ""), show.get("system", "")]))
    return out


def tools_part() -> dict:
    def version(cmd: str):
        exe = shutil.which(cmd)
        if not exe:
            return None
        text = run([exe, "--version" if cmd == "git" else "-v"])[1].strip()
        return text.splitlines()[0] if text else None
    sys.path.insert(0, os.path.join(ROOT, "kb_pipeline"))
    try:
        from ingest_chroma import find_pdftotext
        pdftotext = bool(find_pdftotext())
    except Exception:
        pdftotext = None
    return {"git": version("git"), "node": version("node"), "npm": version("npm"), "pdftotext": pdftotext}


def app_env() -> dict:
    path = os.path.join(ROOT, "CA_studio", "Yukti 360", ".env")
    if not os.path.isfile(path):
        return {"present": False}
    settings, other_pc = {}, False
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            m = re.match(r"\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$", line)
            if not m:
                continue
            name, value = m.group(1), m.group(2).strip("'\"")
            settings[name] = "set" if value else "empty"  # never the value itself
            if name in ("ALEZA_OLLAMA_HOST", "ALEZA_RAG_URL") and value and \
                    not re.search(r"127\.0\.0\.1|localhost|\[?::1\]?", value):
                other_pc = True
    return {"present": True, "settings": dict(sorted(settings.items())), "aleza_points_at_another_pc": other_pc}


def snapshot() -> dict:
    g = git_part()
    return {"pc": platform.node(), "taken": datetime.datetime.now().isoformat(timespec="seconds"), "folder": ROOT,
            "git": {k: v for k, v in g.items() if k != "tracked_by_top"}, "top_level": top_level(g["tracked_by_top"]),
            "study_material": study_material(), "corpus_active": corpus(), "language_files": language_files(),
            "python_packages": python_packages(), "ollama": ollama_part(), "tools": tools_part(),
            "app_env": app_env(),
            "yukti_agent_env_present": os.path.isfile(os.path.join(ROOT, "Yukti Agent", ".env"))}


# ---------------------------------------------------------------- comparing two PCs
def compare(old: dict, new: dict) -> list:
    rows = []

    def add(check, a, b, result, note=""):
        rows.append((check, "-" if a is None else str(a), "-" if b is None else str(b), result, note))

    def same(a, b):
        return "same" if a == b else "DIFFERENT"

    og, ng = old["git"], new["git"]
    code = "same"
    if og["head"] != ng["head"]:
        if run(["git", "merge-base", "--is-ancestor", og["head"], "HEAD"])[0] == 0:
            n = len([x for x in run(["git", "diff", "--name-only", og["head"], "HEAD", "--", ".",
                                     ":(exclude)aleza/pc_snapshots"])[1].splitlines() if x.strip()])
            code = "same" if n == 0 else "newer"
            note = "newer commits, same files" if n == 0 else f"{n} files changed here since then"
        else:
            code, note = "DIFFERENT", "run git pull"
        add("Code: git commit", og["head"][:8], ng["head"][:8], code, note)
    else:
        add("Code: git commit", og["head"][:8], ng["head"][:8], "same")
    add("Code: files git carries", og["tracked_files"], ng["tracked_files"],
        "same" if og["tracked_files"] == ng["tracked_files"] else ("newer" if code == "newer" else "DIFFERENT"))
    add("Code: changes not committed", og["uncommitted"], ng["uncommitted"], "same" if ng["uncommitted"] == 0 else "DIFFERENT",
        f"{ng['uncommitted']} changed files here" if ng["uncommitted"] else
        ("only files the app rewrites when it runs" if ng["uncommitted_generated"] else ""))

    ot, nt = old["top_level"], new["top_level"]
    for name in sorted(set(ot) | set(nt), key=str.lower):
        a, b = ot.get(name), nt.get(name)
        if (a and a["in_git"]) or (b and b["in_git"]):
            ok = a and b and a["in_git"] == b["in_git"]
            add(f"Folder: {name}", f"{a['in_git']} in git" if a else "absent", f"{b['in_git']} in git" if b else "absent",
                "same" if ok else ("newer" if code == "newer" else "DIFFERENT"))
        else:
            show_a = f"{a['files']} files, {a['mb']} MB" if a else "absent"
            show_b = f"{b['files']} files, {b['mb']} MB" if b else "absent"
            if name in LOCAL_ONLY:
                add(f"Folder: {name}", show_a, show_b, "expected", LOCAL_ONLY[name])
            else:
                add(f"Folder: {name}", show_a, show_b, "same" if a and b else "DIFFERENT",
                    "" if a and b else ("only on the other PC" if a else "only on this PC"))

    o, n = old["study_material"], new["study_material"]
    if not n.get("present"):
        add("Study material (chroma_db)", o.get("passages"), "absent", "MISSING", "setup_laptop.ps1 with aleza_laptop_data.zip")
    elif not n.get("checked"):
        add("Study material (chroma_db)", o.get("passages"), "not read", "MISSING", "run this with kb_pipeline\\.venv")
    else:
        add("Study material: passages", o.get("passages"), n["passages"], same(o.get("passages"), n["passages"]))
        add("Study material: documents", o.get("documents"), n["documents"], same(o.get("documents"), n["documents"]))
        add("Study material: contents", o.get("fingerprint"), n["fingerprint"], same(o.get("fingerprint"), n["fingerprint"]),
            "passages per document")

    o, n = old["corpus_active"], new["corpus_active"]
    if not n.get("present"):
        add("PDFs (corpus_active)", o.get("documents"), "absent", "MISSING", "setup_laptop.ps1 with aleza_laptop_pdfs.zip")
    else:
        add("PDFs: documents listed", o.get("documents"), n["documents"], same(o.get("documents"), n["documents"]))
        bad = n["files_changed"] + n["files_missing"]
        add("PDFs: files match their record", o.get("files_ok"), n["files_ok"], "same" if bad == 0 else "DIFFERENT",
            f"{n['files_changed']} changed, {n['files_missing']} missing" if bad else "every file checked (SHA-256)")
        add("PDFs: list of books", o.get("fingerprint"), n["fingerprint"], same(o.get("fingerprint"), n["fingerprint"]))

    o, n = old["language_files"], new["language_files"]
    add("Search language files", o.get("fingerprint"), n.get("fingerprint", "absent"),
        same(o.get("fingerprint"), n.get("fingerprint")) if n.get("present") else "MISSING", "bge-small-en-v1.5")

    o, n = old["python_packages"], new["python_packages"]
    if not n.get("present"):
        add("Python packages (kb_pipeline\\.venv)", o.get("packages"), "absent", "MISSING", "setup_laptop.ps1 makes it")
    else:
        mm = lambda v: ".".join((v or "").split(".")[:2])  # noqa: E731
        add("Python version", o.get("python"), n["python"], "same" if o.get("python") == n["python"] else
            ("same" if mm(o.get("python")) == mm(n["python"]) else "DIFFERENT"), "3.12 needed")
        add("Python packages", f"{o.get('packages')} ({o.get('fingerprint')})", f"{n['packages']} ({n['fingerprint']})",
            same(o.get("fingerprint"), n["fingerprint"]),
            "same as requirements-lock.txt" if n["same_as_requirements_lock"] else "NOT the same as requirements-lock.txt")

    o, n = old["ollama"], new["ollama"]
    if not n.get("running"):
        add("Ollama", o.get("version"), "not answering", "MISSING", "start the Ollama app")
    else:
        add("Ollama version", o.get("version"), n["version"], "same" if o.get("version") == n["version"] else "info")
        for model in ("qwen3.5:4b", "aleza:latest"):
            a, b = o.get("models", {}).get(model), n["models"].get(model)
            add(f"Model {model}", a, b or "absent", "MISSING" if not b else
                ("same" if a == b else ("expected" if model == "aleza:latest" else "DIFFERENT")),
                "built on each PC: its contents are checked on the next line" if model == "aleza:latest" and a != b and b else
                ("a different download: answers may differ slightly" if a != b and b else ""))
        # The same ID means the same model, byte for byte. The fingerprint is only needed when the IDs
        # differ: it is read from "ollama show", whose layout changes between Ollama versions.
        same_id = bool(o.get("models", {}).get("aleza:latest")) and \
            o["models"]["aleza:latest"] == n["models"].get("aleza:latest")
        add("Model aleza: weights and settings", o.get("aleza_fingerprint"), n.get("aleza_fingerprint", "absent"),
            "same" if same_id else same(o.get("aleza_fingerprint"), n.get("aleza_fingerprint")),
            "identical model (same ID)" if same_id else "from qwen3.5:4b + aleza\\Modelfile")

    o, n = old["tools"], new["tools"]
    for tool in ("git", "node", "npm"):
        add(f"Tool: {tool}", o.get(tool), n.get(tool), "MISSING" if not n.get(tool) else
            ("same" if o.get(tool) == n.get(tool) else "info"), "a different version is usually fine" if n.get(tool) and o.get(tool) != n.get(tool) else "")
    add("Tool: pdftotext", o.get("pdftotext"), n.get("pdftotext"), "same" if n.get("pdftotext") else "MISSING",
        "only adding new PDFs needs it (comes with Git for Windows)")

    o, n = old["app_env"], new["app_env"]
    if not n.get("present"):
        needed = [k for k, v in o.get("settings", {}).items() if v == "set" and not k.startswith("ALEZA_")]
        add("App .env", "present" if o.get("present") else "absent", "absent", "DIFFERENT" if needed else "expected",
            ("set on the other PC: " + ", ".join(needed)) if needed else "the app then uses this PC's own Aleza")
    else:
        os_, ns = o.get("settings", {}), n["settings"]
        only_old, only_new = sorted(set(os_) - set(ns)), sorted(set(ns) - set(os_))
        add("App .env: setting names", len(os_), len(ns), "same" if not only_old and not only_new else "info",
            "; ".join(x for x in (("missing here: " + ", ".join(only_old)) if only_old else "",
                                  ("only here: " + ", ".join(only_new)) if only_new else "") if x))
        diff = sorted(k for k in set(os_) & set(ns) if os_[k] != ns[k] and not k.startswith("ALEZA_"))
        add("App .env: which settings are filled", "", "", "same" if not diff else "DIFFERENT",
            ("set on one PC only: " + ", ".join(diff)) if diff else "names only, never values")
        add("App .env: Aleza on another PC?", o.get("aleza_points_at_another_pc"), n["aleza_points_at_another_pc"],
            "DIFFERENT" if n["aleza_points_at_another_pc"] else "same",
            "comment out ALEZA_OLLAMA_HOST / ALEZA_RAG_URL (they cause 'network issue')" if n["aleza_points_at_another_pc"] else "")
    add("Yukti Agent .env (key file)", old.get("yukti_agent_env_present"), new.get("yukti_agent_env_present"), "expected",
        "holds a key: never copied; the app does not use Yukti Agent")
    return rows


def print_table(rows: list, old: dict, new: dict) -> int:
    print(f"Comparing this PC ({new['pc']}, {new['folder']})")
    print(f"     with {old['pc']} ({old['folder']}, snapshot taken {old['taken']})\n")
    w = (36, 26, 26, 10)
    print(f"{'Check':{w[0]}} {'Other PC':{w[1]}} {'This PC':{w[2]}} {'Result':{w[3]}} Note")
    print("-" * 130)
    for check, a, b, result, note in rows:
        print(f"{check[:w[0]]:{w[0]}} {a[:w[1]]:{w[1]}} {b[:w[2]]:{w[2]}} {result:{w[3]}} {note}")
    bad = [r for r in rows if r[3] in ("DIFFERENT", "MISSING")]
    counts = collections.Counter(r[3] for r in rows)
    print("-" * 130)
    print(", ".join(f"{v} {k}" for k, v in sorted(counts.items())))
    print("Everything matches (the 'expected' lines are normal between two PCs)." if not bad else
          f"{len(bad)} line(s) need attention: " + "; ".join(r[0] for r in bad))
    return 1 if bad else 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--save", metavar="NAME", help="save this PC's snapshot as aleza\\pc_snapshots\\NAME.json")
    ap.add_argument("--compare", metavar="NAME", help="compare this PC with aleza\\pc_snapshots\\NAME.json")
    args = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if not args.save and not args.compare:
        ap.error("give --save NAME and/or --compare NAME")
    old = None
    if args.compare:
        path = os.path.join(SNAP_DIR, args.compare + ".json")
        if not os.path.isfile(path):
            sys.exit(f"not found: {path} (git pull first?)")
        with open(path, encoding="utf-8") as f:
            old = json.load(f)
    print("Reading this PC (about a minute: every PDF is checked) ...", flush=True)
    new = snapshot()
    if args.save:
        os.makedirs(SNAP_DIR, exist_ok=True)
        out = os.path.join(SNAP_DIR, args.save + ".json")
        with open(out, "w", encoding="utf-8", newline="\n") as f:
            json.dump(new, f, indent=1, sort_keys=True)
            f.write("\n")
        print(f"saved {out}")
    return print_table(compare(old, new), old, new) if old else 0


if __name__ == "__main__":
    sys.exit(main())
