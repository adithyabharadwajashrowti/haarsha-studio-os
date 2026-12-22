<#
  Studio OS PC agent (Haarsha Architects)
  Runs quietly on an office PC while someone is logged in, and reports how the PC was used today
  to Studio OS: which apps and known websites were active, for how many minutes, and the first and
  last activity of the day.

  What it records: the active app's name (AutoCAD, Excel...), and for web browsers only a known
  site label (Instagram, YouTube, WhatsApp Web...) worked out from the tab title. Time counts only
  while someone is using the PC (no keyboard or mouse for 5 minutes = idle, not counted).
  What it never records: screenshots, keystrokes, window titles, file names, messages or websites
  outside the known list (those count as "Chrome (other sites)" and similar).

  A tray icon shows while it runs, so the person at the PC can always see that usage is recorded.

  Works with Windows PowerShell 5.1 (built into Windows 10 and 11). Nothing else to install.
  Usage:  powershell -NoProfile -ExecutionPolicy Bypass -File agent.ps1
          -Simulate       use sample activity instead of reading Windows (for testing anywhere)
          -Ticks N        stop after N checks (for testing)
#>
param(
  [string]$ConfigPath = '',
  [switch]$Simulate,
  [int]$Ticks = 0,
  [string]$DataDir = ''
)

$ErrorActionPreference = 'Stop'
$AgentVersion = '1.0.1'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $ConfigPath) { $ConfigPath = Join-Path $Here 'agent.config.json' }
$Cfg = Get-Content -Raw -Path $ConfigPath | ConvertFrom-Json
function Get-Setting($name, $default) { if ($null -ne $Cfg.$name -and "$($Cfg.$name)" -ne '') { return $Cfg.$name } return $default }
$Interval = [int](Get-Setting 'intervalSeconds' 10)
$IdleLimitMs = [int](Get-Setting 'idleMinutes' 5) * 60000
$UploadEvery = [int](Get-Setting 'uploadMinutes' 5) * 60
if (-not $DataDir) {
  $base = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $Here 'local' }
  $DataDir = Join-Path $base 'StudioOS\pc-agent'
}
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
$LogFile = Join-Path $DataDir 'agent.log'
$IsWin = ($env:OS -eq 'Windows_NT')

function Write-Log([string]$msg) {
  try {
    if ((Test-Path $LogFile) -and ((Get-Item $LogFile).Length -gt 1MB)) { Move-Item -Force $LogFile ($LogFile + '.old') }
    Add-Content -Path $LogFile -Value ("{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg)
  } catch { }
}

# ---------- one copy per Windows user ----------
$mutex = New-Object System.Threading.Mutex($false, 'Local\StudioOS-PCAgent')
if (-not $mutex.WaitOne(0)) { Write-Log 'Already running for this user; exiting.'; exit 0 }

# ---------- reading Windows ----------
if ($IsWin -and -not $Simulate) {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class StudioOSWin {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
  public static uint IdleMs() {
    LASTINPUTINFO l = new LASTINPUTINFO(); l.cbSize = (uint)Marshal.SizeOf(l);
    if (!GetLastInputInfo(ref l)) return 0;
    return unchecked((uint)Environment.TickCount - l.dwTime);
  }
  public static uint ForegroundPid() { IntPtr h = GetForegroundWindow(); if (h == IntPtr.Zero) return 0; uint pid; GetWindowThreadProcessId(h, out pid); return pid; }
  public static string ForegroundTitle() { IntPtr h = GetForegroundWindow(); if (h == IntPtr.Zero) return ""; StringBuilder s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
}
'@
}

# ---------- what counts as which app ----------
$AppNames = @{
  'acad' = 'AutoCAD'; 'revit' = 'Revit'; 'sketchup' = 'SketchUp'; 'lumion' = 'Lumion'; 'enscape' = 'Enscape'; 'rhino' = 'Rhino'; '3dsmax' = '3ds Max'
  'photoshop' = 'Photoshop'; 'illustrator' = 'Illustrator'; 'indesign' = 'InDesign'; 'acrobat' = 'Acrobat'; 'acrord32' = 'Acrobat'
  'excel' = 'Excel'; 'winword' = 'Word'; 'powerpnt' = 'PowerPoint'; 'outlook' = 'Outlook'; 'olk' = 'Outlook'; 'onenote' = 'OneNote'
  'teams' = 'Teams'; 'ms-teams' = 'Teams'; 'zoom' = 'Zoom'; 'tally' = 'Tally'; 'tallyprime' = 'Tally'; 'anydesk' = 'AnyDesk'
  'whatsapp' = 'WhatsApp'; 'whatsapp.root' = 'WhatsApp'; 'telegram' = 'Telegram'; 'spotify' = 'Spotify'; 'vlc' = 'VLC'
  'explorer' = 'File Explorer'; 'notepad' = 'Notepad'
}
$Browsers = @{ 'chrome' = 'Chrome'; 'msedge' = 'Edge'; 'firefox' = 'Firefox'; 'brave' = 'Brave'; 'opera' = 'Opera' }
# known sites, matched against the browser tab title; first match wins. The title itself is never stored.
$Sites = @(
  @('WhatsApp', 'WhatsApp Web'), @('Instagram', 'Instagram'), @('YouTube', 'YouTube'), @('Facebook', 'Facebook'),
  @('Netflix', 'Netflix'), @('Hotstar', 'Hotstar'), @('Prime Video', 'Prime Video'), @('Reddit', 'Reddit'), @('Snapchat', 'Snapchat'),
  @(' / X$|Twitter', 'X (Twitter)'), @('LinkedIn', 'LinkedIn'), @('Pinterest', 'Pinterest'), @('Amazon', 'Amazon'), @('Flipkart', 'Flipkart'), @('Myntra', 'Myntra'),
  @('Studio OS', 'Studio OS'), @('Gmail| - Mail', 'Gmail'), @('Google Drive|Google Docs|Google Sheets|Google Slides', 'Google Drive'), @('Google Maps', 'Google Maps'),
  @('ArchDaily|Dezeen|Architectural Digest|designboom|Archello', 'Design reference'), @('ChatGPT|Claude|Gemini', 'AI assistant'),
  @('Tally', 'Tally'), @('Bank|NetBanking', 'Banking')
)
foreach ($s in @(Get-Setting 'extraSites' @())) { $Sites = @(, @($s.match, $s.label)) + $Sites }
foreach ($a in @(Get-Setting 'extraApps' @())) { $AppNames[$a.process.ToLower()] = $a.label }

function Get-Label([string]$proc, [string]$title) {
  $p = $proc.ToLower() -replace '\.exe$', ''
  if ($p -in @('lockapp', 'logonui', 'screensaver', '')) { return $null }
  if ($Browsers.ContainsKey($p)) {
    foreach ($s in $Sites) { if ($title -match $s[0]) { return $s[1] } }
    return "$($Browsers[$p]) (other sites)"
  }
  if ($AppNames.ContainsKey($p)) { return $AppNames[$p] }
  # Microsoft Store apps (like the WhatsApp app) all run inside ApplicationFrameHost; tell them apart by the app's name in the title
  if ($p -eq 'applicationframehost') {
    if ($title -match 'WhatsApp') { return 'WhatsApp' }
    foreach ($s in $Sites) { if ($title -match $s[0]) { return $s[1] } }
    return 'Windows app'
  }
  if ($p -in @('shellexperiencehost', 'searchhost', 'searchapp', 'startmenuexperiencehost', 'textinputhost', 'systemsettings')) { return 'Windows' }
  return (Get-Culture).TextInfo.ToTitleCase($p)
}

# sample activity for -Simulate
$SimPlan = @(@('acad', 'Drawing1.dwg - AutoCAD'), @('acad', 'A-101.dwg'), @('chrome', 'Instagram'), @('excel', 'BOQ.xlsx'), @('chrome', 'WhatsApp'), @('chrome', 'Some site - Google Chrome'), @('revit', 'Model'), @('idle', ''))
$SimIdx = 0
function Read-Activity {
  if ($Simulate -or -not $IsWin) {
    $x = $SimPlan[$script:SimIdx % $SimPlan.Count]; $script:SimIdx++
    if ($x[0] -eq 'idle') { return @{ idle = $true } }
    return @{ idle = $false; proc = $x[0]; title = $x[1] }
  }
  if ([StudioOSWin]::IdleMs() -ge $IdleLimitMs) { return @{ idle = $true } }
  $pid2 = [StudioOSWin]::ForegroundPid()
  if ($pid2 -eq 0) { return @{ idle = $true } }
  $proc = ''
  try { $proc = (Get-Process -Id $pid2 -ErrorAction Stop).ProcessName } catch { return @{ idle = $true } }
  return @{ idle = $false; proc = $proc; title = [StudioOSWin]::ForegroundTitle() }
}

# ---------- today's totals, kept on disk so a restart doesn't lose them ----------
function DayFile([string]$day) { Join-Path $DataDir "day-$day.json" }
function New-Day([string]$day) { @{ day = $day; first = ''; last = ''; seconds = @{}; sent = $false; sentAt = '' } }
function Read-Day([string]$day) {
  $f = DayFile $day
  if (-not (Test-Path $f)) { return New-Day $day }
  try {
    $j = Get-Content -Raw $f | ConvertFrom-Json
    $d = New-Day $day; $d.first = "$($j.first)"; $d.last = "$($j.last)"; $d.sent = [bool]$j.sent; $d.sentAt = "$($j.sentAt)"
    foreach ($p in $j.seconds.PSObject.Properties) { $d.seconds[$p.Name] = [int]$p.Value }
    return $d
  } catch { Write-Log "Could not read $f, starting fresh: $_"; return New-Day $day }
}
function Save-Day($d) { ($d | ConvertTo-Json -Depth 4) | Set-Content -Encoding UTF8 -Path (DayFile $d.day) }

# ---------- sending ----------
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }
function Send-Day($d) {
  $apps = @{}
  foreach ($k in $d.seconds.Keys) { $m = [math]::Round($d.seconds[$k] / 60); if ($m -ge 1) { $apps[$k] = [int]$m } }
  if (-not $d.first) { return $true }   # nothing used yet
  $body = @{ p_token = "$($Cfg.deviceToken)"; p_user = "$env:USERNAME"; p_day = $d.day; p_first = $d.first; p_last = $d.last; p_apps = $apps; p_agent = "pc-agent $AgentVersion" } | ConvertTo-Json -Depth 4 -Compress
  if (-not $Cfg.supabaseUrl) { Add-Content -Path (Join-Path $DataDir 'outbox.log') -Value $body; return $true }
  $url = ($Cfg.supabaseUrl.TrimEnd('/')) + '/rest/v1/rpc/pc_report'
  try {
    $null = Invoke-RestMethod -Method Post -Uri $url -TimeoutSec 20 -ContentType 'application/json; charset=utf-8' `
      -Headers @{ apikey = "$($Cfg.supabaseAnonKey)"; Authorization = "Bearer $($Cfg.supabaseAnonKey)" } -Body ([Text.Encoding]::UTF8.GetBytes($body))
    return $true
  } catch {
    $msg = "$_"; if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $msg = $_.ErrorDetails.Message }
    Write-Log ("Upload for $($d.day) failed (will retry): " + ("$msg" -replace "\s+", " ").Trim())
    return $false
  }
}
function Send-Pending([string]$today) {
  Save-Day $script:Day
  Get-ChildItem -Path $DataDir -Filter 'day-*.json' | Sort-Object Name | ForEach-Object {
    $day = $_.BaseName.Substring(4)
    $d = if ($day -eq $today) { $script:Day } else { Read-Day $day }
    if ($day -ne $today -and $d.sent) { if ($_.LastWriteTime -lt (Get-Date).AddDays(-30)) { Remove-Item $_.FullName }; return }
    if (Send-Day $d) { if ($day -ne $today) { $d.sent = $true; $d.sentAt = (Get-Date -Format 's'); Save-Day $d } }
  }
}

# ---------- tray icon (Windows only), so the person at the PC can always see it ----------
$Tray = $null; $PumpSb = $null
# Windows-only parts are compiled only on Windows, so the agent can also be tested elsewhere with -Simulate
$TraySetup = @'

  try {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $script:Tray = New-Object System.Windows.Forms.NotifyIcon
    $script:Tray.Icon = [System.Drawing.SystemIcons]::Information
    $script:Tray.Text = 'Studio OS: app usage on this PC is recorded for studio reports'
    $menu = New-Object System.Windows.Forms.ContextMenuStrip
    $null = $menu.Items.Add('What is recorded?', $null, {
      [System.Windows.Forms.MessageBox]::Show("Studio OS records which apps are in use on this office PC and for how long, plus a few known websites (for example Instagram or WhatsApp Web), and the first and last activity of the day.`n`nIt does not record screenshots, keystrokes, window titles, files or messages.`n`nReports are seen only by the principal and the studio administrator.", 'Studio OS', 'OK', 'Information') | Out-Null })
    $script:Tray.ContextMenuStrip = $menu
    $script:Tray.Visible = $true
    $noticeFile = Join-Path $DataDir 'notice.txt'
    if (-not (Test-Path $noticeFile) -or ((Get-Content $noticeFile -Raw).Trim() -ne (Get-Date -Format 'yyyy-MM-dd'))) {
      $script:Tray.ShowBalloonTip(8000, 'Studio OS', 'App usage on this office PC is recorded for studio reports. Right-click this icon to see what is recorded.', 'Info')
      Set-Content -Path $noticeFile -Value (Get-Date -Format 'yyyy-MM-dd')
    }
  } catch { Write-Log "Tray icon unavailable: $_"; $script:Tray = $null }

'@
if ($IsWin) { . ([scriptblock]::Create($TraySetup)); if ($Tray) { $PumpSb = [scriptblock]::Create('[System.Windows.Forms.Application]::DoEvents()') } }
function Pump { if ($PumpSb) { & $PumpSb } }

# ---------- main loop ----------
Write-Log "Started (version $AgentVersion, user $env:USERNAME, every $Interval s, idle after $($IdleLimitMs / 60000) min)"
$today = Get-Date -Format 'yyyy-MM-dd'
$Day = Read-Day $today
$lastSave = Get-Date; $lastSend = (Get-Date).AddSeconds(-$UploadEvery + 30)   # first upload 30 s after start
$n = 0
try {
  while ($true) {
    $now = Get-Date
    $d = $now.ToString('yyyy-MM-dd')
    if ($d -ne $Day.day) { Save-Day $Day; Write-Log "New day $d"; $Day = New-Day $d }
    $a = $null
    try { $a = Read-Activity } catch { Write-Log "Read failed: $_"; $a = @{ idle = $true } }
    if (-not $a.idle) {
      $label = Get-Label $a.proc $a.title
      if ($label) {
        if (-not $Day.seconds.ContainsKey($label)) { $Day.seconds[$label] = 0 }
        $Day.seconds[$label] += $Interval
        $hm = $now.ToString('HH:mm'); if (-not $Day.first) { $Day.first = $hm }; $Day.last = $hm
      }
    }
    if (($now - $lastSave).TotalSeconds -ge 60 -or $Simulate) { Save-Day $Day; $lastSave = $now }
    if (($now - $lastSend).TotalSeconds -ge $UploadEvery -or ($Simulate -and $n % 4 -eq 3)) { Send-Pending $d; $lastSend = $now }
    $n++
    if ($Ticks -gt 0 -and $n -ge $Ticks) { break }
    if ($Simulate) { Start-Sleep -Milliseconds 50 } else { for ($i = 0; $i -lt $Interval; $i++) { Pump; Start-Sleep -Seconds 1 } }
  }
} finally {
  Save-Day $Day
  try { Send-Pending $Day.day } catch { }
  if ($Tray) { $Tray.Visible = $false; $Tray.Dispose() }
  Write-Log 'Stopped'
  $mutex.ReleaseMutex()
}
