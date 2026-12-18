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
        check("search_ca_corpus params", set(props) == {"query", "subject", "edition_tag", "limit"},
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
        ref = {"file": f" ({m.group(1)}, p. {m.group(2)})", "fake": " (99999bos-made-up.pdf, p. 1)",
               "ref": " [1]", "none": "", "badpage": f" ({m.group(1)}, p. 999)"}[cite]
        return httpx.Response(200, json={"message": {"role": "assistant",
                                                     "content": f"Cheques issued but not presented{ref}."}})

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
