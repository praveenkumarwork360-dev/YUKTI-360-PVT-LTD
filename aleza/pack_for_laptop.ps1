# Run on the OFFICE PC: packs what your laptop's Aleza needs that GitHub does not carry
# (too big for git) into one file:  <YUKTI folder>\aleza_laptop_data.zip  (about 0.2 GB)
#
#   chroma_db\               the study-material database (ICAI PDFs + user guide + notes)
#   .cache\huggingface\hub\  the small language model the search uses (bge-small)
#
# Copy that zip to the laptop (pendrive or Google Drive), then on the laptop run
# aleza\setup_laptop.ps1 (it finds the zip in the YUKTI folder or in Downloads).
# Run this again after you add new documents (update_kb.bat), and re-copy the zip.
#
#   Right-click > Run with PowerShell   (no administrator needed)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem

$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root 'aleza_laptop_data.zip'
$parts = @('chroma_db', '.cache\huggingface\hub')   # hub = the model files only (no logs, no login)
function Close-Window { try { [void](Read-Host 'Press Enter to close') } catch {} }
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
            $entry = $zip.CreateEntry($name, 'Optimal')
            # Shared read: works even while the study-material search server has the database open.
            $src = [System.IO.File]::Open($f.FullName, 'Open', 'Read', 'ReadWrite')
            $dst = $entry.Open()
            try { $src.CopyTo($dst) } finally { $dst.Dispose(); $src.Dispose() }
        }
    }
} finally { $zip.Dispose() }
Move-Item $tmp $out -Force

$mb = [math]::Round((Get-Item $out).Length / 1MB)
Write-Host ""
Write-Host "Done: $out ($mb MB)" -ForegroundColor Green
Write-Host "Copy it to your laptop (pendrive or Google Drive), then run aleza\setup_laptop.ps1 there."
Close-Window
