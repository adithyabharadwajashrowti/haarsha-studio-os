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

## What needs paying for (left out on purpose)

- **Supabase Pro**, about ₹2,100 a month. The free plan pauses after a week without use, has a smaller storage limit and no daily backups. Upgrade before handover.
- **Anthropic API key** for the AI parts, paid per use: site inspections about ₹15–40 each, WhatsApp filing paise per message.
- **Optional:** WhatsApp Business API conversation charges from Meta; a domain or DNS change if the website moves host (hosting itself is free on GitHub Pages or Cloudflare Pages).

## Plug-in day (when the data arrives)

1. **Check the workbook:** `python tools/import_studio.py filled.xlsx`. Fix what it lists under "Problems".
2. **Load it:** `python tools/import_studio.py filled.xlsx --sql load/`. This writes SQL files that are run on the studio project. Claude can run them directly with the Supabase connection, so no secret key is needed. `load/members.sql` adds everyone who signs in.
3. **Create logins:** Supabase → Authentication → Users → Invite user, for each email in `members.sql`.
4. **Website:** put the real text and photos in `website/content/`, then run `python website/build.py --final`.
5. **Site Intelligence:** on each active site project, add rooms from a template, upload drawings, and schedule the first inspection.
6. **Office PCs:** add each PC in Studio OS → Office PCs, then run `install.cmd` on it.

## Settings only you can change in the Supabase dashboard

- **Authentication → Sign In / Providers:** turn off "Allow new users to sign up". It's already safe without this, because people not on the team list see nothing, but it's tidier.
- **Authentication → URL configuration:** set the Site URL to the dashboard address (needed for "email me a sign-in link").
- **Authentication → Attack protection:** turn on leaked-password protection (Pro).
- **Edge Functions → Secrets:**
  - `ANTHROPIC_API_KEY`
  - later, for WhatsApp: `WA_VERIFY_TOKEN`, `WA_APP_SECRET`, `WA_TOKEN`
- **Test data to delete:** five rows left from today's checks. Either delete them in Table Editor → records, or ask Claude to remove them:
  - `dev-selftest`
  - `pc-tm-adithya-2026-12-22`
  - `c-web-c709bd0e0e94`
  - `l-web-c709bd0e0e94`
  - `ac-web-c709bd0e0e94`

## Addresses

- **Dashboard app:** https://adithyabharadwajashrowti.github.io/haarsha-studio-os/
- **Inspector app:** https://adithyabharadwajashrowti.github.io/haarsha-studio-os/inspect.html
- **Website preview** (hidden from Google): https://adithyabharadwajashrowti.github.io/haarsha-studio-os/docs/www/
- The main links open the app through small forwarding pages at the top of the repo. If GitHub Pages is later set to serve `/docs`, the same links keep working.
- **Supabase project:** haarsha-studio-os (Mumbai), ref `ryfivuxwpicyznyfgjka`. Move it to the studio's own Supabase account at handover: Project settings → Transfer project.
