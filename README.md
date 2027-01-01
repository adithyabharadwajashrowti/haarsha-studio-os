# Haarsha Architects: website and Studio OS

This repository holds two things:

- **`website/`:** the refurbished public site for haarshaarchitects.com. See `website/README.md`.
- **`docs/`:** Studio OS, the studio's dashboard, described below. GitHub Pages serves this folder.

Website enquiries flow straight into the dashboard: see `supabase/migrations/0002_website_enquiries.sql`.

# Studio OS: live version

The dashboard for Haarsha Architects. It runs in two modes:

- **Demo mode** (default): `docs/config.js` is empty. The app uses sample data saved in the browser. This is what's on GitHub Pages today.
- **Live mode**: fill in the Supabase URL and key in `docs/config.js`. People sign in, all data is shared across phones, laptops and office PCs, changes show up for everyone within a second, and every change is recorded in an audit log.

The app is the same in both modes, so the switch is one file.

## What's in this folder

| Path | What it is |
|---|---|
| `docs/` | The website: plain HTML, CSS and JavaScript, no build step. Deploy this folder. |
| `docs/config.js` | The only file to edit when going live. |
| `docs/live.js` | Sign-in, loading the studio's data, saving changes, realtime updates. |
| `docs/data-extra.js`, `docs/views4.js` | Added after the meeting: drawing register (released vs built at site), site changes, WhatsApp feed and open questions, fee schedule and fee claimability, office PC reports, new Action Centre alerts. |
| `supabase/migrations/0001_studio_os.sql` | The database: tables, access rules by role, audit log, realtime. |
| `supabase/seed_members.sql` | Who can sign in (example). |
| `supabase/functions/whatsapp-webhook/` | Receives WhatsApp group messages and files them into the right project. |
| `pc-agent/` | The Windows app for office PCs that feeds the Office PCs reports. |
| `docs/site.js`, `docs/site-data.js`, `docs/site.css` | Site Intelligence: the project tab for rooms, workflows, inspections, AI findings, evidence, drawings, materials and reports. See `SITE-INTELLIGENCE.md`. |
| `docs/inspect.html`, `docs/inspect.js` | The inspector's phone app: guided camera inspections that keep working offline. |
| `supabase/migrations/0005_site_intelligence.sql` | Site Intelligence permissions, the Site Inspector role and private evidence storage. |
| `supabase/migrations/0009_practice_manual.sql`, `docs/practice.js`, `docs/practice2.js` | Practice manual: roles, lead/deputy/cover, drawing release, registers, escalation ladder, manual mode, reports. |
| `supabase/functions/site-analyze/` | The AI that reads inspection evidence, drawings and delivery challans. |
| `templates/Studio OS - data templates.xlsx` | The workbook the studio fills in. |
| `tools/import_studio.py` | Checks the filled workbook and loads it into the database. |
| `tools/make_templates.py`, `tools/sheets.py` | Rebuilds the workbook if columns change. |

## Going live, step by step

Create every account in the **studio's name**, with you added as an admin.

### 1. Database (about 15 minutes)
1. Create a Supabase project. Region: **Mumbai (ap-south-1)**. Plan: Pro.
2. **SQL Editor:** paste and run the files in `supabase/migrations/` in order, `0001` to `0005`. Running them again is safe.
3. **Authentication → Sign In / Providers:** turn **off** "Allow new users to sign up". Only invited people get in.
4. **Authentication → URL configuration:** set Site URL to the dashboard address (e.g. `https://dashboard.haarshaarchitects.com`).
5. **Project settings → API:** copy the Project URL and the `anon` key into `docs/config.js`. The anon key is safe in the website, because the database rules decide what each person can see. **Never put the `service_role` key in the website.**

### 2. Load the studio's data
1. Send the studio `templates/Studio OS - data templates.xlsx`. If they send their own Excel or Tally exports instead, copy the data into the template.
2. Check it (nothing is written yet):
   ```
   pip install openpyxl
   python tools/import_studio.py "filled.xlsx"
   ```
   This prints, and saves to `import-report.txt`:
   - "Problems to fix": rows the importer can't use, like a missing project code or an unknown team ID
   - "Worth checking": things that look wrong, like fee stages adding up to 60%
   - a ready-made sign-in list
3. Fix the workbook and run it again until there are no problems. Then load it:
   ```
   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_KEY=<service_role key> python tools/import_studio.py "filled.xlsx" --push
   ```
   Running it again later updates the same records instead of duplicating them. Records are keyed by project code, invoice number and team ID.

### 3. Who can sign in
1. In the SQL Editor, run the `insert into public.members …` block from `import-report.txt` (see `supabase/seed_members.sql` for the shape). Add yourself as `Studio Administrator`.
2. **Authentication → Users → Invite user** for each person, using the same email. They set their own password from the email. They can also use "Email me a sign-in link" on the sign-in screen.

### 4. Put the website online
1. Push this folder to GitHub.
2. In Cloudflare Pages, connect the repository:
   - Build command: none
   - Output directory: `docs`
3. Add the custom domain `dashboard.haarshaarchitects.com`. Cloudflare gives you one DNS record to add at the domain registrar.

### 5. WhatsApp (after Meta business verification)
1. In Meta Business Manager, set up a WhatsApp Business Account using the studio's dedicated number, and complete business verification with the GST and registration documents.
2. Deploy the function:
   ```
   supabase functions deploy whatsapp-webhook --no-verify-jwt
   supabase secrets set WA_VERIFY_TOKEN=<any long random text> WA_APP_SECRET=<Meta app secret> WA_TOKEN=<WhatsApp access token> ANTHROPIC_API_KEY=<key>
   ```
   For voice-note transcription, also set `OPENAI_API_KEY`.
3. In the Meta app, go to WhatsApp → Configuration:
   - Webhook URL: `https://<project>.supabase.co/functions/v1/whatsapp-webhook`
   - Verify token: the same `WA_VERIFY_TOKEN`
   - Subscribe to `messages`
4. Create one group per project with the **Groups API**, from the studio number, and send the invite links to the team, the client and the site people. Existing WhatsApp groups can't be connected; this is a WhatsApp rule.
5. In the dashboard, open each project's **WhatsApp tab → Link group** and paste that group's ID. From then on, every message in the group is filed under that project:
   - Questions are tracked until someone answers them. A WhatsApp reply to the question marks it answered.
   - Client changes become site changes.
   - Work items become tasks.
   - Money or design decisions go to Harsha's Action Centre.
6. Messages from a group that isn't linked are kept in the `wa_inbox` table with the error "unmapped group", so nothing is lost.

### 6. Office PC reports
The studio's own PC agent is in `pc-agent/`. There are no licence fees. Run `0003_pc_agent.sql` and `0004_hardening.sql`, then follow `pc-agent/README.md`:
1. Add each PC in Studio OS → Office PCs.
2. Run `install.cmd` on that PC and paste its token.
3. Share the staff notice with the team, and get it signed, before installing.

## Who sees what

| | Principal and administrator | Accounts | Architects and designers |
|---|---|---|---|
| Projects, tasks, drawings, site changes, WhatsApp | ✓ | ✓ | ✓ |
| Invoices, expenses, fee schedules | ✓ | ✓ | – |
| Office PC reports | ✓ | – | – |
| Change the team list or WhatsApp groups | ✓ | – | – |
| Audit log | ✓ | – | – |

These rules are enforced by the database itself (row-level security), not just hidden in the app.

### Roles from the practice manual (migration 0009)

Five roles from the Harsha Architects practice manual share an existing role's rights. People keep their real title everywhere it is shown.

| Role | Has the same rights as |
|---|---|
| Associate Architect | Senior Architect (every project, team allocation), and can issue drawings and name project leads and deputies |
| Project Coordinator | Senior Architect (follows up across every project); cannot issue drawings |
| Site Architect | Project Architect |
| BIM / CAD Team, 3D Visualiser | Drafting Team |

### Project lead, deputy and cover

Each project has a lead and a different deputy (Team tab → Lead and cover). The principal, an Associate or a Senior Architect names them. Before leave, the lead (or an Associate) arranges cover with the open items and risks; the person covering accepts it in Studio OS and is the acting lead between the cover dates. The Action Centre flags projects with no lead or deputy, covers nobody has accepted, and covers past their end date.

### Drawing release

A drawing moves **In progress → In review → Approved → Issued**, and then **Superseded** when a later revision is issued.

- It is sent to a checker who is not its author, and only that checker can approve the check.
- Only the project lead, the acting lead, an Associate, a Senior Architect or the principal can issue it, with a purpose (GFC, approval, tender, information), at least one recipient and the studio file name (`HA-026-ARC-A105-R03-GFC-20270115.pdf`). A GFC issue needs consultant inputs cleared.
- After issue it is fixed: only receipts, "built at site" and its note change. A change is a new revision, and the old one is marked superseded when the new one is issued.
- Drawings issued before these checks count as issued and are locked the same way.

The database enforces all of this (`0009_practice_manual.sql`), not just the screens.

### Registers, reminders and reviews (practice manual part 2, `docs/practice2.js`)

- **Registers tab** on every project:
  - minutes of meetings (flagged if not issued within 24 hours);
  - client decisions (follow-up after 3 days pending);
  - consultant tracker (late submissions go to the Project Coordinator to request a revised date);
  - materials and procurement (flagged when the order date has passed, given the lead time);
  - snagging and handover (open snags, as-built set, manuals, acceptance);
  - timesheets (each person records only their own hours);
  - stage checklist (the manual's checks across 8 gates, copied with one click; "Not applicable" needs a reason).
- **Tasks** use P1 Critical to P5 Planned, keep the original deadline visible when it moves, and record the reason, estimated and actual hours, a reviewer and what the task waits for.
- **Escalation ladder:**
  - the person doing the work is reminded 48 hours before and on the due day;
  - 1 day overdue goes to the project lead;
  - 3 days overdue goes to the Associate;
  - 5 days overdue: the Associate reviews recovery and refers only reserved matters to the principal;
  - P1 tasks go to the lead at once;
  - blocked work and deadlines moved without a reason are flagged;
  - reached fee stages create a billing check for Accounts.
- **Practice manual mode** (Settings, principal or admin) gives new projects the 12 stages, the 10/15/15/10/25/10/10/5 fee split and folders 00 Administration to 17 Archive. Existing projects move one at a time from their Registers tab; the stage and fee triggers are mapped.
- **Project health** uses the manual's words: On track, Attention, Critical, Awaiting approval, On hold, Completed.
- **Reports:**
  - Monthly performance (the manual's targets);
  - Practice independence (cover readiness, issue quality, unassigned work);
  - Timesheet hours;
  - Hours and cost (finance roles only, from the hourly cost rates in Settings).
- **Morning review:** the Action Centre opens with the manual's morning questions and counts for delivery, design, clients and commercial.

## How the data is stored
Every record (a project, task, invoice, drawing…) is one row in `records`. The row is keyed by `collection` + `id`, and the record itself sits in `data` as JSON, in exactly the shape the app uses. So adding a field never needs a database change. `audit_log` keeps the before and after of every change, along with who made it.

## What has been tested
- **Demo mode:** every page and the earlier test suites pass, at 1440 px and 390 px. That covers 54 of 54 assistant phrasings, the linked flows and the Action Centre flows.
- **Live mode,** against a stand-in for Supabase:
  - Sign in, including a wrong password.
  - A non-member is turned away.
  - Every page works with an empty database.
  - Creating a client, a project, a fee schedule and an invoice from a fee stage, and a site change, all save correctly.
  - Changes from another person appear live.
  - Offline saving retries, deletes go through, and data survives a reload.
  - A junior architect can't see finance or PC reports.
- **Database:** the migration was run twice on PostgreSQL 16. Access rules were checked for the principal, accounts, a junior architect and a stranger, and the audit log records changes.
  Anyone can rebuild that local copy from `supabase/migrations/` with `bash tests/local_db/setup.sh` (plain PostgreSQL 16 with small stand-ins for Supabase's own parts, and the test people), then run every database suite with `bash tests/run_all.sh db`.
- **Importer:** a test workbook with mistakes in it was caught row by row. Lakh/crore amounts, Indian date formats and loose stage names were read correctly. The imported data then loaded in the app.
- **WhatsApp function:** type-checked with Deno, and run locally against simulated WhatsApp webhooks:
  - The verify handshake works, and a bad signature is rejected.
  - A question gets tracked, and a reply marks it answered.
  - A change request becomes a site change.
  - Messages from an unknown group are kept.
  - Duplicate deliveries are ignored.

## Not done yet
- **AI sorting** has only been run with its fallback rules (no API key here). Test it with a real key on a few real messages before relying on it.
- **Document uploads** save the file's details, not the file itself. Adding Supabase Storage is the next step.
- **Two people editing the same record at the same moment:** the last save wins.
