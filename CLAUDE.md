# YUKTI: project rules for Claude (read on every PC that clones this repo)

The same repo is worked on from two PCs: the **office PC** (`E:\YUKTI`, DESKTOP-AOS0JGK) and a
**laptop** used from home. Code moves between them only through GitHub
(`praveenkumarwork360-dev/YUKTI-360-PVT-LTD`, branch `main`): push at the end of work, pull at the start.

## Hard rules

- **No external or cloud LLM API keys, ever** (no Gemini, OpenAI, Groq...). The in-app assistant
  **Aleza** runs on local Ollama only, plus local search (RAG) over the ICAI study material.
  The user said: "I DONT WANT GEMINI KEY".
- Never commit `.env` files, keys or tokens. `CA_studio\Yukti 360\.env` is git-ignored: never print
  its values. `Yukti Agent\.env` holds a key: never read it out or copy it anywhere.
- Answers that Aleza shows users never name PDF files or page numbers. They give the answer, as a senior CA would.
- Ask before installs, moving or deleting files, or changing the study-material database
  (`chroma_db`). Inspect read-only first. Never pull other Ollama models without asking.

## Git: after every finished, checked update, commit and push

- Commit as **Yukti 360 <praveen.kumar.work360@gmail.com>**, not the Claude account email:
  `git -c user.name="Yukti 360" -c user.email="praveen.kumar.work360@gmail.com" commit ...`
- End every commit message with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- Stage files by exact path, never `git add .`. Scan the staged diff for secrets before committing.
- Push to `origin main` without asking once tests or a compile pass. Don't push half-done work.
  Put generated files (`node_modules/.vite`, `tsconfig.tsbuildinfo`) in a separate commit, and tell the user the commit id.
- On the laptop, run `git pull` first, before any work.

## Layout

| Path | What |
|---|---|
| `CA_studio\Yukti 360\` | The Yukti 360 app (React + Vite). `npm run dev` serves http://localhost:3000 |
| `CA_studio\Yukti 360\scripts\alezaLocalBridge.mjs` | Dev-only bridge: the app's assistant requests go to local Ollama + study-material search |
| `aleza\` | Aleza: Modelfile (model `aleza` = qwen3.5:4b), `ca_corpus_server.py` (search on :8765), CLI, tests, README |
| `aleza\knowledge\yukti360-user-guide.md` | User guide used for "how do I..." answers |
| `kb_pipeline\` | Building and updating the study-material database (`update_kb.bat` adds documents; office PC) |
| `chroma_db\`, `corpus_active\`, `.ollama\`, `.cache\`, `kb_pipeline\.venv\` | Not in git (too big). On the laptop they come from `aleza\setup_laptop.ps1` |

Apps such as Node, Python and Ollama are installed on C:. On the office PC, all Yukti data, caches and venvs stay inside `E:\YUKTI`.

## Aleza on each PC

- **Office PC:** has everything. `npm run dev` in `CA_studio\Yukti 360` starts the bot. Its Windows account
  `YUKTI360` is *not* an administrator: firewall or system changes need the `user` account's password.
- **Laptop (home):** has its own Aleza. To set it up or refresh it, copy `aleza_laptop_data.zip` from the office PC
  (made by `aleza\pack_for_laptop.ps1`) into Downloads, then run `aleza\setup_laptop.ps1`.
  The laptop's `.env` must NOT point `ALEZA_OLLAMA_HOST` / `ALEZA_RAG_URL` at the office PC
  (192.168.1.16): those lines only work on the office Wi-Fi, and at home they cause "network issue".
- Details: `aleza\README.md`. Tests: `kb_pipeline\.venv\Scripts\python.exe aleza\test_aleza_e2e.py --skip-live`.
