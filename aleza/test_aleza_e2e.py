"""End-to-end checks for the ca-corpus MCP server and Aleza.

  python test_aleza_e2e.py                   # A + B, and C when Ollama has the model
  python test_aleza_e2e.py --model qwen3.5:9b # choose the live model
  python test_aleza_e2e.py --skip-live       # A + B only

A  MCP server over stdio (no LLM): both tools listed with the right parameters; known
   questions in every subject retrieve the expected PDF; filters, page context, errors.
B  Aleza's tool-calling loop against a scripted stand-in for Ollama (httpx.MockTransport):
   the tool schema is sent, the model's tool call runs over MCP, its passages go back to the
   model, citations are checked against retrieved files; and with prefetch (the default) the
   question is searched before the model's first turn. Needs no model.
C  Live: the local Ollama model answers real questions; the corpus must be searched and the
   answer may cite only retrieved files. SKIPPED (not failed) when Ollama or the model is missing.
Exit code 1 if any check fails.
"""
import argparse
import asyncio
import json
import os
import pathlib
import re
import sys
import time

import httpx
from fastmcp import Client
from fastmcp.client.transports import PythonStdioTransport
from fastmcp.exceptions import ToolError

from aleza import Aleza, DEFAULT_MODEL, DEFAULT_OLLAMA, DEFAULT_SERVER

RESULTS: list[tuple[str, str, str]] = []  # (status, name, detail)
FIELDS = {"text", "subject", "level", "file_name", "page_number", "edition_tag", "section"}

# (question, subject filter, file expected among the top 6)
RETRIEVAL_CASES = [
    ("causes of difference between cash book balance and pass book balance", None,
     "93955bos-aps6170-ch3.pdf"),
    ("power of the Government to grant exemption from GST", "GST",
     "93622bos-aps6021-p3b-may2027-ch5.pdf"),
    ("sufficient appropriate audit evidence SA 500", "Auditing", "93335bos-aps5884-ch4.pdf"),
    ("introduction to the Companies Act 2013 for foundation students", "Foundation_Law",
     "93760bos-aps6083-p2-ch6.pdf"),
    ("short title, extent, commencement and application of the Companies Act, 2013",
     "Corporate_Law", "93466bos-aps5940-p2-ch1.pdf"),
    ("expenses not allowable as deduction while computing profits and gains of business",
     "Income_Tax", "93398bos-aps5909-ch3u3.pdf"),
]


def check(name: str, ok: bool, detail: str = "", warn_only: bool = False) -> bool:
    status = "PASS" if ok else ("WARN" if warn_only else "FAIL")
    RESULTS.append((status, name, detail))
    print(f"  [{status}] {name}" + (f" - {detail}" if detail else ""))
    return ok


def stdio_client() -> Client:
    log = pathlib.Path(DEFAULT_SERVER).parent / "logs" / "test_server.log"  # must be a Path, not str
    log.parent.mkdir(exist_ok=True)
    return Client(PythonStdioTransport(DEFAULT_SERVER, env=dict(os.environ), python_cmd=sys.executable,
                                       log_file=log), init_timeout=120)


# ---------------------------------------------------------------- A
async def part_a() -> None:
    print("\nA. MCP server over stdio")
    async with stdio_client() as c:
        tools = {t.name: t for t in await c.list_tools()}
        check("tools listed", {"search_ca_corpus", "get_page_context"} <= set(tools), str(sorted(tools)))
        props = tools["search_ca_corpus"].input_schema.get("properties", {})
        check("search_ca_corpus params", set(props) == {"query", "subject", "edition_tag", "section", "limit"},
              str(sorted(props)))
        props = tools["get_page_context"].input_schema.get("properties", {})
        check("get_page_context params", set(props) == {"file_name", "page_number"}, str(sorted(props)))

        first_hit = None
        for query, subject, expected in RETRIEVAL_CASES:
            args = {"query": query} | ({"subject": subject} if subject else {})
            data = (await c.call_tool("search_ca_corpus", args)).structured_content
            hits = data["results"]
            files = [h["file_name"] for h in hits]
            first_hit = first_hit or (hits[0] if hits else None)
            rank = files.index(expected) + 1 if expected in files else None
            check(f"retrieve [{subject or 'all subjects'}] {query[:48]}", rank is not None,
                  f"expected {expected} at rank {rank}" if rank else f"got {files[:3]}")
            if subject:
                check(f"  subject filter holds ({subject})", all(h["subject"] == subject for h in hits))
        check("result fields present", first_hit is not None and FIELDS <= set(first_hit),
              str(sorted(set(first_hit or {}))))

        data = (await c.call_tool("search_ca_corpus", {"query": "short title extent commencement",
                                                       "edition_tag": "ITA2025_asAmendedFA2026",
                                                       "limit": 3})).structured_content
        check("edition_tag filter holds", data["count"] > 0 and all(
            h["edition_tag"] == "ITA2025_asAmendedFA2026" for h in data["results"]),
              f"{data['count']} results")
        data = (await c.call_tool("search_ca_corpus", {"query": "audit evidence", "subject": "audit",
                                                       "limit": "2"})).structured_content
        check("lenient inputs ('audit', limit '2')", data["subject"] == "Auditing" and data["count"] == 2)

        if first_hit:
            fn, pg = first_hit["file_name"], first_hit["page_number"]
            page = (await c.call_tool("get_page_context", {"file_name": fn, "page_number": pg})).structured_content
            check(f"get_page_context {fn} p.{pg}", page["count"] > 0 and all(
                r["page_number"] <= pg <= r["page_end"] and r["file_name"] == fn for r in page["results"]),
                  f"{page['count']} chunks")
            try:
                await c.call_tool("get_page_context", {"file_name": fn.replace(".pdf", "x.pdf"), "page_number": 1})
                check("unknown file -> error", False, "no error raised")
            except ToolError as e:
                check("unknown file -> error with suggestion", "did you mean" in str(e), str(e)[:90])
            try:
                await c.call_tool("get_page_context", {"file_name": fn, "page_number": 99999})
                check("page out of range -> error", False, "no error raised")
            except ToolError as e:
                check("page out of range -> error", True, str(e)[:90])
        try:
            await c.call_tool("search_ca_corpus", {"query": "x", "subject": "Astrology"})
            check("bad subject -> error", False, "no error raised")
        except ToolError as e:
            check("bad subject -> error", "use one of" in str(e), str(e)[:90])

        # Section labels: BRS chapter = study text p.7, True/False quiz p.41, answers p.47
        brs = "93955bos-aps6170-ch3.pdf"
        for page, want in ((7, "text"), (41, "exercise"), (47, "answers")):
            got = {r["section"] for r in (await c.call_tool(
                "get_page_context", {"file_name": brs, "page_number": page})).structured_content["results"]}
            check(f"section label p.{page} = {want}", got == {want}, str(sorted(got)))
        r = (await c.call_tool("get_page_context", {"file_name": brs, "page_number": 7})).structured_content["results"][0]
        check("chapter navigation fields (BRS: 55 pages, quiz p.40, answers p.46)",
              (r["doc_title"], r["file_pages"], r["exercises_from_page"], r["answers_from_page"])
              == ("BANK RECONCILIATION STATEMENT", 55, 40, 46),
              str((r["doc_title"], r["file_pages"], r["exercises_from_page"], r["answers_from_page"])))
        # MCQs printed inside the study text (no quiz heading) are flagged has_mcq
        got = (await c.call_tool("get_page_context", {"file_name": "93402bos-aps5909-ch5.pdf",
                                                      "page_number": 23})).structured_content["results"]
        check("in-text MCQ flagged (IT ch5 p.23)", got and all(x.get("has_mcq") for x in got),
              str([x.get("has_mcq") for x in got]))

        # Hybrid search: the rule passage a long numeric question buries semantically comes in by keyword
        data = (await c.call_tool("search_ca_corpus", {"query": (
            "For tax year 2026-27 a company has business income of ₹12,00,000, a brought forward business "
            "loss of ₹10,00,000 and unabsorbed depreciation of ₹6,00,000. In what order are they set off "
            "under the Income-tax Act, 2025, and what is carried forward?")})).structured_content
        hit = [h for h in data["results"] if h["file_name"] == "93402bos-aps5909-ch5.pdf" and h["page_number"] == 20]
        check("hybrid: ORDER OF SET-OFF passage (p.20) in top 6", bool(hit),
              str([(h["file_name"][:12], h["page_number"], h["via"]) for h in data["results"]]))
        for sec in ("exercise", "answers"):
            data = (await c.call_tool("search_ca_corpus", {"query": "practice MCQ on bank reconciliation",
                                                           "section": sec, "limit": 4})).structured_content
            check(f"section filter '{sec}' holds", data["count"] > 0 and all(
                h["section"] == sec for h in data["results"]) and data["results"][0]["file_name"] == brs,
                  str([(h["file_name"][:12], h["section"]) for h in data["results"]]))
        try:
            await c.call_tool("search_ca_corpus", {"query": "x", "section": "bogus"})
            check("bad section -> error", False, "no error raised")
        except ToolError as e:
            check("bad section -> error", "use text, exercise or answers" in str(e), str(e)[:90])


# ---------------------------------------------------------------- B
def scripted_ollama(cite: str = "file"):
    """Stand-in for Ollama: 1st call asks for a search (unless passages are already there), then
    answers citing the first passage - cite="file": (file_name, p. N); "fake": a made-up PDF;
    "ref": passage number [1]; "none": no citation."""
    seen: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content or b"{}")
        seen.append(body)
        tool_msgs = [m for m in body.get("messages", []) if m.get("role") == "tool"]
        if not tool_msgs:
            call = {"function": {"name": "search_ca_corpus", "arguments": {
                "query": "causes of difference between cash book and pass book", "subject": "Accounting"}}}
            return httpx.Response(200, json={"message": {"role": "assistant", "content": "", "tool_calls": [call]}})
        m = re.search(r"file_name: (\S+\.pdf) \| p\. (\d+)", tool_msgs[-1]["content"])
        if cite == "figure" and any("appear in none of the passages" in (m.get("content") or "")
                                    for m in body.get("messages", [])):  # the repair round
            return httpx.Response(200, json={"message": {"role": "assistant",
                                                         "content": "Cheques issued but not presented [1]."}})
        if cite == "quiz":  # restate BRS quiz statement 8 (false per the key) as a fact, fix it when sent back
            fixed = any("lines state end-of-chapter quiz items" in (m.get("content") or "")
                        for m in body.get("messages", []) if m.get("role") == "user")
            return httpx.Response(200, json={"message": {"role": "assistant", "content": (
                "Quiz statement 8 on this page says bank charges are deducted; the answers say it is false [1]."
                if fixed else "Page 41 covers this: the bank charges charged by the bank should be deducted when "
                "bank reconciliation statement is being prepared starting from a credit balance of pass book [1].")}})
        if cite == "asked":  # the passages are an error: answer about the file the user named
            return httpx.Response(200, json={"message": {"role": "assistant", "content":
                                  "93955bos-aps6170-ch3.pdf has only 55 pages, so page 999 does not exist."}})
        ref = {"file": f" ({m.group(1)}, p. {m.group(2)})", "fake": " (99999bos-made-up.pdf, p. 1)",
               "ref": " [1]", "none": "", "badpage": f" ({m.group(1)}, p. 999)",
               "figure": " [1]; the bank charges 6% on them", "length": " [1]", "badref": " [1][12]"}[cite]
        return httpx.Response(200, json={"message": {"role": "assistant",
                                                     "content": f"Cheques issued but not presented{ref}."},
                                         "done_reason": "length" if cite == "length" else "stop"})

    return seen, httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="http://stub")


async def part_b() -> None:
    print("\nB. Aleza tool-calling loop (scripted Ollama stand-in)")
    seen, http = scripted_ollama()
    async with Aleza(model="stub", http_client=http, prefetch=False) as aleza:
        ans = await aleza.ask("Why do cash book and pass book balances differ?")
    sent_tools = [t["function"]["name"] for t in seen[0].get("tools", [])]
    check("tool schema sent to the model", {"search_ca_corpus", "get_page_context"} <= set(sent_tools),
          str(sent_tools))
    check("model's tool call executed via MCP", len(ans.tool_calls) == 1 and ans.tool_calls[0]["ok"]
          and ans.tool_calls[0]["n_results"] > 0, str(ans.tool_calls))
    tool_msg = next((m for m in seen[1]["messages"] if m["role"] == "tool"), {})
    check("tool results fed back (role=tool, tool_name, citations)",
          tool_msg.get("tool_name") == "search_ca_corpus" and "file_name:" in tool_msg.get("content", ""))
    check("answer cites a retrieved file", bool(ans.cited_files) and not ans.unverified_files,
          f"cited={ans.cited_files}")
    seen, http = scripted_ollama("fake")
    async with Aleza(model="stub", http_client=http, prefetch=False) as aleza:
        ans = await aleza.ask("Why do cash book and pass book balances differ?")
    check("made-up citation is flagged", ans.unverified_files == ["99999bos-made-up.pdf"],
          str(ans.unverified_files))
    seen, http = scripted_ollama()
    async with Aleza(model="stub", http_client=http) as aleza:  # prefetch on (default)
        ans = await aleza.ask("Why do cash book and pass book balances differ?")
    first = seen[0]["messages"]
    check("prefetch: passages in the model's first turn",
          any(m["role"] == "tool" and "file_name:" in m["content"] for m in first))
    check("prefetch: one model turn, answer cites retrieved file",
          len(seen) == 1 and bool(ans.cited_files) and ans.tool_calls[0].get("auto") is True,
          f"turns={len(seen)} cited={ans.cited_files}")
    seen, http = scripted_ollama("ref")
    async with Aleza(model="stub", http_client=http) as aleza:
        ans = await aleza.ask("Why do cash book and pass book balances differ?")
    check("[1] becomes the exact (file_name, p. N)", ans.citation == "inline" and bool(ans.cited_files)
          and "[1]" not in ans.text, ans.text[-80:])
    seen, http = scripted_ollama("none")
    async with Aleza(model="stub", http_client=http) as aleza:
        ans = await aleza.ask("Why do cash book and pass book balances differ?")
    check("uncited answer gets a Sources line", ans.citation == "footer" and "Sources: (" in ans.text
          and bool(ans.cited_files) and not ans.unverified_files, ans.text[-80:])
    seen, http = scripted_ollama("badpage")
    async with Aleza(model="stub", http_client=http) as aleza:
        ans = await aleza.ask("Why do cash book and pass book balances differ?")
    check("page outside retrieved passages is flagged", len(ans.unverified_pages) == 1
          and ans.unverified_pages[0].endswith("p. 999"), str(ans.unverified_pages))
    check("output cap sent to Ollama (num_predict)", seen[0]["options"].get("num_predict", 0) > 0,
          str(seen[0]["options"]))
    seen, http = scripted_ollama("figure")
    async with Aleza(model="stub", http_client=http, verify=False) as aleza:
        ans = await aleza.ask("Why do cash book and pass book balances differ?")
    check("figure in no passage is flagged (6%)", ans.unverified_figures == ["6%"], str(ans.unverified_figures))
    seen, http = scripted_ollama("figure")
    async with Aleza(model="stub", http_client=http) as aleza:  # verify on (default)
        ans = await aleza.ask("Why do cash book and pass book balances differ?")
    check("flagged figure is sent back once and the answer repaired", ans.revised_figures == ["6%"]
          and not ans.unverified_figures and "6%" not in ans.text and len(seen) == 2,
          f"revised={ans.revised_figures} left={ans.unverified_figures} turns={len(seen)}")
    seen, http = scripted_ollama("badref")
    async with Aleza(model="stub", http_client=http) as aleza:
        ans = await aleza.ask("Why do cash book and pass book balances differ?")
    check("reference to a passage that does not exist is removed and flagged",
          "[12]" not in ans.text and any("[12]" in p for p in ans.unverified_pages), f"{ans.text[-60:]} {ans.unverified_pages}")
    seen, http = scripted_ollama("length")
    async with Aleza(model="stub", http_client=http) as aleza:
        ans = await aleza.ask("Why do cash book and pass book balances differ?")
    check("answer cut at the token cap is marked", ans.truncated and "cut off" in ans.text, ans.text[-90:])

    seen, http = scripted_ollama("quiz")
    async with Aleza(model="stub", http_client=http) as aleza:
        ans = await aleza.ask("What is on page 41 of 93955bos-aps6170-ch3.pdf?")
    first = next(m["content"] for m in seen[0]["messages"] if m["role"] == "tool")
    check("quiz items in exercise passages are marked for the model",
          "[quiz item 8 - may be false]" in first, first[first.find("TEST YOUR"):][:80])
    from aleza import _mark_answers
    check("answer key rewritten in plain words for the model",
          _mark_answers("16. False : Bank rarely makes mistakes.") ==
          "[quiz item 16 is False; correct position:] Bank rarely makes mistakes.")
    check("quiz item stated as fact is sent back and relabelled", len(ans.revised_quiz) == 1
          and not ans.quiz_as_fact and len(seen) == 2, f"revised={ans.revised_quiz} left={ans.quiz_as_fact}")

    # Prefetch routing
    seen, http = scripted_ollama("asked")
    async with Aleza(model="stub", http_client=http) as aleza:
        ans = await aleza.ask("What is on page 999 of 93955bos-aps6170-ch3.pdf?")
    c0 = ans.tool_calls[0] if ans.tool_calls else {}
    check("'page N of file.pdf' opens that page (get_page_context)", c0.get("name") == "get_page_context"
          and c0.get("auto") and not c0.get("ok") and "1-55" in (c0.get("error") or ""), str(c0)[:150])
    check("file the user named is not flagged as unverified", not ans.unverified_files, str(ans.unverified_files))
    seen, http = scripted_ollama("ref")
    async with Aleza(model="stub", http_client=http) as aleza:
        ans = await aleza.ask("Give me a practice MCQ on bank reconciliation")
    secs = [c["arguments"].get("section") for c in ans.tool_calls if c.get("auto")]
    check("practice request searches quiz + answer key", secs == ["exercise", "answers"], str(secs))
    seen, http = scripted_ollama("ref")
    hist = [{"role": "user", "content": "Do I need to register under GST?"},
            {"role": "assistant", "content": "It depends on your turnover. What is it?"}]
    async with Aleza(model="stub", http_client=http) as aleza:
        ans = await aleza.ask("Turnover is ₹35 lakh, goods only.", hist)
    q = ans.tool_calls[0]["arguments"]["query"] if ans.tool_calls else ""
    check("follow-up is searched with the previous question", q.startswith("Do I need to register under GST?")
          and "35 lakh" in q, q)


# ---------------------------------------------------------------- C
# (question, regex the answer should contain, regex it must NOT contain or None)
LIVE_CASES = [
    ("Under the Income-tax Act, 2025, for how many tax years can an unabsorbed business loss "
     "be carried forward?", r"\b8\b|eight", None),
    # p.41 of the BRS chapter is a True/False quiz; "errors ... mostly made by Bank" is a quiz
    # statement, not study text, and must not come back as a fact.
    ("What are the main reasons the cash book balance differs from the pass book balance?",
     r"cheque|timing|error", r"mostly\s+(made\s+)?by\s+(the\s+)?bank"),
]


async def part_c(model: str, ollama: str) -> None:
    print(f"\nC. Live: Ollama {model} at {ollama}")
    async with Aleza(model=model, ollama_url=ollama) as aleza:
        ok, why = await aleza.ollama_status()
        if not ok:
            RESULTS.append(("SKIP", "live Ollama", why))
            print(f"  [SKIP] {why}")
            return
        for question, expect, must_not in LIVE_CASES:
            t0 = time.perf_counter()
            ans = await aleza.ask(question)
            secs = time.perf_counter() - t0
            searched = [c for c in ans.tool_calls if c["name"] == "search_ca_corpus" and c["ok"]]
            check(f"live: corpus searched - {question[:40]}", bool(searched),
                  str([("auto " if c.get("auto") else "model ") + c["name"] for c in ans.tool_calls]))
            check("live: non-empty answer", bool(ans.text.strip()))
            check("live: no citation outside retrieved files", not ans.unverified_files,
                  str(ans.unverified_files))
            check("live: no page outside retrieved passages", not ans.unverified_pages,
                  str(ans.unverified_pages))
            if must_not:
                bad = re.search(must_not, ans.text, re.I)
                check("live: no quiz statement stated as fact", not bad, bad.group(0) if bad else "")
            check("live: exact PDF + page citation present", bool(ans.cited_files),
                  f"{ans.citation}: {ans.cited_files}")
            check("live: model cited inline", ans.citation == "inline", ans.citation, warn_only=True)
            check("live: answer has the expected fact", bool(re.search(expect, ans.text, re.I)),
                  ans.text[:120].replace("\n", " "), warn_only=True)
            print(f"    time: {secs:.0f} s | tool calls: " + ", ".join(
                ("auto " if c.get("auto") else "model ") + f"{c['name']}({json.dumps(c['arguments'], ensure_ascii=False)})"
                for c in ans.tool_calls))
            print("    answer:\n      " + ans.text.replace("\n", "\n      "))


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--ollama", default=DEFAULT_OLLAMA)
    ap.add_argument("--skip-live", action="store_true")
    args = ap.parse_args()
    await part_a()
    await part_b()
    if not args.skip_live:
        await part_c(args.model, args.ollama)
    counts = {s: sum(1 for r in RESULTS if r[0] == s) for s in ("PASS", "FAIL", "WARN", "SKIP")}
    print(f"\nSummary: {counts}")
    return 1 if counts["FAIL"] else 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(asyncio.run(main()))
