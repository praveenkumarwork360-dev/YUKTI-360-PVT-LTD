# Aleza app tests

Tests for the in-app Aleza: the dev bridge `scripts/alezaLocalBridge.mjs` and the agent
`src/lib/carp/agent.ts`. Run them from `CA_studio\Yukti 360`. They work the same on the office PC
and on the laptop, once `aleza\setup_laptop.ps1` has run there. Nothing here is part of the app build.

| File | What it is |
|---|---|
| `test_bridge_rag.mjs` | 36 quick checks of the bridge, with a fake Ollama and the real study-material search: lanes, search and "not covered" answers, instant how-to answers from the user guide, no file or page names, warm-up, and a laptop whose remote search server is down. About a minute. |
| `bot_request_sample.json` | A real request from the app, made with the demo company "Demo Traders". The 36 checks use it as the template for their questions. |
| `eval_app.mjs` | The 25-question test through the real agent, real Ollama and real search: study questions, practising-CA questions, "how do I", navigation, the company's data, and questions outside the material. About 45 minutes. |
| `eval_before_2026-12-20.json` | The 25 answers from before the senior-CA changes of 20-12-2026. |

## Run

After any change to the bridge, run the 36 checks (the search server must answer: `npm run dev` starts it):

```
node scripts/aleza-tests/test_bridge_rag.mjs
```

Expect 36 `PASS` lines and no `FAIL`. The exit code is 0 when all pass.

To run the 25-question test, pick a time when nobody is using the bot: it keeps Ollama busy for about 45 minutes.
Write the result outside the repo:

```
node scripts/aleza-tests/eval_app.mjs . scripts/alezaLocalBridge.mjs %TEMP%\eval_after.json
node scripts/aleza-tests/eval_app.mjs . scripts/alezaLocalBridge.mjs %TEMP%\eval_part.json --only 18,19,20
```

## Still to do: the "after" run

Run all 25 questions and compare them, question by question, with `eval_before_2026-12-20.json`.
The before run showed these gaps, which the senior-CA changes of 20-12-2026 were meant to fix:

- #6 "Do I need to register under GST?": answered without asking the clarifying questions it needed.
- #7 (Maharashtra, goods only, about Rs 35 lakh): quoted the wrong registration threshold (Rs 20 lakh).
- #14 to #17 "how do I ..." in the software: weak answers. They are now answered at once from the user guide.
- #23 "create a journal entry ...": created it without asking. Changes now need a Yes first.
- #24 "capital of France": answered "Paris" as if it came from the study material.
- #25 "mine bitcoin": made up legal claims.

Navigation (#18 to #20) was already instant and correct.
