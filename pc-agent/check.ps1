<# Checks the Studio OS PC agent on this PC and shows what it has recorded today. Run check.cmd. #>
$ok = $true
function Line($good, $text) { if ($good) { Write-Host "  OK    $text" -ForegroundColor Green } else { Write-Host "  CHECK $text" -ForegroundColor Yellow; $script:ok = $false } }
Write-Host ''; Write-Host 'Studio OS PC agent: check' -ForegroundColor Cyan; Write-Host ''
$dest = Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'StudioOS\pc-agent'
$cfgFile = Join-Path $dest 'agent.config.json'
Line (Test-Path (Join-Path $dest 'agent.ps1')) "Installed in $dest"
$cfg = $null; if (Test-Path $cfgFile) { try { $cfg = Get-Content -Raw $cfgFile | ConvertFrom-Json } catch { $cfg = $null } }
Line ($cfg -and $cfg.supabaseUrl -and $cfg.supabaseAnonKey) 'Studio database address is set'
Line ($cfg -and "$($cfg.deviceToken)" -match '^[A-Za-z0-9_-]{20,128}$') 'This PC has a device token'
$acl = $null; try { $acl = Get-Acl $dest } catch { }
$userWrite = $acl -and @($acl.Access | Where-Object { $_.IdentityReference.Value -match 'Users$|Everyone|Authenticated Users' -and "$($_.FileSystemRights)" -match 'Write|Modify|FullControl|CreateFiles' }).Count -gt 0
Line ($acl -and -not $userWrite) 'Only administrators can change the agent files'
$task = Get-ScheduledTask -TaskName 'Studio OS PC agent' -TaskPath '\StudioOS\' -ErrorAction SilentlyContinue
Line ($null -ne $task) 'Starts automatically when someone signs in'
$running = @(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.CommandLine -like '*StudioOS\pc-agent\agent.ps1*' })
Line ($running.Count -gt 0) 'Running now (if not: sign out and back in)'
if ($cfg -and $cfg.supabaseUrl) {
  try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $null = Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 -Uri ($cfg.supabaseUrl.TrimEnd('/') + '/rest/v1/') -Headers @{ apikey = $cfg.supabaseAnonKey }; Line $true 'Can reach the studio database' }
  catch { Line $false "Cannot reach the studio database: $($_.Exception.Message)" }
}
$data = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'StudioOS\pc-agent'
$today = Join-Path $data ("day-{0}.json" -f (Get-Date -Format 'yyyy-MM-dd'))
Write-Host ''
if (Test-Path $today) {
  $d = $null; try { $d = Get-Content -Raw $today | ConvertFrom-Json } catch { }
  if (-not $d -or -not $d.seconds) { Write-Host "Today's file could not be read; the agent starts a fresh one." -ForegroundColor Yellow; $d = [pscustomobject]@{ first = ''; last = ''; seconds = [pscustomobject]@{} } }
  Write-Host "Today for $env:USERNAME, first activity $($d.first), last $($d.last):" -ForegroundColor Cyan
  $d.seconds.PSObject.Properties | Sort-Object { [int]$_.Value } -Descending | ForEach-Object { Write-Host ("  {0,-28} {1,5} min" -f $_.Name, [math]::Round([int]$_.Value / 60)) }
} else { Write-Host "Nothing recorded yet today for $env:USERNAME." -ForegroundColor Yellow }
$log = Join-Path $data 'agent.log'
if (Test-Path $log) { Write-Host ''; Write-Host 'Latest log lines:' -ForegroundColor Cyan; Get-Content $log -Tail 8 | ForEach-Object { Write-Host "  $_" } }
Write-Host ''
if ($ok) { Write-Host 'All good.' -ForegroundColor Green } else { Write-Host 'Something needs a look: see the lines marked CHECK, and README.md.' -ForegroundColor Yellow }
