# Haarsha Architects: handover status

Everything that can be built and set up without paying for anything or having the studio's data is done. This page lists what's left and who does it.

## The app

**Studio OS** is one installable app for phones and computers:
- **Android or Chrome:** open the dashboard link and tap **Install** on the banner, or use the browser menu → Install app.
- **iPhone (Safari):** tap Share → **Add to Home Screen**.

It opens full screen from the home screen and still opens with a weak connection. Data always comes live from the database.

The **site inspection app** (`inspect.html`) installs the same way on the inspector's phone. Site Inspector logins are sent straight to it.

## Status

| Part | Built and tested | Set up on the studio's Supabase | Still needed |
|---|---|---|---|
| Studio OS dashboard (all modules, Action Centre, assistant) | Yes | Yes: database, access rules, audit log, realtime | Studio data (Excel template), people's emails |
| Installable app (phone and desktop) | Yes | n/a | Push to GitHub |
| Office PC monitoring | Yes (Windows run is the trial) | Yes: reporting function, device manager | Trial on one PC, then the rest |
| Site Intelligence + inspector app | Yes | Yes: tables, roles, private storage, AI function deployed | **AI key** (paid per use), rooms and drawings per project |
| Website | Yes (19 placeholders marked) | Yes: enquiries go into Studio OS as leads | Real text and photos, domain switch |
| WhatsApp → projects | Yes | Function deployed, locked until Meta keys are added | Meta business setup (Harsha's business) |

## Consultant deliverables (v17, live 1 Jan 2027; backup backup.snap_20270101_*)

The studio's three files (crosswalk, consultant tracker, deliverables list) are in `templates/consultants/`. `tools/consult_lib.py` turns them into `docs/consult-data.js` and stops if the two files disagree; run it again whenever the studio edits either file.

- **Consultants tab** on each project: the lead picks the packages used (a draft set is suggested), names each firm, owner and reviewer, and updates each deliverable. "Not needed" needs a reason, "Revise" a resubmission date, received states a date. Only the lead, an issuer, the package reviewer or Harsha can accept; who and when are recorded by the system and every change is kept.
- **At release** the issue form lists the inputs not yet accepted for that drawing (up to Design for approval, Tender for tender, Issue for construction). The lead can still release, but must write why; the open list and the note are kept with the issue. Projects that have not started the tracker keep the old tick box.
- **Downloads** give back both files in the studio's own columns, with this project's entries filled in.
- Database: migration `0013_consultant_tracker.sql` (collection `ctrack`, with its own guard). Tests: `tests/security/consultants_flow.py`, `tests/security/db_ctrack.sh`.
- To decide with Harsha: the default packages per project type, and who accepts each package.

## Chat app: calls, forwarding, stars, photos (live 1 Jan 2027: database 0015, chat-call-token, chat-push v3; backup backup.snap_20270101c_*)

- **Voice and video calls**, 1:1 and group, through LiveKit (free Build plan: 5,000 connection minutes a month, a hard cap, so no surprise bill). The database decides who may start, join and end a call (migration `0015_chat_calls_forward_stars.sql`) and writes the call line in the chat (missed, declined, length). `chat-call-token` signs a LiveKit ticket only for someone on an active call in a chat they are in.
- **To switch calls on:** a LiveKit Cloud account in the studio's name → create a project → Settings → API keys. In Supabase → Edge Functions → Secrets add `LIVEKIT_URL` (the `wss://…livekit.cloud` address), `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`. Until then the call button says "Calls are not set up yet".
- **Forwarding** (text, photos, documents, voice notes; up to 5 chats at a time, marked "Forwarded"), **starred messages** (private to each person), **profile and group photos** (512 px, private bucket).
- Tests: `tests/security/db_calls.sh` (23), call-ticket checks in `tests/security/edge/edge_functions.py`.
- The APK is now one file per phone type: `Haarsha-chat.apk` for almost every phone, `Haarsha-chat-older-phones.apk` for phones from before about 2017.

## Chat app notifications (1 Jan 2027)

- Firebase project **Haarsha Studio** (`haarsha-studio`, free Spark plan), owner adithyabharadwajashrowti@gmail.com for now. To hand over: Project settings > Users and permissions > add the studio's Google account as Owner, then remove Adithya.
- Android app `com.haarsha.haarsha_chat` registered. Its public identifiers are in `.github/workflows/chat-app-android.yml`; GitHub builds the APK into Releases.
- Migration 0014: new chat messages call `chat-push` through pg_net, with a password in the vault (`chat_push_secret`); nobody copies it. Backup `backup.snap_20270101b_*`.
- Secret `FCM_SERVICE_ACCOUNT` (Firebase > Service accounts > Generate new private key) goes only into Supabase Edge Function secrets.

## What needs paying for (left out on purpose)

- **Supabase Pro**, about ₹2,100 a month. The free plan pauses after a week without use, has a smaller storage limit and no daily backups. Upgrade before handover.
- **Anthropic API key** for the AI parts, paid per use: site inspections about ₹15–40 each, WhatsApp filing paise per message.
- **Optional:** WhatsApp Business API conversation charges from Meta; a domain or DNS change if the website moves host (hosting itself is free on GitHub Pages or Cloudflare Pages).

## Plug-in day (when the data arrives)

Nothing here overwrites what is already in Studio OS. Run `tools/backup.sql` (with today's date in the names) before each import.

**In the app (recommended):** Studio OS → Settings → *Import the studio workbook* (principal or admin only). Choose the filled-in workbook, press *Check the workbook*, fix anything listed under problems, read *Worth checking*, look through the preview, then *Load*. Every import is listed in the *Import log* in Settings, with *Undo…* (removes only records nobody has edited since). The app and the command line below use exactly the same rules and produce the same records.

**From the command line (alternative):**

1. **Check the workbook:** `python tools/import_studio.py filled.xlsx`. Fix everything under "Problems"; read "Worth checking" (likely duplicate clients, projects without fees, missing emails).
2. **Write the batch:** `python tools/import_studio.py filled.xlsx --sql load/`. Open `load/preview/` to see every record exactly as it will be loaded.
3. **Preview against the live database:** run `load/00-preview.sql` (read-only). It lists anything that already exists; those records are left as they are.
4. **Load:** `load/records-*.sql`, then `load/members.sql`, then `load/zz-log.sql` (records the batch in the import log).
5. **Check links:** run `tools/integrity.sql` (read-only). Empty result = every link is intact. Then download a backup from Settings.
6. **Undo, if needed:** `load/undo-<batch>.sql` first shows what it would remove (only records nobody has edited since); the delete itself needs the studio's go-ahead.
7. **Create logins:** Supabase → Authentication → Users → Invite user, for each email in `members.sql`. The invite link opens Studio OS on a "choose a password" screen.
8. **Website:** put the real text and photos in `website/content/`, then run `python website/build.py --final`.
9. **Site Intelligence:** on each active site project, add rooms from a template, upload drawings, and schedule the first inspection.
10. **Office PCs:** after each person signs the staff notice, add the PC in Studio OS → Office PCs, then run `install.cmd` on it.

## Settings only you can change in the Supabase dashboard

- **Authentication → Sign In / Providers → Email:** turn **off** "Allow new users to sign up"; keep **on** "Confirm email". People join by invite only.
- **Authentication → URL Configuration:**
  - Site URL: `https://adithyabharadwajashrowti.github.io/haarsha-studio-os/docs/`
  - Redirect URLs: `https://adithyabharadwajashrowti.github.io/haarsha-studio-os/docs/**`
  - When the studio's own domain is used for the app, add it here too.
- **Authentication → Attack protection:** turn on leaked-password protection (Pro).
- **Edge Functions → Secrets:**
  - `ANTHROPIC_API_KEY` (then redeploy `site-analyze` from this repo: it adds a confirmed-email check)
  - later, for WhatsApp: `WA_VERIFY_TOKEN`, `WA_APP_SECRET`, `WA_TOKEN`
  - later, for email from the studio's address: `RESEND_API_KEY` (a Resend account in the studio's name, with the
    studio's domain verified) and `MAIL_FROM` (`Haarsha Architects <studio@haarshaarchitects.com>`); then deploy
    `send-mail` and switch Studio email on in Settings
  - later, for phone notifications from the chat app: `FCM_SERVICE_ACCOUNT` and `CHAT_PUSH_SECRET`, plus the
    database webhook described in `chat_app/README.md`

## Access options waiting for Harsha (not applied)

Ready-made in `supabase/proposals/`, tested on a copy of the database:

- **A. Project visibility:** juniors, drafting and interior designers see only projects they are on (plus their own tasks), and only those projects' clients.
- **B. Lead values finance-only:** needs a small matching app change, published together.
- **C. Retention:** a read-only list of what a retention rule would cover. Nothing is deleted automatically today.

## Addresses

- **Dashboard app:** https://adithyabharadwajashrowti.github.io/haarsha-studio-os/
- **Inspector app:** https://adithyabharadwajashrowti.github.io/haarsha-studio-os/inspect.html
- **Website preview** (hidden from Google): https://adithyabharadwajashrowti.github.io/haarsha-studio-os/docs/www/
- The main links open the app through small forwarding pages at the top of the repo. If GitHub Pages is later set to serve `/docs`, the same links keep working.
- **Supabase project:** haarsha-studio-os (Mumbai), ref `ryfivuxwpicyznyfgjka`. Move it to the studio's own Supabase account at handover: Project settings → Transfer project.
