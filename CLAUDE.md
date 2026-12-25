# YUKTI: project rules for Claude (read on every PC that clones this repo)

The same repo is worked on from two PCs: the **office PC** (`E:\YUKTI`, DESKTOP-AOS0JGK) and a
**laptop** used from home. Code moves between them only through GitHub
(`praveenkumarwork360-dev/YUKTI-360-PVT-LTD`, branch `main`): push at the end of work, pull at the start.

## Hard rules

- **Aleza uses the Kimi API** (`platform.kimi.ai`, model `kimi-k3` by default). The API key
  (`MOONSHOT_API_KEY`) lives in `.env` only — never commit it. Local RAG search over the ICAI
  study material (`ca_corpus_server.py` on port 8765) is still used for accounting/tax questions.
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
| `CA_studio\Yukti 360\scripts\alezaLocalBridge.mjs` | Dev-only bridge: the app's assistant requests go to Kimi API + study-material search |
| `aleza\` | Aleza: `ca_corpus_server.py` (RAG search on :8765), CLI, tests, README |
| `aleza\knowledge\yukti360-user-guide.md` | User guide used for "how do I..." answers |
| `kb_pipeline\` | Building and updating the study-material database (`update_kb.bat` adds documents; works on either PC) |
| `chroma_db\`, `corpus_active\`, `.ollama\`, `.cache\`, `kb_pipeline\.venv\` | Not in git (too big). On the laptop they come from `aleza\setup_laptop.ps1` |

Apps such as Node, Python and Ollama are installed on C:. On the office PC, all Yukti data, caches and venvs stay inside `E:\YUKTI`.

## Aleza on each PC

- **Office PC:** has everything. `npm run dev` in `CA_studio\Yukti 360` starts the bot. Its Windows account
  `YUKTI360` is *not* an administrator: firewall or system changes need the `user` account's password.
- **Laptop (home):** has its own Aleza and the same tools as the office PC: the app and bot, `run_aleza.bat`, the
  tests, and `update_kb.bat` for adding study material. Every script finds its files relative to the repo, so the
  repo can be anywhere. To set it up or refresh it, copy `aleza_laptop_data.zip` (database plus the search's language
  files) and `aleza_laptop_pdfs.zip` (`corpus_active`: PDFs and `manifest.csv`) from the office PC (made by
  `aleza\pack_for_laptop.ps1`) into Downloads or the YUKTI folder, then run `aleza\setup_laptop.ps1`.
  The laptop's `.env` must NOT point `ALEZA_OLLAMA_HOST` / `ALEZA_RAG_URL` at the office PC
  (192.168.1.16): those lines only work on the office Wi-Fi, and at home they cause "network issue".
- **Study material moves by zip, never by git.** The PC that added documents runs `pack_for_laptop.ps1`, and the
  other runs `setup_laptop.ps1 -DataZip <zip> -PdfZip <zip>`, which works in both directions. If documents were
  added on the laptop during the 10 days, carry both zips back to the office.
- **The app's own data** (companies, entries) is kept in each PC's browser: online storage (Supabase) isn't set up.
  It doesn't travel with git, and the app has no export yet.
- Details: `aleza\README.md`. Tests:
  - `kb_pipeline\.venv\Scripts\python.exe aleza\test_aleza_e2e.py --skip-live` (search server and CLI; 52 checks)
  - from `CA_studio\Yukti 360`: `node scripts/aleza-tests/test_bridge_rag.mjs` (the app's bridge; 36 checks).
    Run it after every bridge change. See `scripts/aleza-tests/README.md`.
  - Same setup on both PCs: `kb_pipeline\.venv\Scripts\python.exe aleza\pc_snapshot.py --compare office-pc --save laptop`
    compares this PC with the office PC's snapshot (`aleza\pc_snapshots\office-pc.json`): code, folders, study
    material, PDFs, packages, model, tools, `.env` names. Every line should say same / expected / info / newer.
- This repo also tracks `node_modules` (about 47,000 files). If git says "Filename too long", run
  `git config core.longpaths true`.

## Open work (as of 22-12-2026, when work moved to the laptop for about 10 days)

1. **Run the 25-question "after" test** of the in-app bot (`scripts/aleza-tests/README.md`; about 45 min, with
   Ollama busy, so pick a time the user isn't using the bot). Compare it with `eval_before_2026-12-20.json` and report.
2. **App gaps found while writing the user guide** (marked "(check)" in `aleza\knowledge\yukti360-user-guide.md`).
   Confirm each on screen before fixing, and ask the user which to fix first:
   - The Aleza side panel (`CarpPanel`) has no visible button to open it.
   - 10 pages lose what is typed when you leave them: Tax Audit / Form 3CD, Deferred Tax, LLP Compliance Tracker,
     Segment Reporting (AS-17), Related Party (AS-18), Accounting Policies, AS Compliance, Directors' Report checklist,
     CARO checklist, and the Member Register (cooperative societies).
   - GST e-Invoicing, e-Way Bill Register, GSTR-9 and GSTR-9C still say "Opens 31 October 2026" and stay locked,
     although that date has passed.
   - Settings → Financial Year and Book Closing tabs have no Save button.
   - The create-company wizard's Address step has no visible Proceed button (only Enter moves on to Review).
3. Whenever the study material changes on either PC: run `aleza\pack_for_laptop.ps1` there and carry both zips
   to the other PC (`setup_laptop.ps1 -DataZip ... -PdfZip ...`).
