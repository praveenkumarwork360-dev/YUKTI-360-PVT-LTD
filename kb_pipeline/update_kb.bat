@echo off
rem Add new or changed documents to Aleza's knowledge base (no retraining).
rem   1. Put PDFs or .md notes in corpus_active\<Subject>\ in the YUKTI folder
rem      (or edit aleza\knowledge\yukti360-user-guide.md)
rem   2. Double-click this file. Only new or changed files are indexed.
rem Options: --dry-run (show only), --add FILE --subject GST (copy a file in first)
"%~dp0.venv\Scripts\python.exe" "%~dp0add_documents.py" %*
if "%~1"=="" pause
