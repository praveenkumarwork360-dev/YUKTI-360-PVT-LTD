@echo off
rem Add new or changed documents to Aleza's knowledge base (no retraining).
rem   1. Put PDFs or .md notes in E:\YUKTI\corpus_active\<Subject>\
rem      (or edit E:\YUKTI\aleza\knowledge\yukti360-user-guide.md)
rem   2. Double-click this file. Only new or changed files are indexed.
rem Options: --dry-run (show only), --add FILE --subject GST (copy a file in first)
"E:\YUKTI\kb_pipeline\.venv\Scripts\python.exe" "%~dp0add_documents.py" %*
if "%~1"=="" pause
