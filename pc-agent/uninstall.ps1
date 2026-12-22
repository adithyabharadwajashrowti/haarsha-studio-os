<# Removes the Studio OS PC agent from this PC. Run uninstall.cmd. Use -KeepData to keep the local daily files. #>
param([switch]$KeepData)
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  $extra = ''; if ($KeepData) { $extra = ' -KeepData' }
  Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`"$extra"
  exit
}
Unregister-ScheduledTask -TaskName 'Studio OS PC agent' -TaskPath '\StudioOS\' -Confirm:$false -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.CommandLine -like '*StudioOS\pc-agent\agent.ps1*' } | ForEach-Object { Invoke-CimMethod -InputObject $_ -MethodName Terminate | Out-Null }
Remove-Item -Recurse -Force (Join-Path $env:ProgramData 'StudioOS\pc-agent') -ErrorAction SilentlyContinue
if (-not $KeepData) { Get-ChildItem 'C:\Users' -Directory | ForEach-Object { Remove-Item -Recurse -Force (Join-Path $_.FullName 'AppData\Local\StudioOS\pc-agent') -ErrorAction SilentlyContinue } }
Write-Host 'Studio OS PC agent removed from this PC.' -ForegroundColor Green
Write-Host 'Remember to remove this PC in Studio OS -> Office PCs too, so its token stops working.'
