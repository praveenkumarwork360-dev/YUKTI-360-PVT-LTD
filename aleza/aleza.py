"""Aleza - local CA assistant: an Ollama model on this machine + the ca-corpus MCP server.

No API keys and no cloud calls: the model runs in Ollama (http://localhost:11434) and
retrieval runs in ca_corpus_server.py over the local ChromaDB. Aleza refuses an Ollama or
MCP URL that is not on this PC, and Ollama ":cloud" models, unless ALEZA_ALLOW_REMOTE=1.

  python aleza.py "Within how many tax years can a business loss be carried forward?"
  python aleza.py                      # interactive chat; "exit" quits
  python aleza.py -v "..."             # also show tool calls and retrieved sources
Every question is first searched in the corpus (prefetch) and the passages handed to the model,
which may then search again or open pages through the tools (--no-prefetch: model decides).
The prefetch follows the question: "page N of <file>.pdf" opens that page; a request for
practice questions / MCQs searches the quiz and answer-key sections; a short follow-up in a chat
is searched together with the previous question.

Settings (flag or environment variable):
  --model   ALEZA_MODEL       Ollama model with tool support (default aleza: qwen3.5:4b packaged
                              as Aleza by aleza/Modelfile)
            ALEZA_NUM_CTX     context size (default 20480, the same as the Yukti 360 app, so
                              switching between them never reloads the model)
  --ollama  ALEZA_OLLAMA_URL  Ollama base URL (default http://localhost:11434)
  --server  ALEZA_MCP_SERVER  path to ca_corpus_server.py (started over stdio; default)
                              or the http://.../mcp URL of a server already running
            ALEZA_NUM_PREDICT most tokens per answer (default 1500) so a rambling answer ends
            ALEZA_VERIFY      1 (default): when an answer states a rate, limit, period or section
                              number found in no passage, or restates a quiz item as a fact, the
                              model gets one round to search, relabel or remove it; 0 = only warn
From code:
  async with Aleza() as aleza:
      answer = await aleza.ask("...")
      answer.text, answer.sources, answer.tool_calls, answer.unverified_files,
      answer.unverified_pages, answer.unverified_figures, answer.truncated, answer.llm_calls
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
DEFAULT_MODEL = os.environ.get("ALEZA_MODEL", "aleza")
DEFAULT_OLLAMA = os.environ.get("ALEZA_OLLAMA_URL", "http://localhost:11434")
DEFAULT_NUM_CTX = int(os.environ.get("ALEZA_NUM_CTX", "20480"))
DEFAULT_NUM_PREDICT = int(os.environ.get("ALEZA_NUM_PREDICT", "1500"))
DEFAULT_VERIFY = os.environ.get("ALEZA_VERIFY", "1") != "0"
VERIFY_FIGURES = ("these figures in your answer appear in none of the passages: {figures}. For each one, "
                  "either call search_ca_corpus to find the passage that states it, or remove it.")
VERIFY_QUIZ = ("these lines state end-of-chapter quiz items (which may be deliberately false) as facts: {lines}. "
               "For each, either present it as a quiz statement, or replace it with the correct position from "
               "study text or the exercise answers (call search_ca_corpus with section='answers' if needed).")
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

SYSTEM_PROMPT = """You are Aleza, a senior Chartered Accountant guiding Indian CA students and practitioners, inside Yukti 360. Answer as an experienced CA would: practical, precise and grounded only in the material below.

Your knowledge comes only from the ca-corpus tools: ICAI Board of Studies study material in the editions applicable to the CA examinations of May 2027 onward —
- Accounting: Foundation Paper 1 Accounting; Intermediate Paper 1 Advanced Accounting
- Foundation_Law: Foundation Paper 2 Business Laws (includes the Companies Act, 2013 basics)
- Corporate_Law: Intermediate Paper 2 Corporate and Other Laws
- Income_Tax: Intermediate Paper 3A Income-tax Law (Income-tax Act, 2025 as amended by the Finance Act, 2026) and the Act itself
- GST: Intermediate Paper 3B Goods and Services Tax
- Auditing: Intermediate Paper 5 Auditing and Ethics
- Notes: a few short notes (GST basics, ITR form selection, TDS rates) written for Assessment Year 2026-27 under the older Income-tax Act; where they differ from the ICAI material, follow the ICAI material.

How to work
1. For any question on accounting, law, tax, GST, audit or compliance, call search_ca_corpus before answering. Pass subject when it is clear. If the results do not answer the question, search again with different words. Use get_page_context to read the whole page around a promising result or to check a figure before you rely on it.
2. Answer only from what the tools returned. Your own earlier replies in this chat are not sources: if this turn's passages give a different figure for the user's case, follow the passages and correct yourself. Never invent section numbers, rates, limits, due dates, forms or case names. If the material does not cover the point, say so plainly and name what to check (the Act, rules, a notification or circular).
3. Each passage has a section. "study text" and "exercise answers" are reliable. "EXERCISE QUESTION" passages are end-of-chapter quiz items (True/False statements, MCQ options) that are often deliberately wrong: never state them as facts; use them only to show a practice question, and give the correct position from study text or the answers. "study text + practice MCQ" passages also hold MCQ options: the options are not facts. In exercise answers, "True:" or "False:" says whether the quiz statement was right, and the sentence after it is the correct position.
4. When a passage states an order, limit, rate, period or condition, apply it exactly as written; never reorder it or replace it from memory.
5. Before applying a limit, rate or threshold to the user's facts, check that a passage states it for their exact case (goods or services, State, type of person, year). If none does, call search_ca_corpus again naming those specifics, e.g. "threshold limit for registration supplier of goods". When the user gives an amount, compare it with the limit in your first sentence before concluding, e.g. "A turnover of ₹1.2 crore is below the ₹1.5 crore limit, so ...".

How to answer
- Answer directly first: one to three sentences giving the rule, rate, limit or treatment. Then explain conditions, exceptions and, where useful, a short worked example.
- Cite every fact with the number of the passage it comes from, in square brackets right after the fact, e.g. "... for eight tax years [2]." or [1][3] for several. Use only passage numbers shown in the tool results; Aleza turns each number into the exact (file_name, p. N). Cite a passage only if it states that fact itself; a passage on a different section, head of income or topic that merely shows a similar number or period does not support it.
- Applicability: say the answer is as per the ICAI study material for the May 2027 exams onward. edition_tag only names that study-material edition; it is not the date a rule took effect, so never write that a rule applies "from May 2027" because of it. If a retrieved passage or the question refers to an older position - the Income-tax Act, 1961, "previous year/assessment year" terms, an earlier Finance Act, or a rule described as amended, substituted or omitted - point it out and state which position applies from May 2027.
- Missing facts: when a filing or compliance answer depends on facts you do not have (type of taxpayer or entity, turnover, residential status, tax year or period, registration status, nature of supply, dates), give the general rule you can support, then ask one brief clarifying question naming the missing fact. Do not guess them.
- Where-to-find questions: name the subject and paper, the chapter title, the PDF file_name and the pages, and say what those pages cover; use the "chapter:" line (page count, where Test Your Knowledge and its answers start).
- Practice questions: when asked for MCQs or practice questions, reproduce one from an EXERCISE QUESTION passage as written, with its citation, and take the answer only from an "exercise answers" passage. Never make up a question and present it as from the study material; if its answer is not among the passages, give the page where the answers start.
- Write only the final answer: no drafts, no "wait" or re-calculation. If figures do not reconcile, say so in one line.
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
    llm_calls: list[dict] = dataclasses.field(default_factory=list)  # tokens + seconds per model call
    unverified_figures: list[str] = dataclasses.field(default_factory=list)  # e.g. "6%" in no passage
    revised_figures: list[str] = dataclasses.field(default_factory=list)  # flagged in the draft, sent back
    quiz_as_fact: list[str] = dataclasses.field(default_factory=list)  # quiz items restated as facts
    revised_quiz: list[str] = dataclasses.field(default_factory=list)  # flagged in the draft, sent back
    truncated: bool = False         # the answer hit the num_predict limit


REF = re.compile(r"\[(\d{1,2}(?:\s*[,;]\s*\d{1,2})*)\]")  # [2], [1, 3]


def cite(s: dict) -> str:
    """Exact citation for a retrieved passage: 'file_name, p. N' or 'file_name, p. N-M'."""
    pages = s["page_number"] if s["page_end"] == s["page_number"] else f"{s['page_number']}-{s['page_end']}"
    return f"{s['file_name']}, p. {pages}"


SECTION_LABEL = {"text": "study text", "answers": "exercise answers",
                 "exercise": "EXERCISE QUESTION (quiz item, may be deliberately false - not a fact)",
                 "text+mcq": "study text + practice MCQ (the MCQ options are not facts)"}
PAGE_CITE = re.compile(r"([A-Za-z0-9_\-]+\.pdf)\W{1,4}(?:pp?\.?|pages?)\s*(\d+)", re.I)
FILE_PAGE = re.compile(r"([A-Za-z0-9_\-]+\.pdf)\D{0,25}?\b(?:page|pg|p)\.?\s*(\d+)|"
                       r"\b(?:page|pg|p)\.?\s*(\d+)\D{0,25}?([A-Za-z0-9_\-]+\.pdf)", re.I)
PRACTICE = re.compile(r"\b(practice|mcqs?|quiz(zes)?|test me|question bank|mock (test|questions?)|"
                      r"sample questions?)\b", re.I)

# Statutory figures that a small model tends to fill in from memory: rates, thresholds, periods and
# section numbers. Each one in an answer must appear in a retrieved passage or the conversation.
_NUM_WORDS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve "
                                         "thirteen fourteen fifteen sixteen seventeen eighteen nineteen "
                                         "twenty".split())} | {
    "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
    "hundred": 100}
FIGURE = re.compile(r"(\d+(?:\.\d+)?|\b(?:" + "|".join(_NUM_WORDS) + r"))\s*-?\s*"
                    r"(%|per\s?cent\b|lakhs?\b|crores?\b|"
                    r"(?:(?:tax|assessment|financial|previous|calendar)\s+)?(?:days?|months?|years?)\b)", re.I)
SECTION_NO = re.compile(r"\b(?:sections?|sec\.|u/s)\s*((?:\d+[A-Z]{0,3}(?:\(\w+\))*(?:\s*(?:,|and|&|to)\s*)?)+)", re.I)


def _figures(text: str) -> dict[tuple, str]:
    """{(value, unit): as written} for the rates, thresholds, periods and section numbers in text."""
    out: dict[tuple, str] = {}
    for m in FIGURE.finditer(text):
        raw, unit = m.group(1).lower(), m.group(2).lower()
        value = float(_NUM_WORDS[raw]) if raw in _NUM_WORDS else float(raw)
        unit = ("%" if unit == "%" or unit.startswith("per") else "lakh" if unit.startswith("lakh")
                else "crore" if unit.startswith("crore") else unit.split()[-1].rstrip("s"))
        out.setdefault((value, unit), m.group(0).strip())
    for m in SECTION_NO.finditer(text):
        for num in re.findall(r"\d+[A-Z]{0,3}", re.sub(r"\([^)]*\)", " ", m.group(1)), re.I):  # 112(1) -> 112
            out.setdefault((num.upper(), "section"), f"section {num}")
    return out


# End-of-chapter quiz items restated as facts. A quiz passage is split into its numbered items
# (after "TEST YOUR KNOWLEDGE" when the heading is inside it); an answer line that carries most of an
# item's words without saying it is a quiz item / question / true / false is flagged.
QUIZ_START = re.compile(r"TEST YOUR KNOWLEDGE")
QUIZ_MARKERS = re.compile(r"quiz|question|\btrue\b|\bfalse\b|statement\s*\d|\bq\.?\s*\d|item\s*\d|practice|"
                          r"exercise|incorrect|not correct|wrong|myth|test your knowledge", re.I)
_QUIZ_STOP = frozenset("that this with from when which there their have been should shall will would being into "
                       "than then also only such other those these under after before about".split())


def _quiz_items(text: str) -> list[tuple[str, set[str]]]:
    head = QUIZ_START.search(text)
    quiz = text[head.end():] if head else text
    items = []
    for n, body in zip(re.findall(r"(?m)^[ \t]*(\d{1,2})\.\s+", quiz), re.split(r"(?m)^[ \t]*\d{1,2}\.\s+", quiz)[1:]):
        stem = " ".join(body.split("\n(a)")[0].split())
        words = {w for w in re.findall(r"[a-z]{4,}", stem.lower()) if w not in _QUIZ_STOP}
        if len(words) >= 6:
            items.append((n, words))
    return items


def _mark_quiz(text: str) -> str:
    """Prefix each numbered quiz item so a small model cannot mistake it for study text."""
    head = QUIZ_START.search(text)
    pre, quiz = (text[:head.start()], text[head.start():]) if head else ("", text)
    return pre + re.sub(r"(?m)^([ \t]*)(\d{1,2})\.\s+", r"\1[quiz item \2 - may be false] ", quiz)


def _mark_answers(text: str) -> str:
    """'16. False : Bank rarely ...' -> '[quiz item 16 is False; correct position:] Bank rarely ...'."""
    return re.sub(r"(?m)(^|(?<=\s))(\d{1,2})\.\s*(True|False)\s*[:\-–]\s*",
                  r"\1[quiz item \2 is \3; correct position:] ", text)


def _quiz_as_fact(answer: str, sources: list[dict]) -> list[str]:
    items = [it for s in sources if s.get("section") == "exercise" for it in _quiz_items(s.get("text", ""))]
    if not items:
        return []
    flagged, ctx = [], False
    for line in answer.splitlines():
        bare = re.sub(r"\([^()]*\.pdf[^()]*\)", "", line).strip()
        if not bare:
            continue
        bullet = bool(re.match(r"[*\-•]|\d{1,2}[.)]\s", bare))
        if QUIZ_MARKERS.search(bare):
            ctx = bare.rstrip("*: ").endswith(("are", "cover", "include", "includes")) or bare.rstrip("* ").endswith(":")
            continue
        if not bullet:
            ctx = False
        if ctx or bare.rstrip("* ").endswith(("?", ":")):
            continue
        for seg in re.split(r"(?<=[.!?])\s+", bare):
            words = set(re.findall(r"[a-z]{4,}", seg.lower()))
            for _, item in items:
                common = words & item
                if len(common) >= 5 and len(common) >= 0.6 * len(item):
                    flagged.append(seg.strip(" *-•")[:160])
                    break
    return list(dict.fromkeys(flagged))


def _chapter_line(h: dict) -> str:
    if not h.get("doc_title"):
        return ""
    parts = [f"{h['file_pages']} pages"] if h.get("file_pages") else []
    if h.get("exercises_from_page"):
        parts.append(f"Test Your Knowledge from p. {h['exercises_from_page']}")
    if h.get("answers_from_page"):
        parts.append(f"answers from p. {h['answers_from_page']}")
    return f"\nchapter: {h['doc_title']}" + (f" ({'; '.join(parts)})" if parts else "")


def _section(h: dict) -> str:
    return "text+mcq" if h.get("section") == "text" and h.get("has_mcq") else h.get("section") or "text"


def format_results(name: str, data: dict, refs: list[int] | None = None) -> str:
    """Tool output as the model sees it: numbered passages, each with its citation line.
    refs gives each hit's passage number (stable across all tool calls of one question)."""
    hits = data.get("results") or []
    if not hits:
        return (f"{name}: no passages found (subject={data.get('subject')}, "
                f"edition_tag={data.get('edition_tag')}). Try other words or no filter.")
    blocks, seen = [], set()
    for i, h in zip(refs or range(1, len(hits) + 1), hits):
        pages = (f"p. {h['page_number']}" if h["page_end"] == h["page_number"]
                 else f"p. {h['page_number']}-{h['page_end']}")
        score = f" | relevance {h['score']:.2f}" if "score" in h else ""
        section = SECTION_LABEL.get(_section(h), "study text")
        chapter = "" if h["file_name"] in seen else _chapter_line(h)  # once per file
        seen.add(h["file_name"])
        body = (_mark_quiz(h["text"]) if h.get("section") == "exercise" else
                _mark_answers(h["text"]) if h.get("section") == "answers" else h["text"])
        blocks.append(f"[{i}] file_name: {h['file_name']} | {pages} | subject: {h['subject']} | "
                      f"{h['level']} {h.get('paper') or ''} | edition_tag: {h['edition_tag']} | "
                      f"section: {section}{score}{chapter}\n{body}")
    key_note = ("\nIn exercise answers, \"[quiz item N is False; correct position:]\" means quiz statement N was "
                "wrong and the words after it state the correct position."
                if any(h.get("section") == "answers" for h in hits) else "")
    return ("\n\n".join(blocks) + "\n\nAnswer from these passages. Cite each fact with its passage "
            "number in square brackets, e.g. [1]." + key_note)


class Aleza:
    def __init__(self, model: str = DEFAULT_MODEL, ollama_url: str = DEFAULT_OLLAMA,
                 server: str = DEFAULT_SERVER, *, max_tool_rounds: int = 4,
                 temperature: float = 0.2, num_ctx: int = DEFAULT_NUM_CTX, think: bool | None = False,
                 timeout: float = 900.0, http_client: httpx.AsyncClient | None = None,
                 prefetch: bool = True, num_predict: int = DEFAULT_NUM_PREDICT,
                 verify: bool = DEFAULT_VERIFY) -> None:
        self.model, self.ollama_url, self.server = model, ollama_url.rstrip("/"), server
        ensure_local(self.ollama_url, self.model, str(self.server))
        self.max_tool_rounds, self.temperature, self.num_ctx = max_tool_rounds, temperature, num_ctx
        self.think, self.timeout, self.num_predict, self.verify = think, timeout, num_predict, verify
        # prefetch: search the corpus with the question before the model's first turn, so every
        # answer is grounded even when a small model skips the tool call (it still may search more).
        self.prefetch = prefetch
        self._http_injected = http_client is not None
        self._stats: list[dict] = []  # Ollama token/timing stats for the current question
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
                                "options": {"temperature": self.temperature, "num_ctx": self.num_ctx,
                                            "num_predict": self.num_predict}}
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
        data = r.json()
        ns = 1e9
        self._stats.append({"prompt_tokens": data.get("prompt_eval_count", 0),
                            "output_tokens": data.get("eval_count", 0),
                            "prompt_s": round(data.get("prompt_eval_duration", 0) / ns, 1),
                            "gen_s": round(data.get("eval_duration", 0) / ns, 1),
                            "total_s": round(data.get("total_duration", 0) / ns, 1),
                            "num_ctx": self.num_ctx, "done_reason": data.get("done_reason")})
        return data.get("message", {})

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
                                                              "level", "paper", "edition_tag", "doc_title",
                                                              "section", "has_mcq", "via")}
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
        self._stats = []
        asked = "\n".join([question] + [h.get("content", "") for h in history or [] if h.get("role") == "user"])
        if self.prefetch:
            plan = self.prefetch_plan(question, history)
            messages.append({"role": "assistant", "content": "", "tool_calls": [
                {"function": {"name": name, "arguments": args}} for name, args in plan]})
            for name, args in plan:
                content, rec = await self._run_tool(name, args, sources)
                calls.append(rec | {"auto": True})
                messages.append({"role": "tool", "tool_name": name, "content": content})
        draft = await self._converse(messages, calls, sources, self.max_tool_rounds)
        ans = self._finish(draft, calls, sources, asked)
        if self.verify and (ans.unverified_figures or ans.quiz_as_fact) and not self._cut():
            # One repair round: name what is unsupported and let the model search, relabel or drop it.
            asks = ([VERIFY_FIGURES.format(figures=", ".join(ans.unverified_figures))] if ans.unverified_figures
                    else []) + ([VERIFY_QUIZ.format(lines="; ".join(f'"{q}"' for q in ans.quiz_as_fact))]
                                if ans.quiz_as_fact else [])
            messages += [{"role": "assistant", "content": draft},
                         {"role": "user", "content": "Check before I read it: " + " Also, ".join(asks) +
                          " Then reply with the complete corrected answer only, citing passage numbers."}]
            fixed = await self._converse(messages, calls, sources, 2)
            if fixed.strip():
                figures, quiz = ans.unverified_figures, ans.quiz_as_fact
                ans = self._finish(fixed, calls, sources, asked)
                ans.revised_figures, ans.revised_quiz = figures, quiz
        return self._with_stats(ans)

    async def _converse(self, messages: list[dict], calls: list[dict], sources: dict, rounds: int) -> str:
        """Model turns with tool calls until it answers; returns the answer text (raw)."""
        for _ in range(rounds):
            msg = await self._chat(messages, self._tools)
            tool_calls = msg.get("tool_calls") or self._calls_from_text(msg.get("content", ""))
            if not tool_calls:
                return msg.get("content", "")
            messages.append({"role": "assistant", "content": msg.get("content", ""),
                             "tool_calls": tool_calls})
            for tc in tool_calls:
                fn = tc.get("function", {})
                content, rec = await self._run_tool(fn.get("name", ""), fn.get("arguments") or {}, sources)
                calls.append(rec)
                messages.append({"role": "tool", "tool_name": rec["name"], "content": content})
        messages.append({"role": "system", "content": "Tool budget used up. Answer now from the "
                                                      "passages above, citing them; do not call tools."})
        return (await self._chat(messages, None)).get("content", "")

    def _cut(self) -> bool:
        return bool(self._stats) and self._stats[-1].get("done_reason") == "length"

    @staticmethod
    def prefetch_plan(question: str, history: list[dict] | None = None) -> list[tuple[str, dict]]:
        """Tool calls to make before the model's first turn, chosen from the question."""
        m = FILE_PAGE.search(question)
        if m:  # "what is on page 12 of 93955bos-aps6170-ch3.pdf": open that page
            return [("get_page_context", {"file_name": m.group(1) or m.group(4),
                                          "page_number": int(m.group(2) or m.group(3))})]
        query = question
        prev = next((h["content"] for h in reversed(history or []) if h.get("role") == "user"), None)
        if prev and ("?" not in question or len(question.split()) < 12):
            query = f"{prev} {question}"  # a follow-up ("I'm a proprietor, turnover ₹35 lakh") needs its topic
        if PRACTICE.search(question):
            return [("search_ca_corpus", {"query": query, "section": "exercise", "limit": 4}),
                    ("search_ca_corpus", {"query": query, "section": "answers", "limit": 3})]
        return [("search_ca_corpus", {"query": query})]

    def _with_stats(self, ans: Answer) -> Answer:
        ans.llm_calls = list(self._stats)
        if self._cut():
            ans.truncated = True
            ans.text += (f"\n\n[Answer cut off at {self.num_predict} tokens (ALEZA_NUM_PREDICT); "
                         "ask a narrower question.]")
        return ans

    @staticmethod
    def _finish(text: str, calls: list[dict], sources: dict, asked: str = "") -> Answer:
        text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.S).strip()
        by_ref = {s["ref"]: s for s in sources.values()}

        missing: set[int] = set()

        def to_citation(m: re.Match) -> str:
            nums = [int(n) for n in re.split(r"[,;]", m.group(1))]
            known = [n for n in nums if n in by_ref]
            missing.update(n for n in nums if n not in by_ref)
            if not known:  # e.g. [12] with 6 passages: points at nothing, so drop it (flagged below)
                return "" if by_ref else m.group(0)
            return "(" + "; ".join(cite(by_ref[n]) for n in known) + ")"

        text = re.sub(r"[ \t]+([.,;:])", r"\1", REF.sub(to_citation, text))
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
        bad_pages += [f"passage [{n}] (no such passage; removed)" for n in sorted(missing) if by_ref]
        # Files the user named are not citations; any other .pdf name must have been retrieved.
        unverified = named - retrieved - set(PDF_NAME.findall(asked))
        # Rates, thresholds, periods and section numbers must come from the passages or the user.
        known = _figures(asked + "\n" + "\n".join(s["text"] for s in sources.values()))
        figures = sorted({shown for key, shown in _figures(text).items() if key not in known}) if sources else []
        return Answer(text=text, tool_calls=calls, sources=list(sources.values()),
                      cited_files=sorted(named & retrieved), unverified_files=sorted(unverified),
                      citation=citation, unverified_pages=bad_pages, unverified_figures=figures,
                      quiz_as_fact=_quiz_as_fact(text, list(sources.values())))


# ---------------------------------------------------------------- CLI
def _print_answer(ans: Answer, verbose: bool) -> None:
    print(f"\nAleza: {ans.text}")
    if ans.unverified_files:
        print(f"\n  ! cited but not retrieved (check these): {', '.join(ans.unverified_files)}")
    if ans.unverified_pages:
        print(f"\n  ! page cited but not among the retrieved passages: {', '.join(ans.unverified_pages)}")
    if ans.unverified_figures:
        print(f"\n  ! figures not found in the retrieved passages (check before relying on them): "
              f"{', '.join(ans.unverified_figures)}")
    if ans.quiz_as_fact:
        print("\n  ! states end-of-chapter quiz items (may be deliberately false) as facts - check against the "
              "answers section: " + " | ".join(ans.quiz_as_fact))
    if ans.revised_quiz:
        print(f"\n  note: the first draft stated {len(ans.revised_quiz)} quiz item(s) as facts; Aleza sent it back "
              "once to relabel or correct them.")
    if ans.revised_figures:
        print(f"\n  note: the first draft stated figures found in no passage ({', '.join(ans.revised_figures)}); "
              "Aleza sent it back once to search for them or remove them.")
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
                  f"{s['edition_tag']}, {SECTION_LABEL.get(_section(s), 'study text').split(' (')[0]}"
                  f"{', keyword match' if s.get('via') == 'keyword' else ''}]")
        for c in ans.llm_calls:
            print(f"  model: prompt {c['prompt_tokens']} tok in {c['prompt_s']} s, "
                  f"answer {c['output_tokens']} tok in {c['gen_s']} s")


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
