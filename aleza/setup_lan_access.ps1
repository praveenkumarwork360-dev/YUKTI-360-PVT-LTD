# Share this PC's Aleza with your other PC on the same Wi-Fi (run once, on the MAIN PC: the one
# with Ollama, the "aleza" model and the study material).
#
#   Right-click this file > Run with PowerShell, and click Yes on the Windows prompt.
#   To undo:  powershell -ExecutionPolicy Bypass -File setup_lan_access.ps1 -Undo
#
# What it does:
#   1. OLLAMA_HOST=0.0.0.0 for your Windows user, so Ollama listens on the local network too
#      (restart the Ollama app afterwards). The Yukti 360 dev server on this PC also needs
#      ALEZA_RAG_LISTEN=0.0.0.0 in CA_studio\Yukti 360\.env to share the study-material search.
#   2. Windows Firewall: switches OFF the automatic inbound "Block" rules Windows made for
#      ollama.exe and python.exe (a Block rule beats any Allow rule), and adds two Allow rules
#      for Aleza's ports, from your local network only - never from the internet:
#        "Aleza: Ollama (local network)"                 TCP 11434
#        "Aleza: study-material search (local network)"  TCP 8765
param([switch]$Undo)

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"") + $(if ($Undo) { '-Undo' } else { @() })
    try { Start-Process powershell.exe -Verb RunAs -ArgumentList $argList -ErrorAction Stop }
    catch { Write-Host "Not changed: the Windows administrator prompt was declined." -ForegroundColor Yellow; Read-Host 'Press Enter to close' }
    exit
}

$rules = @(@{ Name = 'Aleza: Ollama (local network)'; Port = 11434 },
           @{ Name = 'Aleza: study-material search (local network)'; Port = 8765 })
$autoBlocks = Get-NetFirewallRule -DisplayName 'ollama.exe', 'python.exe' -ErrorAction SilentlyContinue |
    Where-Object { $_.Action -eq 'Block' -and $_.Direction -eq 'Inbound' }

if ($Undo) {
    $rules | ForEach-Object { Get-NetFirewallRule -DisplayName $_.Name -ErrorAction SilentlyContinue | Remove-NetFirewallRule }
    $autoBlocks | Enable-NetFirewallRule
    [Environment]::SetEnvironmentVariable('OLLAMA_HOST', $null, 'User')
    Write-Host "Undone: Aleza is reachable from this PC only again (restart the Ollama app)." -ForegroundColor Green
} else {
    [Environment]::SetEnvironmentVariable('OLLAMA_HOST', '0.0.0.0', 'User')
    $autoBlocks | Disable-NetFirewallRule
    foreach ($r in $rules) {
        Get-NetFirewallRule -DisplayName $r.Name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
        New-NetFirewallRule -DisplayName $r.Name -Direction Inbound -Action Allow -Protocol TCP `
            -LocalPort $r.Port -RemoteAddress LocalSubnet -Profile Any | Out-Null
    }
    $ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' } |
           Select-Object -First 1).IPAddress
    Write-Host "Done: switched off $(@($autoBlocks).Count) automatic block rule(s), added 2 local-network allow rules." -ForegroundColor Green
    Write-Host ""
    Write-Host "On your other PC, put these two lines in CA_studio\Yukti 360\.env (then npm run dev):"
    Write-Host "  ALEZA_OLLAMA_HOST=http://${ip}:11434"
    Write-Host "  ALEZA_RAG_URL=http://${ip}:8765"
    Write-Host "(or use this PC's name instead of the address: http://$($env:COMPUTERNAME):11434)"
}
"$(if ($Undo) { 'undo' } else { 'ok' }) $(Get-Date -Format s)" | Out-File (Join-Path $PSScriptRoot 'logs\lan_access.log') -Encoding utf8 -ErrorAction SilentlyContinue
Read-Host 'Press Enter to close'
