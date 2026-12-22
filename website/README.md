# haarshaarchitects.com: refurbished website

A fast static site built from one content file. Nothing to install apart from Python 3.

```
website/
  content/site.json     all text, contact details, projects, team, services, form options  <- edit this
  content/images.json   size and caption of each photograph
  static/               css, js, self-hosted Archivo font (OFL licence), photographs (webp in 3 sizes)
  build.py              turns content + static into dist/
  dist/                 the finished site (upload or deploy this)
```

## Build

```
python build.py           # preview: placeholders shown with a dashed outline, search engines told not to index
python build.py --final   # launch: placeholders hidden, search engines allowed, prints what is still missing
```

## Swapping in real content

All of it is in `content/site.json`.

- **Placeholders:** anything marked `"placeholder": true` is sample content. On a `--final` build it is hidden. The build also lists every placeholder still left. Currently 19, including the team, awards, Harsha's portrait, studio hours, social links, open roles, Studio Luxe's area, longer project write-ups, three projects with photos still to come, and a legal check of the privacy page.
- **New project:** copy one of the three real projects in `projects` and give it a new `slug` (this becomes its web address). Put its photos in `static/img/` as `name.webp` (full size), `name-m.webp` (1,200 px wide) and `name-s.webp` (760 px wide). Add each photo's width, height and caption to `content/images.json`.
- **Testimonials:** they appear only when `testimonials` has real entries. Use real client words, with the client's permission.
- **Featured projects on the home page:** `home.featured`.

## Enquiry form

The "Start a project" form asks for the type of project first, then location and size, timeline and an optional budget, and then contact details. This order follows common practice for architecture enquiry forms. The questions change for interiors and workplaces: they ask for the property type instead of the plot size.

- **Without a database** (`enquiries.supabaseUrl` is empty): the visitor sends the finished enquiry to the studio on WhatsApp with one tap, or by email.
- **With Studio OS:** fill in `enquiries.supabaseUrl` and `enquiries.supabaseAnonKey` (the same values as the dashboard's `config.js`), and run `supabase/migrations/0002_website_enquiries.sql`. Each enquiry then becomes a contact and a "New Inquiry" lead in the CRM, assigned to Harsha, with a follow-up due today in the Action Centre. The database rejects enquiries without consent, and allows at most 3 per phone number per hour.

## Deploy (Cloudflare Pages)

1. Create a new Pages project from the same GitHub repository:
   - Build command: `cd website && python build.py --final`
   - Output directory: `website/dist`
2. Attach the domain `haarshaarchitects.com`, plus `www`.
3. `_headers` makes browsers cache photographs for a year.

## Built in
- **Speed:**
  - Self-hosted font (no Google Fonts request).
  - Photos in WebP at three sizes, with `srcset`/`sizes` so each device downloads the size it needs.
  - The hero photo loads first, and every other photo loads only when scrolled to.
  - Image width and height are set, so the page doesn't jump while loading.
  - The home page is about 330 KB on a phone and 580 KB on a laptop, in 9 requests.
- **Search:**
  - A title, description, canonical link and social-share tags on every page.
  - Structured data: ProfessionalService on the home, studio and contact pages, and CreativeWork plus breadcrumbs on project pages.
  - `sitemap.xml` and `robots.txt`.
- **Accessibility:**
  - A skip link and visible keyboard focus.
  - The photo viewer can be opened, browsed with the arrow keys and closed with Escape.
  - Form errors say exactly what to fix.
  - Motion is reduced for visitors who ask for it.
- **Conversion:**
  - A "Start a project" button in the header, and on phones a fixed bar with that button and WhatsApp.
  - Every project page has its own call to action, and it fills in the form.
  - Phone, WhatsApp and email are on every page.
