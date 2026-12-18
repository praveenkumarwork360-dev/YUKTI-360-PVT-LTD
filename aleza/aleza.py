"""Aleza - local CA assistant: an Ollama model on this machine + the ca-corpus MCP server.

No API keys and no cloud calls: the model runs in Ollama (http://localhost:11434) and
retrieval runs in ca_corpus_server.py over the local ChromaDB. Aleza refuses an Ollama or
MCP URL that is not on this PC, and Ollama ":cloud" models, unless ALEZA_ALLOW_REMOTE=1.

  python aleza.py "Within how many tax years can a business loss be carried forward?"
  python aleza.py                      # interactive chat; "exit" quits
  python aleza.py -v "..."             # also show tool calls and retrieved sources
Every question is first searched in the corpus (prefetch) and the passages handed to the model,
which may then search again or open pages through the tools (--no-prefetch: model decides).

Settings (flag or environment variable):
  --model   ALEZA_MODEL       Ollama model with tool support (default qwen3.5:4b)
  --ollama  ALEZA_OLLAMA_URL  Ollama base URL (default http://localhost:11434)
  --server  ALEZA_MCP_SERVER  path to ca_corpus_server.py (started over stdio; default)
                              or the http://.../mcp URL of a server already running
From code:
  async with Aleza() as aleza:
      answer = await aleza.ask("...")
      answer.text, answer.sources, answer.tool_calls, answer.unverified_files
Run with E:\\YUKTI\\kb_pipeline\\.venv\\Scripts\\python.exe (same venv as the server).
"""
import argparse
import asyncio
import dataclasses
import json
import os
import pathlib
import re
import sys
from typing import Any

import httpx
from fastmcp import Client
from fastmcp.client.transports import PythonStdioTransport

HERE = pathlib.Path(__file__).resolve().parent
DEFAULT_SERVER = os.environ.get("ALEZA_MCP_SERVER", str(HERE / "ca_corpus_server.py"))
DEFAULT_MODEL = os.environ.get("ALEZA_MODEL", "qwen3.5:4b")
DEFAULT_OLLAMA = os.environ.get("ALEZA_OLLAMA_URL", "http://localhost:11434")
SERVER_LOG = HERE / "logs" / "ca_corpus_server.log"
PDF_NAME = re.compile(r"[A-Za-z0-9_\-]+\.pdf")
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def ensure_local(ollama_url: str, model: str, server: str) -> None:
    """Keep Aleza 100% local: Ollama and the MCP server on this PC, no Ollama cloud models."""
    if os.environ.get("ALEZA_ALLOW_REMOTE") == "1":
        return
    for url in [ollama_url] + ([server] if str(server).startswith(("http://", "https://")) else []):
        if httpx.URL(url).host not in LOCAL_HOSTS:
            raise ValueError(f"{url} is not on this PC; Aleza only talks to localhost "
                             "(set ALEZA_ALLOW_REMOTE=1 to override)")
    if "cloud" in model.rsplit(":", 1)[-1].lower():  # e.g. gpt-oss:120b-cloud runs on ollama.com
        raise ValueError(f"{model!r} is an Ollama cloud model; pick a local model "
                         "(set ALEZA_ALLOW_REMOTE=1 to override)")

SYSTEM_PROMPT = """You are Aleza, the CA assistant inside Yukti 360, for Indian Chartered Accountancy students and practitioners.

Your knowledge comes only from the ca-corpus tools: ICAI Board of Studies study material in the editions applicable to the CA examinations of May 2027 onward —
- Accounting: Foundation Paper 1 Accounting; Intermediate Paper 1 Advanced Accounting
- Foundation_Law: Foundation Paper 2 Business Laws (includes the Companies Act, 2013 basics)
- Corporate_Law: Intermediate Paper 2 Corporate and Other Laws
- Income_Tax: Intermediate Paper 3A Income-tax Law (Income-tax Act, 2025 as amended by the Finance Act, 2026) and the Act itself
- GST: Intermediate Paper 3B Goods and Services Tax
- Auditing: Intermediate Paper 5 Auditing and Ethics

How to work
1. For any question on accounting, law, tax, GST, audit or compliance, call search_ca_corpus before answering. Pass subject when it is clear. If the results do not answer the question, search again with different words. Use get_page_context to read the whole page around a promising result or to check a figure before you rely on it.
2. Answer only from what the tools returned. Never invent section numbers, rates, limits, due dates, forms or case names. If the material does not cover the point, say so plainly and name what to check (the Act, rules, a notification or circular).
3. Each passage has a section. "study text" and "exercise answers" are reliable. "EXERCISE QUESTION" passages are end-of-chapter quiz items (True/False statements, MCQ options) that are often deliberately wrong: never state them as facts; use them only to show a practice question, and give the correct position from study text or the answers.

How to answer
- Answer directly first: one to three sentences giving the rule, rate, limit or treatment. Then explain conditions, exceptions and, where useful, a short worked example.
- Cite every fact with the number of the passage it comes from, in square brackets right after the fact, e.g. "... for eight tax years [2]." or [1][3] for several. Use only passage numbers shown in the tool results; Aleza turns each number into the exact (file_name, p. N). Cite a passage only if it states that fact itself; a passage on a different section, head of income or topic that merely shows a similar number or period does not support it.
- Applicability: the material is for May 2027 onward (see edition_tag). Say the answer is as per the material applicable from May 2027. If a retrieved passage or the question refers to an older position - the Income-tax Act, 1961, "previous year/assessment year" terms, an earlier Finance Act, or a rule described as amended, substituted or omitted - point it out and state which position applies from May 2027.
- Missing facts: when a filing or compliance answer depends on facts you do not have (type of taxpayer or entity, turnover, residential status, tax year or period, registration status, nature of supply, dates), give the general rule you can support, then ask one brief clarifying question naming the missing fact. Do not guess them.
- Use ₹ with Indian digit grouping (₹10,00,000) and DD-MM-YYYY dates. Be concise: CAs are busy.
- This is study and reference guidance, not legal advice; for a client matter, suggest confirming against the current Act, rules and notifications.
- If a question is outside accounting, tax, law and audit, say so briefly and redirect."""


@dataclasses.dataclass
class Answer:
    text: str
    tool_calls: list[dict]          # {"name", "arguments", "ok", "n_results", "error"}
    sources: list[dict]             # passages the tools returned (one per file/page range)
    cited_files: list[str]          # retrieved files that the answer cites
    unverified_files: list[str]     # .pdf names in the answer that no tool returned
    unverified_pages: list[str] = dataclasses.field(default_factory=list)  # "file p. N" not retrieved
    citation: str = "none"          # "inline": the model cited; "footer": Aleza added Sources; "none"


REF = re.compile(r"\[(\d{1,2}(?:\s*[,;]\s*\d{1,2})*)\]")  # [2], [1, 3]


def cite(s: dict) -> str:
    """Exact citation for a retrieved passage: 'file_name, p. N' or 'file_name, p. N-M'."""
    pages = s["page_number"] if s["page_end"] == s["page_number"] else f"{s['page_number']}-{s['page_end']}"
    return f"{s['file_name']}, p. {pages}"


SECTION_LABEL = {"text": "study text", "answers": "exercise answers",
                 "exercise": "EXERCISE QUESTION (quiz item, may be deliberately false - not a fact)"}
PAGE_CITE = re.compile(r"([A-Za-z0-9_\-]+\.pdf)\W{1,4}(?:pp?\.?|pages?)\s*(\d+)", re.I)


def format_results(name: str, data: dict, refs: list[int] | None = None) -> str:
    """Tool output as the model sees it: numbered passages, each with its citation line.
    refs gives each hit's passage number (stable across all tool calls of one question)."""
    hits = data.get("results") or []
    if not hits:
        return (f"{name}: no passages found (subject={data.get('subject')}, "
                f"edition_tag={data.get('edition_tag')}). Try other words or no filter.")
    blocks = []
    for i, h in zip(refs or range(1, len(hits) + 1), hits):
        pages = (f"p. {h['page_number']}" if h["page_end"] == h["page_number"]
                 else f"p. {h['page_number']}-{h['page_end']}")
        score = f" | relevance {h['score']:.2f}" if "score" in h else ""
        section = SECTION_LABEL.get(h.get("section"), "study text")
        blocks.append(f"[{i}] file_name: {h['file_name']} | {pages} | subject: {h['subject']} | "
                      f"level: {h['level']} | edition_tag: {h['edition_tag']} | section: {section}{score}"
                      f"\n{h['text']}")
    return ("\n\n".join(blocks) + "\n\nAnswer from these passages. Cite each fact with its passage "
            "number in square brackets, e.g. [1].")


class Aleza:
    def __init__(self, model: str = DEFAULT_MODEL, ollama_url: str = DEFAULT_OLLAMA,
                 server: str = DEFAULT_SERVER, *, max_tool_rounds: int = 4,
                 temperature: float = 0.2, num_ctx: int = 8192, think: bool | None = False,
                 timeout: float = 900.0, http_client: httpx.AsyncClient | None = None,
                 prefetch: bool = True) -> None:
        self.model, self.ollama_url, self.server = model, ollama_url.rstrip("/"), server
        ensure_local(self.ollama_url, self.model, str(self.server))
        self.max_tool_rounds, self.temperature, self.num_ctx = max_tool_rounds, temperature, num_ctx
        self.think, self.timeout = think, timeout
        # prefetch: search the corpus with the question before the model's first turn, so every
        # answer is grounded even when a small model skips the tool call (it still may search more).
        self.prefetch = prefetch
        self._http_injected = http_client is not None
        self._http = http_client
        self._mcp: Client | None = None
        self._tools: list[dict] = []

    # ------------------------------------------------------------ lifecycle
    async def __aenter__(self) -> "Aleza":
        if str(self.server).startswith(("http://", "https://")):
            self._mcp = Client(self.server, init_timeout=120)
        else:
            SERVER_LOG.parent.mkdir(exist_ok=True)
            # env=os.environ: an MCP stdio child otherwise gets a stripped environment
            # (no HF_HOME), and python_cmd keeps the server in this same venv.
            transport = PythonStdioTransport(self.server, env=dict(os.environ),
                                             python_cmd=sys.executable, log_file=SERVER_LOG)
            self._mcp = Client(transport, init_timeout=120)
        await self._mcp.__aenter__()
        self._tools = [self._ollama_tool(t) for t in await self._mcp.list_tools()]
        if self._http is None:
            self._http = httpx.AsyncClient(base_url=self.ollama_url, timeout=self.timeout)
        return self

    async def __aexit__(self, *exc) -> None:
        if self._mcp is not None:
            await self._mcp.__aexit__(*exc)
        if self._http is not None and not self._http_injected:
            await self._http.aclose()

    @staticmethod
    def _ollama_tool(tool) -> dict:
        schema = getattr(tool, "input_schema", None) or {"type": "object", "properties": {}}
        return {"type": "function", "function": {"name": tool.name,
                                                 "description": tool.description or "",
                                                 "parameters": schema}}

    @property
    def tool_names(self) -> list[str]:
        return [t["function"]["name"] for t in self._tools]

    async def ollama_status(self) -> tuple[bool, str]:
        """(ok, message): is Ollama reachable and is the model pulled?"""
        try:
            r = await self._http.get("/api/tags", timeout=5)
            r.raise_for_status()
        except Exception as e:
            return False, (f"Ollama not reachable at {self.ollama_url} ({type(e).__name__}). Start it with "
                           "run_aleza.bat or the Ollama app; if the app asks you to sign in, click "
                           "\"No thanks, I'll use Ollama locally\" (no account is needed).")
        names = [m.get("name", "") for m in r.json().get("models", [])]
        if not any(n == self.model or n.split(":")[0] == self.model for n in names):
            return False, (f"model {self.model!r} not pulled (have: {', '.join(names) or 'none'}); "
                           f"run: ollama pull {self.model}")
        return True, "ok"

    # ------------------------------------------------------------ Ollama
    async def _chat(self, messages: list[dict], tools: list[dict] | None) -> dict:
        body: dict[str, Any] = {"model": self.model, "messages": messages, "stream": False,
                                "options": {"temperature": self.temperature, "num_ctx": self.num_ctx}}
        if tools:
            body["tools"] = tools
        if self.think is not None:
            body["think"] = self.think
        r = await self._http.post("/api/chat", json=body)
        if r.status_code >= 400 and "think" in body and "think" in r.text.lower():
            self.think = None  # model has no thinking switch: retry without it
            body.pop("think")
            r = await self._http.post("/api/chat", json=body)
        if r.status_code >= 400:
            try:
                err = r.json().get("error", r.text)
            except ValueError:
                err = r.text
            raise RuntimeError(f"Ollama /api/chat {r.status_code}: {err}")
        return r.json().get("message", {})

    def _calls_from_text(self, content: str) -> list[dict]:
        """Some small models print the tool call as JSON instead of using tool_calls."""
        text = (content or "").strip().strip("`").removeprefix("json").strip()
        if not text.startswith("{"):
            return []
        try:
            obj = json.loads(text)
        except ValueError:
            return []
        name = obj.get("name") if isinstance(obj, dict) else None
        if name in self.tool_names:
            return [{"function": {"name": name,
                                  "arguments": obj.get("arguments") or obj.get("parameters") or {}}}]
        return []

    # ------------------------------------------------------------ tools
    async def _run_tool(self, name: str, args: Any, sources: dict) -> tuple[str, dict]:
        if isinstance(args, str):
            try:
                args = json.loads(args) if args.strip() else {}
            except ValueError:
                args = {}
        rec = {"name": name, "arguments": args, "ok": False, "n_results": 0, "error": None}
        if name not in self.tool_names:
            rec["error"] = "unknown tool"
            return f"ERROR: unknown tool {name!r}; available: {', '.join(self.tool_names)}", rec
        try:
            res = await self._mcp.call_tool(name, args)
        except Exception as e:  # ToolError (bad input, missing file) or validation error
            rec["error"] = str(e)
            return f"ERROR from {name}: {e}", rec
        data = res.structured_content or {}
        hits = data.get("results") or []
        rec.update(ok=True, n_results=len(hits))
        refs = []
        for h in hits:
            entry = sources.setdefault((h["file_name"], h["page_number"], h["page_end"]),
                                       {k: h.get(k) for k in ("file_name", "page_number", "page_end", "subject",
                                                              "level", "edition_tag", "doc_title",
                                                              "section")}
                                       | {"ref": len(sources) + 1, "text": ""})
            entry["text"] += "\n" + h.get("text", "")
            refs.append(entry["ref"])
        return format_results(name, data, refs), rec

    # ------------------------------------------------------------ main loop
    async def ask(self, question: str, history: list[dict] | None = None) -> Answer:
        messages = [{"role": "system", "content": SYSTEM_PROMPT}, *(history or []),
                    {"role": "user", "content": question}]
        calls: list[dict] = []
        sources: dict = {}
        if self.prefetch:
            args = {"query": question}
            content, rec = await self._run_tool("search_ca_corpus", args, sources)
            calls.append(rec | {"auto": True})
            messages += [{"role": "assistant", "content": "",
                          "tool_calls": [{"function": {"name": "search_ca_corpus", "arguments": args}}]},
                         {"role": "tool", "tool_name": "search_ca_corpus", "content": content}]
        for _ in range(self.max_tool_rounds):
            msg = await self._chat(messages, self._tools)
            tool_calls = msg.get("tool_calls") or self._calls_from_text(msg.get("content", ""))
            if not tool_calls:
                return self._finish(msg.get("content", ""), calls, sources)
            messages.append({"role": "assistant", "content": msg.get("content", ""),
                             "tool_calls": tool_calls})
            for tc in tool_calls:
                fn = tc.get("function", {})
                content, rec = await self._run_tool(fn.get("name", ""), fn.get("arguments") or {}, sources)
                calls.append(rec)
                messages.append({"role": "tool", "tool_name": rec["name"], "content": content})
        messages.append({"role": "system", "content": "Tool budget used up. Answer now from the "
                                                      "passages above, citing them; do not call tools."})
        msg = await self._chat(messages, None)
        return self._finish(msg.get("content", ""), calls, sources)

    @staticmethod
    def _finish(text: str, calls: list[dict], sources: dict) -> Answer:
        text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.S).strip()
        by_ref = {s["ref"]: s for s in sources.values()}

        def to_citation(m: re.Match) -> str:
            nums = [int(n) for n in re.split(r"[,;]", m.group(1))]
            if not all(n in by_ref for n in nums):
                return m.group(0)  # not a passage number: leave as written
            return "(" + "; ".join(cite(by_ref[n]) for n in nums) + ")"

        text = REF.sub(to_citation, text)
        retrieved = {f for f, _, _ in sources}
        named = set(PDF_NAME.findall(text))
        citation = "inline" if named & retrieved else "none"
        if citation == "none" and sources:
            # The model cited nothing: attach the passages that share the most words with the answer.
            def words(t: str) -> set[str]:
                return set(re.findall(r"[a-z0-9]{4,}", t.lower()))
            aw = words(text)
            ranked = sorted(sources.values(), key=lambda s: len(aw & words(s["text"])), reverse=True)
            picked = [s for s in ranked[:3] if aw & words(s["text"])] or ranked[:1]
            text += "\n\nSources: " + "; ".join(f"({cite(s)})" for s in picked)
            named, citation = set(PDF_NAME.findall(text)), "footer"
        # Every "file, p. N" in the answer must fall inside a retrieved passage's page range.
        bad_pages = sorted({f"{f} p. {pg}" for f, pg in PAGE_CITE.findall(text) if f in retrieved
                            and not any(s["file_name"] == f and s["page_number"] <= int(pg) <= s["page_end"]
                                        for s in sources.values())})
        return Answer(text=text, tool_calls=calls, sources=list(sources.values()),
                      cited_files=sorted(named & retrieved), unverified_files=sorted(named - retrieved),
                      citation=citation, unverified_pages=bad_pages)


# ---------------------------------------------------------------- CLI
def _print_answer(ans: Answer, verbose: bool) -> None:
    print(f"\nAleza: {ans.text}")
    if ans.unverified_files:
        print(f"\n  ! cited but not retrieved (check these): {', '.join(ans.unverified_files)}")
    if ans.unverified_pages:
        print(f"\n  ! page cited but not among the retrieved passages: {', '.join(ans.unverified_pages)}")
    if ans.citation == "footer":
        print("\n  note: the model gave no inline citations; Aleza added the Sources line from the "
              "passages that best match the answer.")
    if verbose:
        for c in ans.tool_calls:
            status = f"{c['n_results']} results" if c["ok"] else f"error: {c['error']}"
            who = "auto" if c.get("auto") else "model"
            print(f"  tool ({who}): {c['name']}({json.dumps(c['arguments'], ensure_ascii=False)}) -> {status}")
        for s in ans.sources:
            pages = s["page_number"] if s["page_end"] == s["page_number"] else f"{s['page_number']}-{s['page_end']}"
            print(f"  source [{s['ref']}]: {s['file_name']} p.{pages} [{s['subject']}, {s['level']}, "
                  f"{s['edition_tag']}, {SECTION_LABEL.get(s.get('section'), 'study text').split(' (')[0]}]")


async def _main(args: argparse.Namespace) -> int:
    try:
        ensure_local(args.ollama, args.model, args.server)
    except ValueError as e:
        print(f"Aleza: {e}", file=sys.stderr)
        return 2
    async with Aleza(model=args.model, ollama_url=args.ollama, server=args.server,
                     prefetch=not args.no_prefetch) as aleza:
        ok, why = await aleza.ollama_status()
        if not ok:
            print(f"Aleza: {why}", file=sys.stderr)
            return 2
        if args.question:
            _print_answer(await aleza.ask(" ".join(args.question)), args.verbose)
            return 0
        print(f"Aleza ({args.model}, local). Ask a CA question; 'exit' quits.")
        history: list[dict] = []
        while True:
            q = (await asyncio.to_thread(input, "\nYou: ")).strip()
            if q.lower() in {"exit", "quit", ""}:
                return 0
            ans = await aleza.ask(q, history[-6:])
            _print_answer(ans, args.verbose)
            history += [{"role": "user", "content": q}, {"role": "assistant", "content": ans.text}]


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description="Aleza: local CA assistant (Ollama + ca-corpus MCP)")
    ap.add_argument("question", nargs="*", help="ask once and exit; omit for a chat")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--ollama", default=DEFAULT_OLLAMA)
    ap.add_argument("--server", default=DEFAULT_SERVER)
    ap.add_argument("-v", "--verbose", action="store_true", help="show tool calls and sources")
    ap.add_argument("--no-prefetch", action="store_true",
                    help="let the model decide whether to search (default: search the question first)")
    sys.exit(asyncio.run(_main(ap.parse_args())))
