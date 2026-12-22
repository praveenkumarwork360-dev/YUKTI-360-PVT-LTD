# Aleza: local CA assistant

Aleza answers CA (ICAI, May 2027 onward) questions from the ICAI study material in
`E:\YUKTI\corpus_active`, citing the exact PDF and page. Everything runs on this PC:
no account, no API keys, no cloud LLM.

> **Quick start**
> - **Ollama runs locally** at `http://localhost:11434`. No Ollama account and no API keys are needed (no Gemini, OpenAI or Groq).
> - If the Ollama app shows a welcome or sign-in screen, click **"No thanks, I'll use Ollama locally"**. Never sign in.
> - Ask a question: `E:\YUKTI\aleza\run_aleza.bat "your CA question"`
> - Chat: `E:\YUKTI\aleza\run_aleza.bat`, or double-click it; type `exit` to quit.
> - `run_aleza.bat` checks all of the above, starts Ollama if it isn't running, and uses `E:\YUKTI\kb_pipeline\.venv`.

```
you -> run_aleza.bat -> run_aleza.ps1 (checks) -> aleza.py --HTTP 127.0.0.1:11434--> Ollama: aleza (qwen3.5:4b, tool calling)
                       |
                       +--MCP over stdio--> ca_corpus_server.py --> E:\YUKTI\chroma_db
                                            (search_ca_corpus,      collection ca_kb_may2027
                                             get_page_context)      bge-small-en-v1.5, offline
```

## Start and run

From a Command Prompt or PowerShell window:

```bat
E:\YUKTI\aleza\run_aleza.bat                                 :: chat; type "exit" to quit
E:\YUKTI\aleza\run_aleza.bat "When must a GST registered person issue a tax invoice for goods?"
E:\YUKTI\aleza\run_aleza.bat -v "Causes of difference between cash book and pass book"
E:\YUKTI\aleza\run_aleza.bat --check                         :: pre-flight checks only
E:\YUKTI\aleza\run_aleza.bat --test                          :: end-to-end checks
E:\YUKTI\aleza\run_aleza.bat --eval                          :: 12 beginner + practising-CA scenarios (~30 min)
E:\YUKTI\aleza\run_aleza.bat --eval --only S5,S6             :: selected scenarios (a follow-up pulls in its parent)
```

You can also double-click `run_aleza.bat` to open a chat. `run_aleza.ps1` holds the logic; the `.bat` runs it without changing PowerShell's execution policy.

Before starting, it checks the following and stops with a message if any check fails:

1. The venv `E:\YUKTI\kb_pipeline\.venv` exists. This is the venv that built the index.
2. Ollama answers on `http://localhost:11434`. If it doesn't, the launcher starts `ollama serve` hidden.
3. Ollama listens on this PC only (`127.0.0.1` / `::1`).
4. No Ollama account is signed in, and Ollama cloud ("turbo") is off. The launcher reads the app's settings read-only.
5. The model (`aleza`, built from `qwen3.5:4b`) is on this PC and supports tool calling.
6. API-key variables (`*_API_KEY`, `*_TOKEN`, OpenAI/Gemini/Groq/Anthropic…) are removed from Aleza's environment, for that window only; values are never shown.

It then runs `aleza.py`, which starts the retrieval server itself with no separate window.

`-v` lists each search, marked `auto` (run by Aleza) or `model`, every numbered passage retrieved (with "keyword match" when the keyword ranking found it), and the tokens and seconds of each model call.

**Speed on this PC (CPU only):**

- At start-up, the retrieval server takes about 20 s to load the index and embedding model, and Ollama about 10 s to load the model.
- Each answer then takes roughly 1 to 3 minutes.
- Closing heavy apps such as browser tabs and Cursor makes answers faster.
- Ollama keeps the model loaded for 5 minutes after the last question.

## 100% local: what was checked (18-12-2026)

- **Network:** the Ollama server listens only on `127.0.0.1:11434`, so other machines can't reach it. Checked in `server.log` and with `netstat`.
- **No account:** the Ollama app has no signed-in user. Cloud ("turbo") inference, web search and "expose to network" are all off, and no remote server is set.
- **Aleza's code:** it sends no API key or auth header. It refuses an Ollama or MCP address that isn't on this PC, and any Ollama `:cloud` / `-cloud` model, unless `ALEZA_ALLOW_REMOTE=1` is set.
- **Embedding model:** the retrieval server loads `bge-small-en-v1.5` from `E:\YUKTI\.cache\huggingface` with `HF_HUB_OFFLINE=1`.
- **Remaining outbound traffic:**
  - Ollama's own update check (the app's auto-update setting). It carries no prompts and no keys.
  - `ollama pull` when you choose to download a model.

### If the Ollama app shows a sign-in screen

When the Ollama app opens, on first launch or after an update, it may show a welcome or sign-in screen.

- Click **"No thanks, I'll use Ollama locally"**. Do **not** sign in; Aleza needs no account.
- In Ollama **Settings**, keep **"Expose Ollama to the network"** off.
- Optional: if your version has an **Airplane mode** switch, turn it on. That blocks cloud models and web search entirely.

## How Aleza answers

The system prompt is `SYSTEM_PROMPT` in `aleza.py`. It tells the model to:

1. **Search before answering:**
   - Aleza itself searches the corpus with your question before the model's first turn (auto-search). The model always gets the top 6 PDF passages, even if a small model would have skipped searching. The auto-search follows the question:
     - "What is on page 41 of 93955bos-aps6170-ch3.pdf?" opens that page (and a page past the end of the file is reported as such).
     - A request for practice questions or MCQs searches the chapter quizzes and their answer keys.
     - In a chat, a short follow-up ("I'm a proprietor, turnover ₹35 lakh") is searched together with your previous question.
   - Search is hybrid: meaning (embeddings) picks most passages, and 2 slots go to the best keyword matches the meaning-search missed, such as a heading "ORDER OF SET-OFF OF LOSSES" inside a long numeric question.
   - The model can then call `search_ca_corpus` again, with a subject filter, or `get_page_context` to read a whole page.
   - It answers only from what was retrieved.
   - `--no-prefetch` leaves the search decision to the model, for testing its tool use.
2. **Answer directly first**, in one to three sentences, then give conditions, exceptions and an example.
3. **Cite exact sources:**
   - Every retrieved passage is numbered, and the model cites facts as `[2]`.
   - Aleza replaces each number with the exact `(file_name, p. N)`, so names and pages can't be mistyped.
   - If the model cites nothing, Aleza adds a `Sources:` line with the passages that best match the answer, and prints a note saying so.
   - Any `.pdf` named in an answer that was never retrieved is flagged ("cited but not retrieved"); a page outside the retrieved passages is flagged too.
   - Rates, thresholds, periods and section numbers (e.g. "6%", "₹40 lakh", "eight tax years", "section 112") that appear in no retrieved passage and not in your question are flagged: "figures not found in the retrieved passages". Check those before relying on them.
4. **Quiz items are not facts:** each passage is labelled study text, exercise question (end-of-chapter Test Your Knowledge) or exercise answers, and study text that also prints an MCQ is labelled so. Practice questions are quoted from the material, never invented.
5. **Navigation:** each passage carries its chapter title, page count and where Test Your Knowledge and its answers start, so "where do I find X" answers give subject, paper, chapter, file and pages.
6. **Applicability:**
   - State that the answer follows the ICAI study material for the May 2027 exams onward (the edition, not the date a rule took effect).
   - Flag older positions, such as the Income-tax Act, 1961, "previous year/assessment year", or earlier Finance Acts.
7. **Missing facts:** when a filing or compliance answer depends on facts not given (entity type, turnover, residential status, period, registration, dates), give the general rule and ask **one** brief clarifying question. Once you give the facts, it must find the rule for your exact case (e.g. goods vs services) before applying a threshold.
8. **Length cap:** an answer stops at `ALEZA_NUM_PREDICT` tokens (1500) and is marked "[Answer cut off …]" if it hits the cap, so a rambling answer can't run for 15 minutes.

Answers use ₹ with Indian digit grouping and DD-MM-YYYY dates. They are study and reference guidance, not legal advice.

## The model: aleza

`aleza` is the Ollama model both Alezas use: the robot in Yukti 360 and this command-line Aleza. `Modelfile` builds it from the open `qwen3.5:4b` weights already on this PC (it shares their 3.3 GB file, so there's no download or extra disk), with a 20,480-token context and Aleza's identity for chats that bring no instructions of their own (`ollama run aleza`). Re-run `ollama create aleza -f E:\YUKTI\aleza\Modelfile` after editing `Modelfile`.

## Settings (environment variables)

| Variable | Default | Purpose |
|---|---|---|
| `ALEZA_MODEL` | `aleza` | Ollama model; must list `tools` in `ollama show` |
| `ALEZA_NUM_CTX` | `20480` | Context size; the same as the Yukti 360 app, so switching never reloads the model |
| `ALEZA_OLLAMA_URL` | `http://localhost:11434` | Ollama address (local only) |
| `ALEZA_MCP_SERVER` | `ca_corpus_server.py` | Script started over stdio, or `http://127.0.0.1:8765/mcp` |
| `ALEZA_ALLOW_REMOTE` | unset | `1` disables the local-only guard |
| `ALEZA_NUM_PREDICT` | `1500` | Most tokens per answer (cuts off runaway answers) |
| `CA_CHROMA_DIR` | `E:\YUKTI\chroma_db` | Index folder used by the retrieval server |

**Bigger model (better answers, slower):**

```bat
ollama pull qwen3.5:9b
set ALEZA_MODEL=qwen3.5:9b
```

The 9B model needs about 7.5 GB of free RAM.

**Keep the retrieval server running** between chats (saves about 20 s per start):

```bat
E:\YUKTI\kb_pipeline\.venv\Scripts\python.exe E:\YUKTI\aleza\ca_corpus_server.py --http --port 8765
set ALEZA_MCP_SERVER=http://127.0.0.1:8765/mcp
```

## Used by the Yukti 360 app

In HTTP mode the server also answers plain JSON on `127.0.0.1`, with no MCP client needed:

| Route | What it does |
|---|---|
| `GET /health` | `{"ok": true, "ready": true}` once the search index is loaded |
| `POST /search` | Body `{"query": "...", "subject"?, "section"?, "limit"?, "cite"?}`. Returns the same results as `search_ca_corpus`, plus `text`: the passages with chapter and quiz labels (and file and pages unless `"cite": false`) |

The in-app Aleza in Yukti 360 (`npm run dev`, http://localhost:3000) searches the study material through these routes. Its dev server (`CA_studio\Yukti 360\scripts\alezaLocalBridge.mjs`) starts this server automatically when it isn't running, and logs to `aleza\logs\ca_corpus_http.log`.

How the in-app Aleza routes a question:

- **Page commands** ("open the ledger page") open the page at once, without the model.
- **"How do I … in this software"** searches the Yukti 360 user guide (subject `Yukti360_Guide`).
- **Your company's data and actions** ("create an entry", "my GSTIN") use the app's tools. Creating, editing or deleting asks you first.
- **Accounting, tax, GST, audit and law doubts** search the study material first. If nothing matches well enough (best match below 0.65), Aleza says it isn't covered instead of answering from memory. `lookup_statute` also searches the bare acts and study material.
- Answers come as a senior CA would give them, without file names or page numbers. Study questions also get an instant reply from the documents first.

## Aleza on your laptop, away from the office

For working from home, give the laptop its own copy of Aleza. It then answers with no office PC, no office Wi-Fi and no API key. GitHub carries the code, but not the model, the study-material database or the search's language files: they are too big for git.

On the office PC, before you leave:

1. Right-click `aleza\pack_for_laptop.ps1` and choose **Run with PowerShell**. It makes two zips in `E:\YUKTI`. Git ignores both:
   - `aleza_laptop_data.zip` (about 160 MB): `chroma_db` plus the search's language files. This is what Aleza answers from.
   - `aleza_laptop_pdfs.zip` (about 290 MB): `corpus_active`, the PDFs, notes and `manifest.csv`. Needed only to add or rebuild study material on the laptop. Add `-DataOnly` or `-PdfsOnly` to make just one of them.
2. Copy the zips to a pendrive or to Google Drive.

On the laptop, once:

1. `git pull`, then put the zips in the laptop's Downloads folder, or in the YUKTI folder.
2. Right-click `aleza\setup_laptop.ps1` and choose **Run with PowerShell**. It runs these steps, skipping any that are already done:
   - installs Ollama, if it's missing (it asks first). If an `OLLAMA_HOST` setting points at the office PC, it offers to remove it, because Ollama can't start on the laptop with it
   - finds Python 3.12 even straight after it was installed, before PATH has updated
   - downloads qwen3.5:4b (about 3.4 GB) and builds `aleza` from the `Modelfile`
   - unpacks the zips
   - sets up `kb_pipeline\.venv` with Python 3.12 and the office PC's exact packages (`requirements-lock.txt`, about 400 MB)
   - turns off any `.env` lines that point Aleza at the office PC, keeping them as comments
   - reports whether `pdftotext` is there; adding new PDFs needs it, and it comes with Git for Windows
   - asks aleza a test question
3. `cd "CA_studio\Yukti 360"`, then `npm run dev`.

The laptop then has the same tools as the office PC: the app, the bot, the command-line Aleza (`run_aleza.bat`), the tests, and `update_kb.bat` for adding study material. Every script finds its files relative to the repo, so the laptop's YUKTI folder can be anywhere.

Study material moves between the two PCs by zip, not by git. Whichever PC added documents runs `pack_for_laptop.ps1`. The other runs `setup_laptop.ps1 -DataZip <data zip> -PdfZip <pdfs zip>`, which replaces its older copy. The same two scripts work in both directions. The laptop needs about 6 GB of free memory while Aleza answers.

## Using Aleza from your other PC on the same Wi-Fi

Your other PC, for example a laptop in the office on the same Wi-Fi, can use this PC's model and study material without its own copy. This works only on the same network. From home, use the section above.

On this PC (the main PC), once:

1. Run `aleza\setup_lan_access.ps1`: right-click it, choose **Run with PowerShell**, then click **Yes**. On this PC Windows asks for the password of the administrator account `user`, because the everyday account is not an administrator. It sets `OLLAMA_HOST=0.0.0.0` and opens ports 11434 and 8765 in Windows Firewall, for your local network only. To reverse it, run the script with `-Undo`. (Done on 21-12-2026.)
2. Restart the Ollama app.
3. Put `ALEZA_RAG_LISTEN=0.0.0.0` in `CA_studio\Yukti 360\.env`, so the study-material search is shared too.

While you use the other PC, keep this PC on with the Ollama app running. Also keep either Yukti 360 (`npm run dev`) or `aleza\serve_for_laptop.bat` running here.

On the other PC:

1. `git pull`.
2. Put these lines in `CA_studio\Yukti 360\.env`, using this PC's address (`ipconfig`, e.g. 192.168.1.16) or its name (e.g. `DESKTOP-AOS0JGK`):
   ```
   ALEZA_OLLAMA_HOST=http://192.168.1.16:11434
   ALEZA_RAG_URL=http://192.168.1.16:8765
   ```
3. Run `npm run dev`. To test the connection, open `http://192.168.1.16:11434/api/version` and `http://192.168.1.16:8765/health` in a browser on the other PC.

## Teaching Aleza new material

Aleza doesn't need retraining: it reads whatever is in the knowledge base.

1. Put PDFs or Markdown notes (`.md`) in `corpus_active\<Subject>\` in the YUKTI folder (`E:\YUKTI` on the office PC). Use an existing subject folder or a new one.
2. Double-click `kb_pipeline\update_kb.bat`. It finds new or changed files, adds them to `manifest.csv`, and indexes only those. It then stops the search server so the next question loads the new index.

The Yukti 360 user guide lives in `aleza\knowledge\yukti360-user-guide.md`; edit it there and run `update_kb.bat`. It is searched only for "how do I" questions about the software. To bring in a file from elsewhere, run `update_kb.bat --add D:\path\note.md --subject GST`. To preview the changes first, run `update_kb.bat --dry-run`.

## Use from Python

```python
import asyncio
from aleza import Aleza

async def main():
    async with Aleza() as aleza:                      # starts the retrieval server
        ans = await aleza.ask("What is a bank reconciliation statement?")
        print(ans.text)            # answer with (file_name, p. N) citations
        print(ans.sources)         # PDF pages retrieved
        print(ans.unverified_files)  # PDFs cited but never retrieved (should be [])
        print(ans.unverified_figures)  # rates/limits/periods/sections in no passage (check these)

asyncio.run(main())
```

Run it with `E:\YUKTI\kb_pipeline\.venv\Scripts\python.exe` from `E:\YUKTI\aleza`.

## One-time setup (already done on this PC)

```powershell
winget install --id Ollama.Ollama --source winget                          # app on C:
[Environment]::SetEnvironmentVariable("OLLAMA_MODELS", "E:\YUKTI\.ollama\models", "User")
ollama pull qwen3.5:4b                                                     # 3.3 GB, to E:
ollama create aleza -f E:\YUKTI\aleza\Modelfile                            # names it Aleza; no download
E:\YUKTI\kb_pipeline\.venv\Scripts\python.exe -m pip install -r E:\YUKTI\aleza\requirements.txt
```

## Files

| File | What it is |
|---|---|
| `run_aleza.bat` / `run_aleza.ps1` | One-command launcher: local-only checks, starts Ollama if needed, runs Aleza or the tests |
| `aleza.py` | Aleza: system prompt, Ollama tool-calling loop, citation check, CLI |
| `ca_corpus_server.py` | FastMCP retrieval server over `chroma_db` in the YUKTI folder (`E:\YUKTI\chroma_db` here) |
| `pack_for_laptop.ps1` / `setup_laptop.ps1` | Give a laptop its own Aleza (see "Aleza on your laptop, away from the office") |
| `setup_lan_access.ps1` / `serve_for_laptop.bat` | Share this PC's Aleza with a PC on the same Wi-Fi |
| `test_aleza_e2e.py` | Tests: (A) MCP retrieval, (B) tool loop with a scripted model, (C) live Ollama |
| `eval_scenarios.py` | Scenario evaluation (`--eval`): beginner and practising-CA questions back to back, with latency, RAM/CPU and automatic checks; full answers in `logs\eval_*.json` |
| `requirements.txt` | Python packages (installed in `kb_pipeline\.venv`) |
| `requirements-lock.txt` | The exact versions in this PC's `kb_pipeline\.venv`, used to set up a second PC |
| `logs\` | `ca_corpus_server.log` and test logs (not tracked by git) |

## Troubleshooting

- **"Ollama not reachable":** run `run_aleza.bat`, which starts it, or open Ollama from the Start menu. If a sign-in screen appears, choose the local option above.
- **"model aleza is not set up":** run `ollama create aleza -f E:\YUKTI\aleza\Modelfile` (after `ollama pull qwen3.5:4b`).
- **"cited but not retrieved" warning:** the model named a PDF it never retrieved. Don't rely on that citation; ask again with `-v` to see the sources.
- **"figures not found in the retrieved passages":** the model stated a rate, limit, period or section number that none of the retrieved passages contains. It may come from the model's memory (often an older law); look it up in the cited chapter.
- **Very slow or the PC is swapping:** close other apps. The model needs about 4 GB and the retrieval server about 0.75 GB of free RAM.
- **Retrieval server errors:** see `logs\ca_corpus_server.log`.
