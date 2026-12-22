# Site Intelligence

A module inside Studio OS that lets someone with a phone do the routine part of a site manager's job. The app tells them where to go and what to record, checks each recording, and sends the evidence for AI analysis. The AI compares it with the project's workflow and drawings. An architect reviews every finding before it counts.

It is part of the existing dashboard, not a second CRM. Each project gets a **Site Intelligence** tab. Every record carries the existing project id. People, logins, roles, the Action Centre, notifications, tasks and the assistant are all shared.

## What's built (Phase 1)

| Area | What it does | Where |
|---|---|---|
| Rooms and workflow | Rooms or zones per project, each with an ordered task list: category, contractor, person, dates, dependencies, materials, completion criteria, required evidence, and whether the work is concealed once covered. Three starting templates: 3 BHK interior, villa construction, clinic or office fit-out. Out-of-sequence work is flagged. | Project → Site Intelligence → Workflow |
| Floor plan | Rooms grouped by floor and coloured by their least finished work. Opening a room shows its drawings, expected work, status, evidence, findings and past inspections. | → Rooms |
| Drawings | Upload PDFs or images to private storage. The AI drafts the rooms and items each drawing shows, such as switch boards, sockets and fixtures. A person corrects and approves the list before it becomes the baseline. Contents can also be entered by hand. | → Drawings |
| Scheduling | Pick the date, inspector and rooms. Checkpoints are generated from the work in progress in each room, open issues from last time, and the drawing counts. An invitation link can be copied or shared on WhatsApp. | → Inspections |
| Inspector app | `inspect.html` on the phone, using the same login. It covers the briefing, room-by-room navigation, camera recording, a live quality hint (light, steadiness, sharpness), and the minimum length for each checkpoint. Recordings that fail are rejected with the reason and retaken. Rooms that can't be accessed are skipped with a reason. Uploads happen in the background and wait when there's no signal. Submitting starts the AI analysis. | `docs/inspect.html` |
| AI analysis | A Supabase edge function. It sends the frames and photos with the expected tasks, criteria, dependencies, drawing contents and previous status to Claude, and gets structured findings back. Each finding records what was observed, what was expected, the conclusion, confidence, what's uncertain, the action, and the evidence with timestamps. | `supabase/functions/site-analyze/` |
| Rules the AI can't break | The AI can never mark work "Verified complete"; only a person can. Concealed work is never accepted without close-up photos. Work with no footage is "Not observed", never "Incomplete". A finding that cites no valid image is downgraded. Dependency order is checked in code. | same function |
| Review | Approve (as verified, for "appears complete"), correct (with a note), or reject. The original AI reading and every change are kept. A corrective action becomes a normal Studio OS task with an owner and due date. | → AI findings |
| Evidence | A gallery by date and room, a before-and-after slider for the same spot across inspections, a task change table, and a video player that jumps to the cited second. | → Evidence |
| Materials | Needed, ordered, delivered, used, remaining and site count, with discrepancy flags. Challan or invoice photos can be read by the AI. Photos are used to spot differences, never to claim exact counts. | → Materials |
| Reports | Printable inspection report with all 16 sections the brief lists, and a weekly progress report. Print → Save as PDF. | → Reports |
| Rest of Studio OS | Project overview card, Action Centre (findings to review, defects with no action, out-of-sequence work, missed inspections, reinspection needed, material discrepancies, failed analysis), notifications, and the assistant ("Is the master bedroom ready for painting?", "What was completed since last inspection?", "Show pending electrical work", "Which areas haven't been inspected?"). | everywhere |

## Who can do what (enforced in the database)

| Role | Site Intelligence |
|---|---|
| Principal, Studio Administrator | Everything |
| Senior and Project Architects (project managers) | Workflows, scheduling, reviewing findings, corrective actions, materials |
| Junior Architect, Interior Designer, Drafting Team | Read, and upload drawings |
| **Site Inspector** (new role) | Only their own inspections and evidence. No projects, fees, clients or invoices. They are sent straight to the inspector app. |
| Accounts, Marketing | Read |

Evidence and drawings are in a **private** storage bucket and are viewed through links that expire after an hour. Inspectors can only view what they uploaded themselves.

## Setting it up (live)

1. **Database.** Run `supabase/migrations/0005_site_intelligence.sql`. This is already done on the studio project.
2. **AI function.** `supabase functions deploy site-analyze` (already deployed).
3. **AI key.** In Supabase → Edge Functions → Secrets, add `ANTHROPIC_API_KEY`, created at console.anthropic.com in the studio's name. Until it's added, everything works except the AI step, and the app explains that.
4. **Inspectors.** In Studio OS → Team, add the person with the role **Site Inspector**. Then add them to `members` with the same email and team id, and create their login in Supabase → Authentication → Users.
5. **Projects.** Project → Site Intelligence → start from a template, or add rooms. Upload the drawings, schedule the first inspection, and send the link.

**AI cost:** roughly ₹15–40 per inspection, depending on how many photos and frames it includes (up to 48 images). Drawing and challan reads cost a few rupees each.

## What's not built yet (Phase 2 and 3)

- **Drawing-to-site comparison.** A plan isn't overlaid on footage. Drawings set the expected items and counts.
- **Automatic quantity estimation from photos.** Left out on purpose: photos only flag differences.
- **Indoor positioning.** Navigation is a floor plan plus "I'm in this room".
- **Contractor logins.** Contractors get corrective actions through the studio's existing tasks and WhatsApp. A contractor role with a "submit completion evidence" screen is the next step.
- **Native apps.** The inspector app is a web app that can be added to the home screen.

## Demo mode

The demo workspace has sample inspections on JP Nagar Courtyard House. Their evidence pictures are simulated drawings, labelled "SAMPLE, SIMULATED" on every image and on the tab. Everything else works for real in the demo, including recording with the phone camera. Demo recordings stay in that browser. The AI step only runs live.
