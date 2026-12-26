@echo off
rem Re-index the Q&A bank after adding/editing pairs in qa_training.jsonl.
rem   1. Edit C:\YUKTI\qa_training.jsonl (add new lines or modify existing ones)
rem   2. Double-click this file — it re-indexes in under 10 seconds
"%~dp0.venv\Scripts\python.exe" "%~dp0index_qa.py" %*
if "%~1"=="" pause
