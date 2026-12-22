# Studio OS PC agent

A small app for the office PCs. It reports how each PC is used to Studio OS → **Office PCs**, where there are daily, weekly and monthly reports for each person. It replaces paid tools like DeskTime. There are no licence fees; it only uses the studio's existing database.

## What it records, and what it doesn't

**It records:**
- which app is in use (AutoCAD, Revit, Excel, Outlook, WhatsApp and so on)
- in web browsers, a few known sites only: Instagram, YouTube, WhatsApp Web, Facebook, Netflix, Amazon, Gmail, Google Drive, ArchDaily and similar. Every other site counts as "Chrome (other sites)".
- active minutes per app. Time stops counting after 5 minutes without keyboard or mouse use, and while the PC is locked.
- the first and last activity of each day

**It never records:** screenshots, keystrokes, window or tab titles, file names, documents, emails, messages, or anything on phones.

**It isn't hidden:** an icon sits in the taskbar tray while it runs. Right-clicking it explains what is recorded, and a notice pops up once a day.

**Who can see the reports:** only the principal and the studio administrator. The database enforces this.

## Before installing: tell the team
In Studio OS → Office PCs, click **Copy the staff notice**. Fill in the blanks (date, how long data is kept, contact person), then share it with the team and get it signed. Employees must be told about monitoring before it starts. Have the studio's lawyer or CA look at the notice once.

## One-time setup (Adithya)
1. In Supabase → SQL Editor, run `0003_pc_agent.sql`, then `0004_hardening.sql`. Already done for the live project.
2. `studio.json` is already filled in with the studio project's URL and public key. Never put the service key here.

## Installing on each PC (about 3 minutes per PC)
1. In Studio OS → **Office PCs** → **Add a PC**: name it (e.g. PC-03), choose who uses it, and copy the device token it shows.
   - **Shared PC:** leave "Used by" empty and list the Windows user names instead, e.g. `ananya = Ananya`.
2. Copy this whole `pc-agent` folder to the PC (USB or shared drive). If Windows blocks it, right-click the zip → Properties → Unblock before extracting.
3. Double-click **install.cmd**, allow administrator access, and paste the token.
4. Sign out and back in. A tray icon appears, and within 5 minutes the PC shows "Reporting now" in Office PCs.

## Checking a PC
Double-click **check.cmd** on the PC. It shows whether the agent is installed, running and able to reach the database, plus today's minutes per app and the latest log lines.

## Day-to-day behaviour
- **When it starts:** automatically whenever anyone signs in, without admin rights.
- **Reporting:** every 5 minutes. With no internet, it keeps the day's totals on the PC and sends them when the connection is back, up to 7 days later.
- **If it stops:** a PC that hasn't reported for 2 days shows up in Harsha's Action Centre.
- **Changing or removing a PC:**
  - Lost token: **New token** makes a fresh one, and the old one stops working at once. Then run `install.cmd` again with the new token.
  - Removing: run `uninstall.cmd` on the PC, then delete the PC in Office PCs.

## How it works
- `agent.ps1` is plain Windows PowerShell 5.1, built into Windows 10 and 11, so there's nothing to install. It runs as a scheduled task at sign-in.
- **Security:**
  - Each PC holds only its own device token, and the database stores only a hash of it.
  - With that token, the agent can call one function, `pc_report`, to add its own minutes.
  - The function checks the numbers (at most 24 hours a day, at most 7 days back) and merges them into that person's day. A person using two PCs is counted correctly.
- **Local files:**
  - daily totals: `%LOCALAPPDATA%\StudioOS\pc-agent\day-YYYY-MM-DD.json`
  - log: `%LOCALAPPDATA%\StudioOS\pc-agent\agent.log`
- **Settings** (in `agent.config.json`, written by the installer):
  - `intervalSeconds` (default 10)
  - `idleMinutes` (default 5)
  - `uploadMinutes` (default 5)
  - `extraApps`, e.g. `[{"process": "archicad", "label": "ArchiCAD"}]`
  - `extraSites`, e.g. `[{"match": "Houzz", "label": "Houzz"}]`

## Troubleshooting
- **"Windows protected your PC"**: click More info → Run anyway, or Unblock the zip before extracting.
- **Antivirus quarantines agent.ps1**: add `C:\ProgramData\StudioOS\pc-agent` as an exception.
- **Install fails with a red message**: take a photo of it. The install window now stays open on errors.
- **Not reporting**: run check.cmd. "Cannot reach the studio database" means the PC's internet, or a wrong URL or key in studio.json.
- **A black window flashes for a moment at sign-in**: this is normal. That's the agent starting hidden.

## Tested so far
- **Agent:** run in simulation against the real database function, on PostgreSQL 16. Sending, the totals being merged on the server, retrying after a wrong token, and catching up on a previous day's unsent file all worked.
- **Database function:** rejects unknown tokens, more than 24 hours in a day, out-of-range days, bad times and unassigned PCs. A junior can't see device or usage data.
- **Dashboard:** adding a PC creates a token whose stored hash matches. Shared-PC user lists, new tokens, removing a PC and live reports appearing on the Office PCs page all work.

**Not tested yet: a real Windows PC.** Install it on one office PC first and check a full day before installing on the rest:
- the tray icon and the daily notice
- idle and lock detection
- the sign-in task
