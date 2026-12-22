<#
  Installs the Studio OS PC agent on this office PC. Run install.cmd (it asks for administrator rights).
  You need: this PC's device token, from Studio OS -> Office PCs -> Add a PC.
#>
param([string]$Token = '')
$ErrorActionPreference = 'Stop'
trap { Write-Host ''; Write-Host ('Install failed: ' + $_.Exception.Message) -ForegroundColor Red; Write-Host 'Take a photo of this screen and send it to Adithya.'; Read-Host 'Press Enter to close'; exit 1 }
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path

# ask for administrator rights if we don't have them
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Token `"$Token`""
  exit
}

Write-Host ''
Write-Host 'Studio OS PC agent: install' -ForegroundColor Cyan
Write-Host 'This records which apps are used on this office PC and for how long, for studio reports.'
Write-Host 'It does not record screenshots, keystrokes, window titles, files or messages.'
Write-Host ''

$studio = Get-Content -Raw (Join-Path $Here 'studio.json') | ConvertFrom-Json
if (-not $studio.supabaseUrl -or -not $studio.supabaseAnonKey) { throw 'studio.json is missing the Supabase URL or anon key. Fill it in once, then copy this folder to each PC.' }
while ($Token.Trim().Length -lt 20) { $Token = Read-Host 'Paste this PC''s device token' }
$Token = $Token.Trim()

# check the studio database can be reached from this PC
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $null = Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 -Uri ($studio.supabaseUrl.TrimEnd('/') + '/rest/v1/') -Headers @{ apikey = $studio.supabaseAnonKey }
  Write-Host 'Studio database reachable.' -ForegroundColor Green
} catch { Write-Warning "Could not reach the studio database right now ($($_.Exception.Message)). Installing anyway; the agent keeps the data and sends it when the connection is back." }

$dest = Join-Path $env:ProgramData 'StudioOS\pc-agent'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item -Force (Join-Path $Here 'agent.ps1') $dest
Unblock-File (Join-Path $dest 'agent.ps1') -ErrorAction SilentlyContinue
$cfg = [ordered]@{ supabaseUrl = $studio.supabaseUrl; supabaseAnonKey = $studio.supabaseAnonKey; deviceToken = $Token; intervalSeconds = 10; idleMinutes = 5; uploadMinutes = 5 }
($cfg | ConvertTo-Json) | Set-Content -Encoding UTF8 (Join-Path $dest 'agent.config.json')

# start for every user who signs in to this PC, hidden, with normal (not admin) rights
$taskName = 'Studio OS PC agent'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$dest\agent.ps1`""
$trigger = New-ScheduledTaskTrigger -AtLogOn
# the built-in Users group, by its fixed ID, with its name as a fallback
try { $principal = New-ScheduledTaskPrincipal -GroupId 'S-1-5-32-545' -RunLevel Limited }
catch { $principal = New-ScheduledTaskPrincipal -GroupId 'BUILTIN\Users' -RunLevel Limited }
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
try { Register-ScheduledTask -TaskName $taskName -TaskPath '\StudioOS\' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null }
catch {
  Write-Warning "Could not use the Users group ($($_.Exception.Message)). Installing for the current user only."
  $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User ([Security.Principal.WindowsIdentity]::GetCurrent().Name)
  Register-ScheduledTask -TaskName $taskName -TaskPath '\StudioOS\' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
}
if (-not (Get-ScheduledTask -TaskName $taskName -TaskPath '\StudioOS\' -ErrorAction SilentlyContinue)) { throw 'The startup task was not created. Run install.cmd again, or see the troubleshooting section in README.md.' }

Write-Host ''
Write-Host 'Installed.' -ForegroundColor Green
Write-Host 'To check it any time, double-click check.cmd in this folder.'
Write-Host 'It starts the next time someone signs in. Sign out and back in (or restart) to start it now.'
Write-Host 'A small icon appears in the taskbar tray while it runs. Within 5 minutes this PC shows as reporting in Studio OS -> Office PCs.'
