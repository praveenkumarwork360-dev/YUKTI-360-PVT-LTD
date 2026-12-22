# Run on your LAPTOP (after git pull) so Aleza answers there on its own: no office PC,
# no office Wi-Fi, no API key. Right-click > Run with PowerShell. Safe to run again: it skips
# whatever is already done. Needs no administrator, except the one-time installs it offers.
#
#   1. Ollama          installs it if missing (winget), or tells you where to get it; offers to remove
#                      an OLLAMA_HOST setting that points at the office PC (Ollama cannot start with it)
#   2. Model "aleza"   downloads qwen3.5:4b once (about 3.4 GB) and builds aleza from aleza\Modelfile
#   3. Study material  unpacks aleza_laptop_data.zip, made on the office PC by pack_for_laptop.ps1
#                      (looked for in the YUKTI folder and in Downloads; -DataZip <file> to name it,
#                      which also replaces an older copy). Also unpacks aleza_laptop_pdfs.zip when it
#                      is there (the PDFs + manifest.csv, needed only to ADD study material on this
#                      PC; -PdfZip <file> to name or refresh it)
#   4. Search engine   makes kb_pipeline\.venv (Python 3.12) with the office PC's exact packages
#   5. Yukti 360 .env  turns off lines that point Aleza at the office PC (kept as comments; .env.bak)
#
# Then: cd "CA_studio\Yukti 360"; npm run dev   - and ask the robot a question.
param([string]$DataZip = '', [string]$PdfZip = '')

$ErrorActionPreference = 'Continue'   # pip and ollama print progress on stderr; failures are checked below
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$root = Split-Path $PSScriptRoot -Parent
$env:OLLAMA_HOST = '127.0.0.1:11434'   # this script talks to the laptop's own Ollama
$api = 'http://127.0.0.1:11434'
$problems = @()

function Step($t) { Write-Host ""; Write-Host "== $t" -ForegroundColor Cyan }
function Ok($t) { Write-Host "   OK  $t" -ForegroundColor Green }
function Warn($t) { Write-Host "   !!  $t" -ForegroundColor Yellow }
function Ask($q) { try { (Read-Host "   $q (Y/N)") -match '^(y|yes)$' } catch { $false } }
function Close-Window { try { [void](Read-Host 'Press Enter to close') } catch {} }
function Get-Json($url, $sec = 5) { try { Invoke-RestMethod $url -TimeoutSec $sec } catch { $null } }

# Unpack a zip made by pack_for_laptop.ps1 into the YUKTI folder (overwrites; never writes outside it).
function Expand-Package([string]$zipPath) {
    $zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
    try {
        foreach ($e in $zip.Entries) {
            if (-not $e.Name) { continue }
            $dest = [System.IO.Path]::GetFullPath((Join-Path $root $e.FullName))
            if (-not $dest.StartsWith($root + '\', 'OrdinalIgnoreCase')) { continue }
            New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
            [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, $dest, $true)
        }
    } finally { $zip.Dispose() }
}

# Python 3.12, also right after it was installed: a new install only reaches PATH in windows opened
# later, so look where the python.org / winget installer puts it as well. Returns the command to run
# (an array, e.g. py -3.12) or $null.
function Find-Python312 {
    $cands = @()
    foreach ($l in @((Get-Command py -ErrorAction SilentlyContinue).Source, "$env:LOCALAPPDATA\Programs\Python\Launcher\py.exe", "$env:WINDIR\py.exe")) {
        if ($l -and (Test-Path $l)) { $cands += , @($l, '-3.12') }
    }
    foreach ($x in @("$env:LOCALAPPDATA\Programs\Python\Python312\python.exe", "$env:ProgramFiles\Python312\python.exe", (Get-Command python -ErrorAction SilentlyContinue).Source)) {
        if ($x -and (Test-Path $x)) { $cands += , @($x) }
    }
    foreach ($c in $cands) {
        $ver = & $c[0] $c[1..9] -c "import sys; print('%d.%d' % sys.version_info[:2])" 2>$null
        if ("$ver".Trim() -eq '3.12') { return , $c }
    }
    $null
}

Write-Host "Setting up Aleza on this PC ($env:COMPUTERNAME), repo folder: $root"
$ramGb = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
if ($ramGb -lt 8) { Warn "This PC has $ramGb GB of memory; Aleza needs about 6 GB free. Close other apps, or put ALEZA_NUM_CTX=8192 in CA_studio\Yukti 360\.env" }

# ---------------------------------------------------------------- 1. Ollama
Step "1/5 Ollama"
$ollama = (Get-Command ollama -ErrorAction SilentlyContinue).Source
if (-not $ollama) { $ollama = @("$env:LOCALAPPDATA\Programs\Ollama\ollama.exe", "$env:ProgramFiles\Ollama\ollama.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1 }
if (-not $ollama) {
    if ((Get-Command winget -ErrorAction SilentlyContinue) -and (Ask "Ollama is not installed. Install it now with winget?")) {
        winget install --id Ollama.Ollama -e --accept-package-agreements --accept-source-agreements
        $ollama = "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe"
    }
    if (-not $ollama -or -not (Test-Path $ollama)) {
        Warn "Install Ollama from https://ollama.com/download , start it, then run this script again."
        Close-Window; exit 1
    }
}
# An OLLAMA_HOST setting that names another PC (e.g. the office PC, 192.168.1.16) stops Ollama from
# starting on this one. 0.0.0.0 / 127.0.0.1 / localhost are fine.
foreach ($scope in 'User', 'Machine') {
    $h = [Environment]::GetEnvironmentVariable('OLLAMA_HOST', $scope)
    if ($h -and $h -notmatch '^(https?://)?(0\.0\.0\.0|127\.0\.0\.1|localhost|\[?::1?\]?)(:\d+)?/?$') {
        Warn "OLLAMA_HOST=$h (Windows $scope setting) points at another PC, so Ollama cannot run on this one."
        if ($scope -eq 'User' -and (Ask "Remove that setting so Ollama runs on this PC?")) {
            [Environment]::SetEnvironmentVariable('OLLAMA_HOST', $null, 'User')
            if (-not (Get-Json "$api/api/version")) { Get-Process 'ollama app', 'ollama' -ErrorAction SilentlyContinue | Stop-Process -Force }
            Ok "removed; Ollama starts again below with the right setting"
        } else {
            Warn "To fix: [Environment]::SetEnvironmentVariable('OLLAMA_HOST', `$null, '$scope'), quit Ollama (tray icon), run this again."
            $problems += 'OLLAMA_HOST'
        }
    }
}
if (-not (Get-Json "$api/api/version")) {
    Write-Host "   starting Ollama ..."
    $app = Join-Path (Split-Path $ollama) 'ollama app.exe'
    if (Test-Path $app) { Start-Process $app } else { Start-Process $ollama -ArgumentList 'serve' -WindowStyle Hidden }
    for ($i = 0; $i -lt 30 -and -not (Get-Json "$api/api/version"); $i++) { Start-Sleep 2 }
}
$v = Get-Json "$api/api/version"
if (-not $v) { Warn "Ollama is installed but not answering at $api. Open the Ollama app, then run this again."; Close-Window; exit 1 }
Ok "Ollama $($v.version)"

# ---------------------------------------------------------------- 2. Model
Step "2/5 Model 'aleza'"
$names = @((Get-Json "$api/api/tags" 15).models.name)
if ($names -contains 'aleza:latest') { Ok "aleza is already here" }
else {
    if ($names -notcontains 'qwen3.5:4b') {
        Write-Host "   downloading qwen3.5:4b (about 3.4 GB, once) ..."
        & $ollama pull qwen3.5:4b
        if ($LASTEXITCODE) { Warn "download failed; check the internet connection and run this again"; Close-Window; exit 1 }
    }
    & $ollama create aleza -f (Join-Path $PSScriptRoot 'Modelfile')
    if ($LASTEXITCODE) { Warn "could not build aleza"; Close-Window; exit 1 }
    Ok "aleza built from aleza\Modelfile"
}

# ---------------------------------------------------------------- 3. Study material
Step "3/5 Study material (chroma_db)"
$db = Join-Path $root 'chroma_db'
$haveDb = Test-Path (Join-Path $db 'chroma.sqlite3')
if (-not $DataZip) {
    $DataZip = @((Join-Path $root 'aleza_laptop_data.zip')) + @(Get-ChildItem "$HOME\Downloads" -Filter 'aleza_laptop_data*.zip' -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | ForEach-Object FullName) | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($haveDb) { $DataZip = '' }   # already unpacked; name the zip with -DataZip to replace it
} elseif (-not (Test-Path $DataZip)) { Warn "not found: $DataZip"; $DataZip = '' }

if ($DataZip) {
    if ($haveDb -and (Get-NetTCPConnection -State Listen -LocalPort 8765 -ErrorAction SilentlyContinue)) {
        Warn "the study-material search is running (Yukti 360 is open?). Stop npm run dev, then run this again."
        Close-Window; exit 1
    }
    Write-Host "   unpacking $DataZip ..."
    $old = "$db.old"
    if (Test-Path $old) { Remove-Item $old -Recurse -Force }
    if (Test-Path $db) { Rename-Item $db $old -ErrorAction Stop }
    Expand-Package $DataZip
    if (Test-Path (Join-Path $db 'chroma.sqlite3')) { if (Test-Path $old) { Remove-Item $old -Recurse -Force }; $haveDb = $true; Ok "study material unpacked" }
    else { if (Test-Path $old) { Rename-Item $old $db }; Warn "the zip had no chroma_db in it" }
} elseif ($haveDb) { Ok "already here" }
if (-not $haveDb) {
    Warn "not here yet. On the office PC run aleza\pack_for_laptop.ps1, copy aleza_laptop_data.zip to this"
    Warn "laptop's Downloads, and run this again. Until then Aleza answers, but not from your study material."
    $problems += 'study material'
}

# The PDFs + manifest.csv: not needed for answers, only to add or rebuild study material here.
$corpus = Join-Path $root 'corpus_active'
$haveCorpus = Test-Path (Join-Path $corpus 'manifest.csv')
if (-not $PdfZip) {
    $PdfZip = @((Join-Path $root 'aleza_laptop_pdfs.zip')) + @(Get-ChildItem "$HOME\Downloads" -Filter 'aleza_laptop_pdfs*.zip' -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | ForEach-Object FullName) | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($haveCorpus) { $PdfZip = '' }   # already unpacked; name the zip with -PdfZip to refresh it
} elseif (-not (Test-Path $PdfZip)) { Warn "not found: $PdfZip"; $PdfZip = '' }
if ($PdfZip) {
    Write-Host "   unpacking the PDFs from $PdfZip ..."
    Expand-Package $PdfZip
    $haveCorpus = Test-Path (Join-Path $corpus 'manifest.csv')
}
if ($haveCorpus) { Ok "PDFs for adding study material: $(@(Get-ChildItem $corpus -Recurse -File -Include *.pdf, *.md).Count) files in corpus_active" }
else { Write-Host "   --  no PDFs here (aleza_laptop_pdfs.zip). Aleza answers without them; only adding new study material needs them." }

# ---------------------------------------------------------------- 4. Search engine (Python)
Step "4/5 Search engine (Python 3.12 + packages)"
$venv = Join-Path $root 'kb_pipeline\.venv'
$vpy = Join-Path $venv 'Scripts\python.exe'
$check = 'import chromadb, sentence_transformers, fastmcp; print(chromadb.__version__)'
$ready = (Test-Path $vpy) -and ((& $vpy -c $check 2>$null) -eq '1.5.9')
if ($ready) { Ok "already set up" }
else {
    $py = Find-Python312
    if (-not $py -and (Get-Command winget -ErrorAction SilentlyContinue) -and (Ask "Python 3.12 is not installed. Install it now with winget?")) {
        winget install --id Python.Python.3.12 -e --accept-package-agreements --accept-source-agreements
        $py = Find-Python312
    }
    if (-not $py) { Warn "Install Python 3.12 (winget install --id Python.Python.3.12 -e, or https://www.python.org/downloads/), then run this again."; $problems += 'python' }
    else {
        Ok "using Python 3.12: $($py -join ' ')"
        if (-not (Test-Path $vpy)) { Write-Host "   making kb_pipeline\.venv ..."; & $py[0] $py[1..9] -m venv $venv }
        Write-Host "   installing packages (about 400 MB download, a few minutes) ..."
        & $vpy -m pip install --upgrade pip --quiet
        & $vpy -m pip install -r (Join-Path $PSScriptRoot 'requirements-lock.txt') --extra-index-url https://download.pytorch.org/whl/cpu
        if ((& $vpy -c $check 2>$null) -eq '1.5.9') { Ok "search engine ready" } else { Warn "package install failed (see above)"; $problems += 'python packages' }
    }
}
if ($haveDb -and (Test-Path $vpy)) {
    $count = & $vpy -c "import chromadb,sys; print(chromadb.PersistentClient(path=sys.argv[1]).get_collection('ca_kb_may2027').count())" $db 2>$null
    if ($count -match '^\d+$') { Ok "study material opens: $count passages" } else { Warn "the study material did not open"; $problems += 'chroma_db' }
}

if (Test-Path $vpy) {
    $pdftotext = & $vpy -c "import sys; sys.path.insert(0, sys.argv[1]); import ingest_chroma as i; print(i.PDFTOTEXT)" (Join-Path $root 'kb_pipeline') 2>$null
    if ("$pdftotext".Trim()) { Ok "pdftotext (reads new PDFs when you add them): $("$pdftotext".Trim())" }
    else { Write-Host "   --  pdftotext not found: adding new PDFs needs it (it comes with Git for Windows). .md notes and the user guide work without it." }
}

# ---------------------------------------------------------------- 5. Yukti 360 .env
Step "5/5 Yukti 360 settings (.env)"
$envFile = Join-Path $root 'CA_studio\Yukti 360\.env'
if (Test-Path $envFile) {
    $lines = [System.IO.File]::ReadAllLines($envFile)
    $changed = $false
    $lines = foreach ($l in $lines) {
        if ($l -match '^\s*(ALEZA_OLLAMA_HOST|ALEZA_RAG_URL)\s*=\s*(\S+)' -and $Matches[2] -notmatch '127\.0\.0\.1|localhost|\[::1\]') {
            $changed = $true; "# (office PC - off so this PC uses its own Aleza) $l"
        } else { $l }
    }
    if ($changed) {
        Copy-Item $envFile "$envFile.bak" -Force
        [System.IO.File]::WriteAllLines($envFile, [string[]]$lines, (New-Object System.Text.UTF8Encoding $false))
        Ok "turned off the lines pointing at the office PC (old file kept as .env.bak)"
    } else { Ok "nothing to change" }
} else { Ok "no .env here (Aleza uses this PC's own Ollama by default)" }

# ---------------------------------------------------------------- Test
Step "Test: asking aleza one short question (the first answer loads the model: up to a minute)"
try {
    $body = @{ model = 'aleza'; stream = $false; think = $false; options = @{ num_predict = 20 }
               messages = @(@{ role = 'user'; content = 'Reply with just: Aleza is ready' }) } | ConvertTo-Json -Depth 5
    $r = Invoke-RestMethod "$api/api/chat" -Method Post -Body $body -ContentType 'application/json' -TimeoutSec 300
    Ok "aleza says: $($r.message.content.Trim())"
} catch { Warn "aleza did not answer: $($_.Exception.Message)"; $problems += 'model test' }

Write-Host ""
if ($problems.Count) { Write-Host "Almost done - still to fix: $($problems -join ', ') (see the !! lines above)." -ForegroundColor Yellow }
else { Write-Host "All set. Aleza now runs on this PC by itself." -ForegroundColor Green }
Write-Host 'Start Yukti 360:  cd "CA_studio\Yukti 360"  then  npm run dev   (restart it if it was running)'
Close-Window
