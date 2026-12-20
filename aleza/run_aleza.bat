@echo off
rem One-command launcher for Aleza (local CA assistant: Ollama model "aleza" (qwen3.5:4b) + ca-corpus MCP server).
rem   run_aleza.bat                     chat ("exit" quits)
rem   run_aleza.bat "your question"     ask once
rem   run_aleza.bat -v "your question"  also show tool calls and PDF pages used
rem   run_aleza.bat --check             pre-flight checks only
rem   run_aleza.bat --test              end-to-end tests
rem   run_aleza.bat --eval [--only S4,S8]  beginner + CA scenario evaluation (logs\eval_*.json)
rem Ollama runs locally at http://localhost:11434: no Ollama account and no external API keys
rem (Gemini / OpenAI / Groq) are needed. If the Ollama app shows a welcome or sign-in screen,
rem click "No thanks, I'll use Ollama locally" - never sign in.
rem The checks (Ollama on localhost only, no sign-in, no API keys) are in run_aleza.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run_aleza.ps1" %*
exit /b %errorlevel%
