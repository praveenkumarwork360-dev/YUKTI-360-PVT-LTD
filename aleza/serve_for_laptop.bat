@echo off
rem Run on the MAIN PC so your other PC's Yukti 360 can use this PC's study-material search.
rem (Starting Yukti 360 here with ALEZA_RAG_LISTEN=0.0.0.0 in its .env does the same.)
rem Keep this window open; Ollama itself runs from the Ollama app.
title Aleza study-material search (shared on the local network, port 8765)
"E:\YUKTI\kb_pipeline\.venv\Scripts\python.exe" "%~dp0ca_corpus_server.py" --http --host 0.0.0.0 --port 8765
