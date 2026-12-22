<#
 run_aleza.ps1 - one-command launcher for Aleza, the local CA assistant.

   run_aleza.bat                       chat ("exit" quits)
   run_aleza.bat "your question"       ask once
   run_aleza.bat -v "your question"    also show tool calls and the PDF pages used
   run_aleza.bat --check               run the pre-flight checks only
   run_aleza.bat --test                run the end-to-end tests
   run_aleza.bat --eval [--only S4,S8] beginner + practising-CA scenario evaluation
 (or: powershell -ExecutionPolicy Bypass -File <YUKTI folder>\aleza\run_aleza.ps1 [same arguments])

 Pre-flight checks - the launcher stops with a message if one fails:
   1. the Python venv <YUKTI folder>\kb_pipeline\.venv exists (E:\YUKTI on the office PC)
   2. Ollama answers on http://localhost:11434 (starts "ollama serve" hidden if it is not running)
   3. Ollama listens on this PC only (127.0.0.1 / ::1), not on the network
   4. no Ollama account is signed in and Ollama cloud ("turbo") is off (app settings, read-only)
   5. the model (ALEZA_MODEL, default aleza = qwen3.5:4b via aleza\Modelfile) is local and supports tool calling
   6. cloud / LLM API-key variables are removed from Aleza's environment (this window only)

 If the Ollama app shows a welcome / sign-in screen, click "No thanks, I'll use Ollama locally".
 Aleza needs no account and no API key.
#>
$ErrorActionPreference = "Stop"
$Root   = Split-Path $PSScriptRoot -Parent   # the YUKTI folder, wherever this repo is
$Venv   = Join-Path $Root "kb_pipeline\.venv\Scripts\python.exe"
$Ollama = Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama.exe"
$Url    = "http://localhost:11434"
$Model  = if ($env:ALEZA_MODEL) { $env:ALEZA_MODEL } else { "aleza" }
$Strict = $env:ALEZA_ALLOW_REMOTE -ne "1"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$env:PYTHONIOENCODING = "utf-8"
# The office PC keeps Ollama's models in the YUKTI folder; any other PC uses Ollama's own default.
$LocalModels = Join-Path $Root ".ollama\models"
if (-not $env:OLLAMA_MODELS -and (Test-Path $LocalModels)) { $env:OLLAMA_MODELS = $LocalModels }

function Stop-Launch([string]$Msg) { Write-Host "  FAIL  $Msg" -ForegroundColor Red; exit 2 }
function Write-Ok([string]$Msg)    { Write-Host "  ok    $Msg" -ForegroundColor Green }
function Write-Warn([string]$Msg)  { Write-Host "  warn  $Msg" -ForegroundColor Yellow }
function Get-OllamaVersion { try { Invoke-RestMethod "$Url/api/version" -TimeoutSec 3 } catch { $null } }

Write-Host "Aleza pre-flight (local only)"

# 1. Python venv that reads chroma_db
if (-not (Test-Path $Venv)) { Stop-Launch "Python venv not found: $Venv" }
Write-Ok "Python venv: $Venv"

# 2. Ollama running on localhost:11434 (start it hidden if needed)
$ver = Get-OllamaVersion
if (-not $ver) {
    if (-not (Test-Path $Ollama)) { Stop-Launch "Ollama is not installed ($Ollama)" }
    Write-Host "        starting Ollama locally (ollama serve, hidden) ..."
    Start-Process -FilePath $Ollama -ArgumentList "serve" -WindowStyle Hidden
    for ($i = 0; $i -lt 20 -and -not $ver; $i++) { Start-Sleep -Seconds 1; $ver = Get-OllamaVersion }
    if (-not $ver) {
        Stop-Launch ("Ollama did not start on $Url. Open Ollama from the Start menu (if it asks you " +
                     "to sign in, click ""No thanks, I'll use Ollama locally""), then run this again.")
    }
}
Write-Ok "Ollama $($ver.version) is answering on $Url"

# 3. Listening on this PC only
$listen = @(Get-NetTCPConnection -LocalPort 11434 -State Listen -ErrorAction SilentlyContinue |
            Select-Object -ExpandProperty LocalAddress -Unique)
$exposed = @($listen | Where-Object { $_ -notin @("127.0.0.1", "::1") })
# Sharing with your own other PC on the local network is deliberate when OLLAMA_HOST=0.0.0.0 is
# set for your user (the firewall rules "Aleza: ... (local network)" allow only your local network).
$lanShare = [Environment]::GetEnvironmentVariable("OLLAMA_HOST", "User") -like "0.0.0.0*"
if ($exposed.Count -and $Strict -and -not $lanShare) {
    Stop-Launch ("Ollama listens on $($exposed -join ', ') (reachable from the network). Turn off " +
                 "'Expose Ollama to the network' in Ollama Settings and unset OLLAMA_HOST.")
} elseif (-not $listen.Count) { Write-Warn "could not read Ollama's listening address" }
elseif ($exposed.Count) { Write-Ok "shared on your local network ($($listen -join ', ')) for your other PC (OLLAMA_HOST=0.0.0.0); not reachable from the internet" }
else { Write-Ok "listening on this PC only ($($listen -join ', '))" }

# 4. No Ollama account signed in, cloud ("turbo") off - Ollama app settings, opened read-only
$db = Join-Path $env:LOCALAPPDATA "Ollama\db.sqlite"
if (Test-Path $db) {
    $py = "import sqlite3,sys,pathlib;c=sqlite3.connect(pathlib.Path(sys.argv[1]).as_uri()+'?mode=ro',uri=True);" +
          "u=[r[0] for r in c.execute('select email from users') if r[0]];" +
          "t=c.execute('select turbo_enabled from settings').fetchone();" +
          "print(('signed-in' if u else 'none')+' '+str(t[0] if t else 0))"
    $state = (& $Venv -I -c $py $db 2>$null)
    if ($LASTEXITCODE -ne 0 -or -not $state) { Write-Warn "could not read the Ollama app settings" }
    else {
        $account, $turbo = "$state".Trim() -split ' '
        if ($account -eq "signed-in" -and $Strict) {
            Stop-Launch "an Ollama account is signed in. Sign out in the Ollama app; Aleza needs no account."
        }
        if ($turbo -eq "1" -and $Strict) { Stop-Launch "Ollama cloud ('turbo') is on. Turn it off in Ollama Settings." }
        Write-Ok "no Ollama account signed in; Ollama cloud is off"
    }
} else { Write-Ok "Ollama app settings not present (server-only install): no account" }

# 5. Model pulled locally, with tool calling
try {
    $show = Invoke-RestMethod "$Url/api/show" -Method Post -ContentType "application/json" `
                              -Body (@{ model = $Model } | ConvertTo-Json) -TimeoutSec 15
} catch {
    if ($Model -eq "aleza") { Stop-Launch "model aleza is not set up. Run:  & '$Ollama' create aleza -f '$PSScriptRoot\Modelfile'" }
    Stop-Launch "model $Model is not downloaded. Run:  & '$Ollama' pull $Model"
}
if ($Strict -and ($Model -match "cloud" -or $show.remote_host)) {
    Stop-Launch "$Model is an Ollama cloud model. Use a local model (default aleza)."
}
if ($show.capabilities -notcontains "tools") { Stop-Launch "$Model does not support tool calling." }
Write-Ok "model $Model is local ($($show.details.parameter_size), $($show.details.quantization_level)) with tool calling"

# 6. No cloud / LLM API keys in Aleza's environment (removed for this window only, values never shown)
$keyVars = @(Get-ChildItem Env: | Where-Object {
    $_.Name -match '(API_KEY|_TOKEN)$|^(OPENAI|GEMINI|GOOGLE_API|GROQ|ANTHROPIC|OLLAMA_API|AZURE_OPENAI|MISTRAL|COHERE)' })
foreach ($k in $keyVars) { Remove-Item "Env:$($k.Name)" }
if ($keyVars.Count) { Write-Ok "removed $($keyVars.Count) API-key variable(s) from Aleza's environment: $($keyVars.Name -join ', ')" }
else { Write-Ok "no API-key variables in the environment" }

# Start Aleza against the verified local Ollama and model
$env:ALEZA_OLLAMA_URL = $Url
$env:ALEZA_MODEL = $Model
if ($args.Count -and $args[0] -eq "--check") { Write-Host "Pre-flight passed."; exit 0 }
Write-Host ""
if ($args.Count -and $args[0] -eq "--test") { & $Venv "$PSScriptRoot\test_aleza_e2e.py" --model $Model }
elseif ($args.Count -and $args[0] -eq "--eval") {
    $rest = @($args | Select-Object -Skip 1)
    & $Venv "$PSScriptRoot\eval_scenarios.py" --model $Model @rest
}
else { & $Venv "$PSScriptRoot\aleza.py" @args }
exit $LASTEXITCODE
