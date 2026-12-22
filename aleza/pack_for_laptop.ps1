# Run on the PC that has the study material (the office PC): packs what another PC's Aleza needs
# that GitHub does not carry (too big for git) into two files in the YUKTI folder:
#
#   aleza_laptop_data.zip  (about 160 MB)  what Aleza answers from:
#       chroma_db\               the study-material database (ICAI PDFs + user guide + notes)
#       .cache\huggingface\hub\  the small language model the search uses (bge-small)
#   aleza_laptop_pdfs.zip  (about 290 MB)  only needed to ADD or rebuild study material there:
#       corpus_active\           the ICAI PDFs, notes and manifest.csv (update_kb.bat reads them)
#
# Copy both to the other PC (pendrive or Google Drive), then run aleza\setup_laptop.ps1 there
# (it finds them in the YUKTI folder or in Downloads). Run this again after you add documents
# (update_kb.bat), and re-copy. -DataOnly makes only the first zip, -PdfsOnly only the second.
#
#   Right-click > Run with PowerShell   (no administrator needed)
param([switch]$DataOnly, [switch]$PdfsOnly)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem

$root = Split-Path $PSScriptRoot -Parent
function Close-Window { try { [void](Read-Host 'Press Enter to close') } catch {} }

function New-Package([string]$out, [string[]]$parts) {
    foreach ($p in $parts) {
        if (-not (Test-Path (Join-Path $root $p))) { Write-Host "Missing: $root\$p" -ForegroundColor Red; Close-Window; exit 1 }
    }
    $tmp = "$out.partial"
    if (Test-Path $tmp) { Remove-Item $tmp -Force }
    $zip = [System.IO.Compression.ZipFile]::Open($tmp, 'Create')
    try {
        foreach ($p in $parts) {
            $files = Get-ChildItem (Join-Path $root $p) -Recurse -File
            Write-Host "Packing $p ($($files.Count) files) ..."
            foreach ($f in $files) {
                $name = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
                # PDFs are compressed already: store them as they are (faster, same size)
                $level = if ($f.Extension -eq '.pdf') { 'NoCompression' } else { 'Optimal' }
                $entry = $zip.CreateEntry($name, $level)
                # Shared read: works even while the study-material search server has the database open.
                $src = [System.IO.File]::Open($f.FullName, 'Open', 'Read', 'ReadWrite')
                $dst = $entry.Open()
                try { $src.CopyTo($dst) } finally { $dst.Dispose(); $src.Dispose() }
            }
        }
    } finally { $zip.Dispose() }
    Move-Item $tmp $out -Force
    Write-Host ("Done: {0} ({1} MB)" -f $out, [math]::Round((Get-Item $out).Length / 1MB)) -ForegroundColor Green
}

if (-not $PdfsOnly) { New-Package (Join-Path $root 'aleza_laptop_data.zip') @('chroma_db', '.cache\huggingface\hub') }  # hub: model files only (no logs, no login)
if (-not $DataOnly) { New-Package (Join-Path $root 'aleza_laptop_pdfs.zip') @('corpus_active') }
Write-Host ""
Write-Host "Copy the zip file(s) to your other PC (pendrive or Google Drive), then run aleza\setup_laptop.ps1 there."
Close-Window
