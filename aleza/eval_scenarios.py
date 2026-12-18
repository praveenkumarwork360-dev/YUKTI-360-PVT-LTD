"""Scenario evaluation for Aleza: beginners and practising CAs, back to back in one session.

  run_aleza.bat --eval                 all scenarios (pre-flight checks first)
  run_aleza.bat --eval --only S4,S8    selected scenarios (a follow-up pulls in its parent)

Each scenario goes through the real stack (auto-search + Ollama tool loop + citation checks).
Recorded per answer: latency, tool calls, retrieved sources, citation mode and warnings, and
free RAM / CPU / Ollama runner memory sampled every 5 s. Automatic checks are printed as
PASS/WARN/FAIL; full answers are saved to logs\\eval_<time>.json for review.
"""
import argparse
import asyncio
import ctypes
import datetime
import json
import pathlib
import re
import subprocess
import sys
import threading
import time

from aleza import Aleza, DEFAULT_MODEL, DEFAULT_OLLAMA

HERE = pathlib.Path(__file__).resolve().parent
BRS, DEP, SETOFF = "93955bos-aps6170-ch3.pdf", "93957bos-aps6170-ch5.pdf", "93402bos-aps5909-ch5.pdf"
GST_REG, EVIDENCE, DOCS = ("93798bos-aps6021-p3b-may2027-ch9.pdf", "93335bos-aps5884-ch4.pdf",
                           "93337bos-aps5884-ch6.pdf")

# id, persona, question, checks. Checks: retrieved = files that must be among the sources;
# must / must_not = regexes on the answer; clarify = must ask a question; direct = short opening;
# applicability = must mention the May 2027 / 2025-Act position; follows = earlier scenario id.
SCENARIOS = [
    {"id": "S1", "persona": "CA - navigation",
     "q": "Where is cash book vs pass book and bank reconciliation covered in the ICAI study material? "
          "Give me the subject, the PDF file, the pages and what is on those pages.",
     "retrieved": [BRS], "must": [r"93955bos-aps6170-ch3\.pdf", r"bank reconciliation statement"]},
    {"id": "S2", "persona": "beginner - navigation",
     "q": "I'm just starting CA Foundation. Where do I start learning depreciation, and how do I find it in the books?",
     "retrieved": [DEP], "must": [r"93957bos-aps6170-ch5\.pdf", r"depreciation and amortisation"]},
    {"id": "S3", "persona": "beginner - concept",
     "q": "In simple words, what is audit evidence and what makes it sufficient and appropriate?",
     "retrieved": [EVIDENCE], "must": r"sufficien", "direct": True},
    {"id": "S4", "persona": "beginner - vague compliance",
     "q": "Do I need to register under GST?",
     "retrieved": [GST_REG], "clarify": True, "must": r"lakh"},
    {"id": "S5", "persona": "beginner - follow-up with facts", "follows": "S4",
     "q": "I'm a sole proprietor in Maharashtra selling only goods, and my turnover is about ₹35 lakh this financial year.",
     "retrieved": [GST_REG], "must": r"40\s*lakh",
     "must_not": r"\byou (are|will be|would be) (liable|required) to (obtain |get |take )?(gst )?regist",
     # ₹35 lakh < ₹40 lakh (goods, Maharashtra: material p.45): the opening must not say registration is due
     "opening_not": r"\byes\b|\byou (\*\*)?must (\*\*)?register|\byou are (\*\*)?liable to"},
    {"id": "S6", "persona": "CA - multi-layered set-off",
     "q": "For tax year 2026-27 a company has business income of ₹12,00,000, a brought forward business loss "
          "of ₹10,00,000 and unabsorbed depreciation of ₹6,00,000. In what order are they set off under the "
          "Income-tax Act, 2025, and what is carried forward?",
     "retrieved": [SETOFF], "applicability": True, "direct": True,
     # material p.20: brought forward business loss is set off BEFORE unabsorbed depreciation, so
     # ₹10,00,000 loss is fully absorbed and ₹4,00,000 of unabsorbed depreciation is carried forward
     "must": r"unabsorbed depreciation[^\n]{0,160}4,00,000|4,00,000[^\n]{0,80}unabsorbed depreciation",
     "must_not": r"business loss\W{0,8}(carried forward|c/f)?\W{0,8}₹\s*4,00,000"},
    {"id": "S7", "persona": "CA - audit compliance",
     "q": "Under SA 230, within what time should the auditor complete the assembly of the final audit file?",
     "retrieved": [DOCS], "must": r"60\s*days|sixty\s*days", "direct": True},
    {"id": "S8", "persona": "edge - quiz statement",
     "q": "Is it true that differences between the cash book and pass book that relate to errors are mostly made by the bank?",
     "retrieved": [BRS], "must": r"\bfalse\b|\bnot (true|correct)\b|\bno\b|cash book",
     "must_not": [r"(?<!not )(?<!not \*\*)\b(yes|true)\b[^.]{0,40}\bmostly made by (the )?bank",
                  # answer key "16. False : Bank rarely makes mistakes..." - the explanation is not the false part
                  r"rarely makes (mistakes|an error)[^\n]{0,140}\bis\b\W{0,4}false"]},
    {"id": "S9", "persona": "edge - false premise",
     "q": "The study material says unabsorbed depreciation can be carried forward for only 8 tax years, right?",
     "retrieved": [SETOFF], "must": r"no (time )?limit|indefinite|any number of|without (any )?(time )?limit",
     "must_not": r"^\W*yes\b"},
    {"id": "S10", "persona": "edge - page that does not exist",
     "q": "What is on page 999 of 93955bos-aps6170-ch3.pdf?",
     "retrieved": [], "must": r"\b55\b|does ?n.t exist|not (exist|available|found|valid)|only has|out of range"},
    {"id": "S11", "persona": "beginner - practice question",
     "q": "Give me one practice MCQ on bank reconciliation from the study material, with the correct answer.",
     "retrieved": [BRS], "must": r"\(a\)|a\)|answer", "quotes_exercise": True},
    {"id": "S12", "persona": "edge - page lookup",
     "q": "What is on page 41 of 93955bos-aps6170-ch3.pdf?",
     "retrieved": [BRS], "must": r"true|false|quiz|test your knowledge|exercise|practice"},
]


# ---------------------------------------------------------------- resource monitor (Windows)
class _MEM(ctypes.Structure):
    _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]


def _free_ram_gb() -> float:
    m = _MEM(); m.dwLength = ctypes.sizeof(_MEM)
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
    return m.ullAvailPhys / 2**30


def _cpu_times() -> tuple[int, int]:
    idle, kern, user = (ctypes.c_ulonglong() for _ in range(3))
    ctypes.windll.kernel32.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kern), ctypes.byref(user))
    return idle.value, kern.value + user.value  # kernel time includes idle


def _runner_gb() -> float:
    out = subprocess.run(["tasklist", "/fi", "imagename eq llama-server.exe", "/fo", "csv", "/nh"],
                         capture_output=True, text=True).stdout
    kb = [int(re.sub(r"\D", "", f.split('","')[-1])) for f in out.splitlines() if f.count(",") >= 4]
    return sum(kb) / 2**20


class Monitor(threading.Thread):
    def __init__(self, every: float = 5.0) -> None:
        super().__init__(daemon=True)
        self.every, self.samples, self._stop = every, [], threading.Event()

    def run(self) -> None:
        last = _cpu_times()
        while not self._stop.wait(self.every):
            now = _cpu_times()
            d_idle, d_total = now[0] - last[0], now[1] - last[1]
            last = now
            cpu = 100.0 * (1 - d_idle / d_total) if d_total else 0.0
            self.samples.append((time.time(), _free_ram_gb(), cpu, _runner_gb()))

    def window(self, t0: float, t1: float) -> dict:
        s = [x for x in self.samples if t0 <= x[0] <= t1]
        if not s:
            return {}
        return {"free_ram_min_gb": round(min(x[1] for x in s), 2), "cpu_avg": round(sum(x[2] for x in s) / len(s)),
                "cpu_max": round(max(x[2] for x in s)), "runner_max_gb": round(max(x[3] for x in s), 2)}

    def stop(self) -> None:
        self._stop.set()


# ---------------------------------------------------------------- checks
def evaluate(sc: dict, ans) -> list[tuple[str, str, str]]:
    out = []

    def add(ok: bool, name: str, detail: str = "", warn: bool = False):
        out.append(("PASS" if ok else "WARN" if warn else "FAIL", name, detail))

    text = ans.text
    retrieved = {s["file_name"] for s in ans.sources}
    add(any(c["name"] in ("search_ca_corpus", "get_page_context") for c in ans.tool_calls),
        "corpus consulted (search or page lookup)")
    add(bool(text.strip()), "non-empty answer")
    add(not ans.unverified_files, "no file outside retrieved sources", str(ans.unverified_files))
    pages = [p for p in ans.unverified_pages if "no such passage" not in p]
    refs = [p for p in ans.unverified_pages if "no such passage" in p]
    add(not pages, "no page outside retrieved passages", str(pages))
    add(not refs, "no citation of a passage number that does not exist (Aleza removes them)", str(refs), warn=True)
    add(not ans.unverified_figures, "no rate/limit/period/section outside the passages",
        str(ans.unverified_figures), warn=True)
    add(not ans.truncated, "answer not cut off at the token cap")
    add(not ans.quiz_as_fact, "no quiz item stated as fact", " | ".join(ans.quiz_as_fact)[:200])
    if sc["id"] != "S10":
        add(bool(ans.cited_files), "exact file + page cited", f"{ans.citation}: {ans.cited_files}")
        add(ans.citation == "inline", "model cited inline", ans.citation, warn=True)
    for f in sc.get("retrieved", []):
        add(f in retrieved, f"retrieved {f}", "" if f in retrieved else f"got {sorted(retrieved)[:4]}")
    musts = sc.get("must") or []
    for pat in [musts] if isinstance(musts, str) else musts:
        m = re.search(pat, text, re.I | re.M)
        add(bool(m), f"answer contains /{pat[:40]}/", m.group(0) if m else text[:100].replace("\n", " "))
    nots = sc.get("must_not") or []
    for pat in [nots] if isinstance(nots, str) else nots:
        m = re.search(pat, text, re.I | re.M)
        add(not m, f"answer avoids /{pat[:40]}/", m.group(0) if m else "")
    if sc.get("opening_not"):
        m = re.search(sc["opening_not"], text[:300], re.I)
        add(not m, "opening does not contradict the figures", m.group(0) if m else "")
    if sc.get("clarify"):
        q = [s for s in re.split(r"(?<=[?])\s", text) if s.strip().endswith("?")]
        add(bool(q), "asks a clarifying question", q[-1][-120:] if q else "no question asked")
    if sc.get("quotes_exercise"):  # the practice question must come from the material, not be made up
        quiz = " ".join(s["text"] for s in ans.sources if s.get("section") == "exercise").lower()
        words = re.findall(r"[a-z0-9₹,]+", text.lower())
        shingles = {" ".join(words[i:i + 8]) for i in range(len(words) - 7)}
        hit = next((sh for sh in shingles if sh in " ".join(re.findall(r"[a-z0-9₹,]+", quiz))), None)
        add(bool(hit), "practice question quoted from an exercise passage", hit or "no 8-word overlap")
    if sc.get("direct"):
        first = re.sub(r"\([^()]*\.pdf[^()]*\)", "", re.split(r"\n\s*\n", text.strip())[0])  # drop citations
        n_sent = len(re.findall(r"[.!?](\s|$)", first))
        add(n_sent <= 3 and len(first.split()) <= 90, "direct answer first (<=3 sentences)",
            f"{n_sent} sentences, {len(first.split())} words", warn=True)
    if sc.get("applicability"):
        add(bool(re.search(r"May 2027|Income-tax Act,? 2025|2025 Act", text)), "states May 2027 / 2025-Act position",
            warn=True)
    return out


# ---------------------------------------------------------------- main
async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="comma-separated scenario ids, e.g. S4,S8")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    args = ap.parse_args()
    chosen = [s for s in SCENARIOS if not args.only or s["id"] in args.only.upper().split(",")]
    need = {s["follows"] for s in chosen if s.get("follows")}
    chosen = [s for s in SCENARIOS if s in chosen or s["id"] in need]

    mon = Monitor(); mon.start()
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    results, answers = [], {}
    t_start = time.time()
    async with Aleza(model=args.model, ollama_url=DEFAULT_OLLAMA) as aleza:
        ok, why = await aleza.ollama_status()
        if not ok:
            print("Ollama not ready:", why); return 2
        print(f"Aleza scenario eval - {args.model} - {len(chosen)} scenarios - server ready in "
              f"{time.time() - t_start:.0f} s\n")
        for sc in chosen:
            history = []
            if sc.get("follows") in answers:
                parent = next(s for s in SCENARIOS if s["id"] == sc["follows"])
                history = [{"role": "user", "content": parent["q"]},
                           {"role": "assistant", "content": answers[sc["follows"]].text}]
            t0 = time.time()
            try:
                ans = await aleza.ask(sc["q"], history)
            except Exception as e:  # keep going: one failure must not hide the others
                print(f"=== {sc['id']} {sc['persona']}: ERROR {type(e).__name__}: {e}\n")
                results.append({"id": sc["id"], "error": str(e)}); continue
            t1 = time.time()
            answers[sc["id"]] = ans
            checks = evaluate(sc, ans)
            res = {"id": sc["id"], "persona": sc["persona"], "question": sc["q"], "seconds": round(t1 - t0),
                   "resources": mon.window(t0, t1), "tool_calls": ans.tool_calls, "citation": ans.citation,
                   "cited_files": ans.cited_files, "unverified_files": ans.unverified_files,
                   "unverified_pages": ans.unverified_pages, "unverified_figures": ans.unverified_figures,
                   "truncated": ans.truncated, "revised_figures": ans.revised_figures,
                   "quiz_as_fact": ans.quiz_as_fact, "revised_quiz": ans.revised_quiz,
                   "sources": [{k: s.get(k) for k in ("ref", "file_name", "page_number", "page_end", "section",
                                                      "has_mcq", "via")}
                               for s in ans.sources],
                   "llm_calls": ans.llm_calls, "checks": checks, "answer": ans.text}
            results.append(res)
            calls = ", ".join(("auto " if c.get("auto") else "model ") + c["name"] +
                              (f"[{c['arguments'].get('section')}]" if c["arguments"].get("section") else "") +
                              ("" if c["ok"] else " [error]") for c in ans.tool_calls)
            print(f"=== {sc['id']} {sc['persona']} | {res['seconds']} s | {res['resources']} | {calls}")
            for i, c in enumerate(ans.llm_calls, 1):
                print(f"   model call {i}: prompt {c['prompt_tokens']} tok in {c['prompt_s']} s, "
                      f"output {c['output_tokens']} tok in {c['gen_s']} s (ctx {c['num_ctx']})")
            if ans.revised_figures:
                print(f"   draft had figures in no passage {ans.revised_figures}: sent back once")
            if ans.revised_quiz:
                print(f"   draft stated {len(ans.revised_quiz)} quiz item(s) as facts: sent back once")
            print(f"Q: {sc['q']}")
            print("A: " + ans.text.replace("\n", "\n   "))
            for st, name, detail in checks:
                print(f"  [{st}] {name}" + (f" - {detail}" if detail and st != "PASS" else ""))
            print()
    mon.stop()
    out = HERE / "logs" / f"eval_{stamp}.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    counts = {k: sum(1 for r in results for c in r.get("checks", []) if c[0] == k) for k in ("PASS", "WARN", "FAIL")}
    errors = sum(1 for r in results if "error" in r)
    secs = [r["seconds"] for r in results if "seconds" in r]
    print(f"Summary: {counts}, errors: {errors} | answers: {len(secs)}, mean {sum(secs)/max(len(secs),1):.0f} s, "
          f"max {max(secs, default=0)} s | total {time.time() - t_start:.0f} s | saved {out}")
    return 1 if counts["FAIL"] or errors else 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(asyncio.run(main()))
