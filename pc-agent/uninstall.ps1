<# Removes the Studio OS PC agent from this PC. Run uninstall.cmd. Use -KeepData to keep the local daily files. #>
param([switch]$KeepData)
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  $extra = ''; if ($KeepData) { $extra = ' -KeepData' }
  Start-Process (Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe') -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`"$extra"
  exit
}
Unregister-ScheduledTask -TaskName 'Studio OS PC agent' -TaskPath '\StudioOS\' -Confirm:$false -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.CommandLine -like '*StudioOS\pc-agent\agent.ps1*' } | ForEach-Object { Invoke-CimMethod -InputObject $_ -MethodName Terminate | Out-Null }
# Removes only the agent's own files, and never follows a link: a user could replace their data folder with a link to
# another folder, and this runs as an administrator.
function Remove-AgentFiles([string]$dir, [string[]]$patterns) {
  if (-not (Test-Path -LiteralPath $dir)) { return }
  $it = Get-Item -LiteralPath $dir -Force
  if ($it.Attributes -band [IO.FileAttributes]::ReparsePoint) { $it.Delete(); return }   # removes the link itself only
  foreach ($p in $patterns) {
    Get-ChildItem -LiteralPath $dir -Filter $p -File -Force -ErrorAction SilentlyContinue |
      Where-Object { -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) } | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue }
  }
  if (-not (Get-ChildItem -LiteralPath $dir -Force -ErrorAction SilentlyContinue)) { Remove-Item -LiteralPath $dir -Force -ErrorAction SilentlyContinue }
}
$common = [Environment]::GetFolderPath('CommonApplicationData')
Remove-AgentFiles (Join-Path $common 'StudioOS\pc-agent') @('agent.ps1', 'agent.config.json')
Remove-AgentFiles (Join-Path $common 'StudioOS') @()
if (-not $KeepData) {
  # each Windows profile on this PC, from Windows' own list rather than guessing C:\Users
  Get-CimInstance Win32_UserProfile -ErrorAction SilentlyContinue | Where-Object { -not $_.Special -and $_.LocalPath } | ForEach-Object {
    $local = Join-Path $_.LocalPath 'AppData\Local'
    if ((Test-Path -LiteralPath $local) -and -not ((Get-Item -LiteralPath $local -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      Remove-AgentFiles (Join-Path $local 'StudioOS\pc-agent') @('day-*.json', 'day-*.json.tmp', 'agent.log', 'agent.log.old', 'notice.txt', 'outbox.log')
      Remove-AgentFiles (Join-Path $local 'StudioOS') @()
    }
  }
}
Write-Host 'Studio OS PC agent removed from this PC.' -ForegroundColor Green
Write-Host 'Remember to remove this PC in Studio OS -> Office PCs too, so its token stops working.'
