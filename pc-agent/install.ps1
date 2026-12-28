<#
  Installs the Studio OS PC agent on this office PC. Run install.cmd (it asks for administrator rights).
  You need: this PC's device token, from Studio OS -> Office PCs -> Add a PC.
#>
# The device token is only ever typed (or pasted) at the prompt, never passed on the command line.
$Token = ''
$ErrorActionPreference = 'Stop'
trap { Write-Host ''; Write-Host ('Install failed: ' + $_.Exception.Message) -ForegroundColor Red; Write-Host 'Take a photo of this screen and send it to Adithya.'; Read-Host 'Press Enter to close'; exit 1 }
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path

# ask for administrator rights if we don't have them
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  # the token is asked for again after elevation, never passed on the command line (visible to other programs, and quotes could change the command)
  Start-Process (Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe') -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  exit
}

Write-Host ''
Write-Host 'Studio OS PC agent: install' -ForegroundColor Cyan
Write-Host 'This records which apps are used on this office PC and for how long, for studio reports.'
Write-Host 'It does not record screenshots, keystrokes, window titles, files or messages.'
Write-Host ''

$studio = Get-Content -Raw (Join-Path $Here 'studio.json') | ConvertFrom-Json
if (-not $studio.supabaseUrl -or -not $studio.supabaseAnonKey) { throw 'studio.json is missing the Supabase URL or anon key. Fill it in once, then copy this folder to each PC.' }
if ("$($studio.supabaseUrl)" -notmatch '^https://[a-z0-9-]+\.supabase\.co/?$') { throw 'studio.json: the Supabase URL must look like https://<project>.supabase.co' }
if ("$($studio.supabaseAnonKey)" -notmatch '^[A-Za-z0-9_.-]{20,2048}$') { throw 'studio.json: the anon key does not look right.' }
# never the service_role key on a PC: it would bypass every rule in the database
try {
  $part = "$($studio.supabaseAnonKey)".Split('.')[1].Replace('-', '+').Replace('_', '/'); while ($part.Length % 4) { $part += '=' }
  $claims = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($part)) | ConvertFrom-Json
} catch { $claims = $null }
if ($claims -and "$($claims.role)" -ne 'anon') { throw 'studio.json holds a key that is not the public anon key. Use the anon (publishable) key, never the service_role key.' }
$Token = "$Token".Trim()
while ($Token -notmatch '^[A-Za-z0-9_-]{20,128}$') {
  if ($Token) { Write-Warning 'That does not look like a Studio OS device token (it starts with sos_). Copy it again from Studio OS -> Office PCs.' }
  $Token = "$(Read-Host 'Paste this PC''s device token')".Trim()
}

# check the studio database can be reached from this PC
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $null = Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 -Uri ($studio.supabaseUrl.TrimEnd('/') + '/rest/v1/') -Headers @{ apikey = $studio.supabaseAnonKey }
  Write-Host 'Studio database reachable.' -ForegroundColor Green
} catch { Write-Warning "Could not reach the studio database right now ($($_.Exception.Message)). Installing anyway; the agent keeps the data and sends it when the connection is back." }

# Windows' own ProgramData location, not the %ProgramData% variable (a user's environment could point that at their own folder)
$common = [Environment]::GetFolderPath('CommonApplicationData')
$top = Join-Path $common 'StudioOS'; $dest = Join-Path $top 'pc-agent'
$admins = New-Object System.Security.Principal.SecurityIdentifier('S-1-5-32-544')
foreach ($d in @($top, $dest)) {
  if (Test-Path -LiteralPath $d) {
    $it = Get-Item -LiteralPath $d -Force
    # a folder someone made in advance, or a link to somewhere else, is not trusted: Users may create folders in ProgramData
    if ($it.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "$d is a link to another folder. Delete it (as an administrator) and run install.cmd again." }
  } else { New-Item -ItemType Directory -Path $d | Out-Null }
  $o = Get-Acl -LiteralPath $d; $o.SetOwner($admins); Set-Acl -LiteralPath $d -AclObject $o
}
# Only administrators and Windows itself may change these files; everyone else can only read and run them.
# Every user's sign-in runs agent.ps1, so if a normal user could edit it they could run code as the next person to sign in.
$acl = New-Object System.Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true, $false)
$inherit = [System.Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'
$none = [System.Security.AccessControl.PropagationFlags]::None
foreach ($sid in @('S-1-5-18', 'S-1-5-32-544')) {   # SYSTEM, Administrators
  $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule((New-Object System.Security.Principal.SecurityIdentifier($sid)), 'FullControl', $inherit, $none, 'Allow')))
}
$acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule((New-Object System.Security.Principal.SecurityIdentifier('S-1-5-32-545')), 'ReadAndExecute', $inherit, $none, 'Allow')))   # Users
$acl.SetOwner($admins)
Set-Acl -LiteralPath $top -AclObject $acl
Set-Acl -LiteralPath $dest -AclObject $acl
foreach ($old in Get-ChildItem -LiteralPath $dest -Force) {   # nothing left from an earlier install or a user; links are removed, never followed
  if ($old.Attributes -band [IO.FileAttributes]::ReparsePoint) { $old.Delete() } else { Remove-Item -LiteralPath $old.FullName -Force -Recurse }
}
Copy-Item -Force (Join-Path $Here 'agent.ps1') $dest
Unblock-File (Join-Path $dest 'agent.ps1') -ErrorAction SilentlyContinue
$cfg = [ordered]@{ supabaseUrl = "$($studio.supabaseUrl)".TrimEnd('/'); supabaseAnonKey = "$($studio.supabaseAnonKey)"; deviceToken = $Token; intervalSeconds = 10; idleMinutes = 5; uploadMinutes = 5 }
($cfg | ConvertTo-Json) | Set-Content -Encoding UTF8 (Join-Path $dest 'agent.config.json')
Get-ChildItem -Path $dest -Force | ForEach-Object { $a = Get-Acl $_.FullName; $a.SetAccessRuleProtection($false, $false); Set-Acl $_.FullName $a }   # files follow the folder's rules

# start for every user who signs in to this PC, hidden, with normal (not admin) rights
$taskName = 'Studio OS PC agent'
# full path to Windows PowerShell, and no test switches: the task always runs the agent exactly as installed
$ps = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
$action = New-ScheduledTaskAction -Execute $ps -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$dest\agent.ps1`""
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
