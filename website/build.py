"""Builds the Haarsha Architects website into dist/ from content/site.json.

    python build.py            # build with placeholder markers as set in site.json
    python build.py --final    # build for launch: placeholders hidden, and a list of what is still missing

No dependencies beyond Python 3.8+. Output is plain HTML, CSS, JS and images, ready for Cloudflare Pages
(output directory: website/dist) or any static host.
"""
import html, json, os, shutil, sys, datetime as dt

ROOT = os.path.dirname(os.path.abspath(__file__))
C = json.load(open(os.path.join(ROOT, 'content', 'site.json'), encoding='utf-8'))
IMG = json.load(open(os.path.join(ROOT, 'content', 'images.json'), encoding='utf-8'))
FINAL = '--final' in sys.argv
PREVIEW_LINKS = '--artifact' in sys.argv   # explicit index.html links for hosts that don't serve folder indexes
MARK = C.get('showPlaceholderMarkers', True) and not FINAL
OUT = os.path.join(ROOT, 'dist-artifact' if PREVIEW_LINKS else 'dist')
NOINDEX = '--noindex' in sys.argv     # preview copies on other addresses: keep them out of Google
if '--out' in sys.argv: OUT = os.path.abspath(sys.argv[sys.argv.index('--out') + 1])
S = C['site']
MISSING = []
e = lambda s: html.escape(str(s if s is not None else ''), quote=True)


def keep(item, label=''):
    """Placeholder items show with a marker in preview builds and are dropped in final builds."""
    if isinstance(item, dict) and item.get('placeholder'):
        MISSING.append(label or item.get('name') or item.get('title') or 'item')
        return MARK
    return True


def ph(text, label):
    """An inline placeholder note."""
    MISSING.append(label)
    return f'<span class="ph">{e(text)}</span>' if MARK else ''


def img(name, alt='', sizes='100vw', lazy=True, cls='', priority=False):
    if not name or name not in IMG:
        return f'<div class="noimg {cls}" role="img" aria-label="{e(alt or "Photograph to come")}">{drawing()}<span class="ph">Photograph to come</span></div>' if MARK else ''
    w, h, cap = IMG[name]
    has_m = os.path.exists(os.path.join(ROOT, 'static', 'img', name + '-m.webp'))
    srcs = [f'{{r}}img/{name}-s.webp 760w'] + ([f'{{r}}img/{name}-m.webp 1200w'] if has_m else []) + [f'{{r}}img/{name}.webp {w}w']
    src = f'{{r}}img/{name}{"-m" if has_m else ""}.webp'
    load = 'fetchpriority="high"' if priority else ('loading="lazy"' if lazy else '')
    return f'<img class="{cls}" src="{src}" srcset="{", ".join(srcs)}" sizes="{sizes}" width="{w}" height="{h}" alt="{e(alt or cap)}" decoding="async" {load}>'


def drawing():
    # a quiet line elevation, used wherever a photograph is still to come
    return ('<svg viewBox="0 0 400 260" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.2">'
            '<path d="M20 230h360"/><path d="M80 230V90h240v140"/><path d="M60 90h280"/><path d="M110 120h50v40h-50zM180 120h50v40h-50zM250 120h50v40h-50z"/>'
            '<path d="M110 180h50v50M250 180h50v50"/><path d="M180 190h40v40"/></g></svg>')


def projects(include_placeholders=True):
    for p in C['projects']:
        if p.get('placeholder'): MISSING.append('Project: ' + p['name'] + ' (real project with photographs)')
    return [p for p in C['projects'] if (not p.get('placeholder')) or (include_placeholders and MARK)]


def wa_link(text=''):
    from urllib.parse import quote
    return f'https://wa.me/{S["whatsapp"]}' + (f'?text={quote(text)}' if text else '')


ICON_WA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.2.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.7-1.2 2.2 2.2 0 0 0 .2-1.2c-.1-.1-.3-.2-.5-.3z"/></svg>'

NAV = [('work/', 'Work'), ('studio/', 'Studio'), ('services/', 'Services'), ('careers/', 'Careers'), ('contact/', 'Contact')]


def page(path, title, body, desc=None, image=None, jsonld=None, active='', bodycls=''):
    depth = path.count('/')
    r = '../' * depth
    full_title = title if title == S['name'] else f'{title} | {S["name"]}'
    url = S['url'].rstrip('/') + '/' + (path[:-len('index.html')] if path.endswith('index.html') else path)
    og = f'{S["url"].rstrip("/")}/img/{image or C["home"]["heroImage"]}-m.webp'
    nav = ''.join(f'<a href="{r}{h}"{" aria-current=page" if active == h else ""}>{l}</a>' for h, l in NAV)
    ld = ''.join(f'<script type="application/ld+json">{json.dumps(j, ensure_ascii=False)}</script>' for j in (jsonld or []))
    banner = '<div class="phbar" role="note">Preview build: items with a dashed outline are placeholders waiting for the studio\'s real content.</div>' if MARK else ''
    doc = f'''<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(full_title)}</title>
<meta name="description" content="{e(desc or S['description'])}">
<link rel="canonical" href="{e(url)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="{e(S['name'])}"><meta property="og:title" content="{e(full_title)}">
<meta property="og:description" content="{e(desc or S['description'])}"><meta property="og:image" content="{e(og)}"><meta property="og:url" content="{e(url)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#F6F6F3">
<link rel="icon" href="{r}favicon.svg" type="image/svg+xml">
<link rel="preload" href="{r}fonts/archivo-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{r}css/site.css">
{ld}
</head>
<body class="{bodycls}">
<a class="skip" href="#main">Skip to content</a>
{banner}
<header class="hd">
  <a class="logo" href="{r}" aria-label="{e(S['name'])}, home"><span>Haarsha</span> <span>Architects</span></a>
  <nav class="nav" id="nav" aria-label="Main">{nav}</nav>
  <a class="btn hdcta" href="{r}contact/">Start a project</a>
  <button class="menu" id="menu" aria-expanded="false" aria-controls="nav">Menu</button>
</header>
<main id="main">
{body.replace('{r}', r)}
</main>
<footer class="ft">
  <div class="ftgrid">
    <div><p class="ftname">Haarsha Architects</p><p>{e(S['tagline'])}. Founded {S['founded']}.</p></div>
    <div><h2>Studio</h2><p>{e(S['address']['line1'])}<br>{e(S['address']['line2'])}<br>{e(S['address']['city'])} {e(S['address']['postcode'])}</p><p><a href="{e(S['address']['mapsUrl'])}" rel="noopener" target="_blank">Open in Google Maps</a></p></div>
    <div><h2>Talk to us</h2><p><a href="tel:{e(S['phoneRaw'])}">{e(S['phone'])}</a><br><a href="mailto:{e(S['email'])}">{e(S['email'])}</a><br><a href="{wa_link()}" rel="noopener" target="_blank">WhatsApp</a></p>{f'<p class="{"ph" if S["hours"].get("placeholder") and MARK else ""}">{e(S["hours"]["text"])}</p>' if keep(S['hours'], 'Studio hours') else ''}</div>
    <div><h2>Elsewhere</h2><p>{'<br>'.join(f'<a class="{"ph" if s.get("placeholder") else ""}" href="{e(s["url"])}" rel="noopener" target="_blank">{e(s["name"])}</a>' for s in S['social'] if keep(s, s['name'] + ' link'))}<br><a href="{r}careers/">Careers</a><br><a href="{r}privacy/">Privacy</a></p></div>
  </div>
  <p class="copy">© {dt.date.today().year} Haarsha Architects. All rights reserved.</p>
</footer>
<div class="mbar"><a class="btn" href="{r}contact/">Start a project</a><a class="btn ghost wa" href="{wa_link()}" rel="noopener" target="_blank" aria-label="Message us on WhatsApp">{ICON_WA}<span>WhatsApp</span></a></div>
<script src="{r}js/site.js" defer></script>
</body>
</html>'''
    if PREVIEW_LINKS:
        import re
        doc = re.sub(r'href="((?:\.\./)*(?:[a-z0-9-]+/)*)(\?[^"]*)?"', lambda m: f'href="{m.group(1)}index.html{m.group(2) or ""}"' if not m.group(1).startswith(('http', 'mailto', 'tel')) else m.group(0), doc)
        doc = doc.replace('<meta name="description"', '<meta name="claude:search" content="Website for Haarsha Architects, an architecture and interiors studio in Bengaluru: photo-led project pages, a project register, studio and services pages, and a two-step project enquiry form. Preview build with placeholders marked.">\n<meta name="description"', 1)
    if NOINDEX: doc = doc.replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"', 1)
    dest = os.path.join(OUT, path)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, 'w', encoding='utf-8') as f: f.write(doc)


def org_ld():
    a = S['address']
    return {'@context': 'https://schema.org', '@type': 'ProfessionalService', 'additionalType': 'https://schema.org/Architect' if False else None,
            'name': S['name'], 'url': S['url'], 'image': f'{S["url"]}/img/{C["home"]["heroImage"]}-m.webp', 'telephone': S['phoneRaw'], 'email': S['email'],
            'foundingDate': str(S['founded']), 'founder': {'@type': 'Person', 'name': C['principal']['name'], 'jobTitle': 'Principal architect'},
            'address': {'@type': 'PostalAddress', 'streetAddress': f'{a["line1"]}, {a["line2"]}', 'addressLocality': a['city'], 'addressRegion': a['region'], 'postalCode': a['postcode'], 'addressCountry': a['country']},
            'areaServed': 'Bengaluru', 'description': S['description'], 'knowsAbout': ['Architecture', 'Interior design', 'Residential architecture', 'Commercial architecture']}


def clean(d):
    return {k: v for k, v in d.items() if v is not None}


def register(items, preview=True):
    rows = ''.join(f'''<li class="{'isph' if p.get('placeholder') else ''}" data-cat="{e(p['category'])}">
      <a href="{{r}}work/{p['slug']}/" data-img="{('{r}img/' + p['cover'] + '-s.webp') if p.get('cover') else ''}">
        <span class="rc">{e(p['code'])}</span><span class="rn">{e(p['name'])}{' <span class="ph">placeholder</span>' if p.get('placeholder') else ''}</span><span class="rt">{e(p['category'])}</span><span class="rl">{e(p['location'])}</span><span class="ry">{e(p.get('year') or p.get('status', ''))}</span>
      </a></li>''' for p in items)
    return f'''<div class="reg"><div class="reghd" aria-hidden="true"><span>No.</span><span>Project</span><span>Type</span><span>Location</span><span>Year</span></div><ol class="reglist">{rows}</ol>{'<div class="regprev" aria-hidden="true"><img alt=""></div>' if preview else ''}</div>'''


def card(p, big=False):
    sizes = '(min-width: 900px) 92vw, 100vw' if big else '(min-width: 900px) 45vw, 100vw'
    return f'''<a class="card{' big' if big else ''}{' isph' if p.get('placeholder') else ''}" href="{{r}}work/{p['slug']}/" data-cat="{e(p['category'])}">
      <div class="cimg">{img(p.get('card') or p.get('cover'), f"{p['name']}, {p['location']}", sizes)}</div>
      <div class="ccap"><h3>{e(p['name'])}</h3><p>{e(p['category'])}, {e(p['location'])}</p></div></a>'''


def cta_band():
    types = C['enquiryOptions']['projectTypes'][:6]
    from urllib.parse import quote
    chips = ''.join(f'<a class="chip" href="{{r}}contact/?type={quote(t)}">{e(t)}</a>' for t in types)
    return f'''<section class="band">
  <div class="wrap bandin">
    <div><h2 class="h2">Tell us what you're planning</h2><p class="lede">Choose what it is and we'll ask a few short questions. Harsha or a project architect will reply within two working days.</p></div>
    <div><div class="chips">{chips}</div><p class="alt">Prefer to talk? Call <a href="tel:{e(S['phoneRaw'])}">{e(S['phone'])}</a> or <a href="{wa_link('Hello Haarsha Architects, I would like to talk about a project.')}" rel="noopener" target="_blank">message us on WhatsApp</a>.</p></div>
  </div>
</section>'''


# ---------------- pages ----------------
def build_home():
    H = C['home']; P = {p['slug']: p for p in C['projects']}
    feat = [P[s] for s in H['featured'] if s in P]
    proc = ''.join(f'<li><h3>{e(s["name"])}</h3><p>{e(s["text"])}</p></li>' for s in C['process'])
    svc = ''.join(f'<li><a href="{{r}}services/#{s["slug"]}"><span class="sn">{e(s["name"])}</span><span class="st">{e(s["text"])}</span></a></li>' for s in C['services'])
    body = f'''
<section class="hero">
  <figure class="heroimg">{img(H['heroImage'], H['heroAlt'], '100vw', lazy=False, priority=True)}<figcaption>{e(H['heroCredit'])}</figcaption></figure>
  <div class="wrap herotext">
    <h1 class="display">{e(H['title'])}</h1>
    <div class="heroside"><p class="lede">{e(H['intro'])}</p><p class="actions"><a class="btn" href="{{r}}contact/">Start a project</a><a class="btn ghost" href="{{r}}work/">See the work</a></p></div>
  </div>
</section>
<section class="wrap sec">
  <div class="sechd"><h2 class="h2">Selected work</h2><a class="more" href="{{r}}work/">All projects</a></div>
  <div class="feat">{card(feat[0], True) if feat else ''}<div class="pair">{''.join(card(p) for p in feat[1:3])}</div></div>
</section>
<section class="wrap sec">
  <div class="sechd"><h2 class="h2">Project register</h2><p class="note">{e(S['projectsCount'])} projects since {S['founded']}. A selection is listed here.</p></div>
  {register(projects())}
</section>
<section class="wrap sec split">
  <div class="splitimg">{img(C['studio']['image'], C['studio']['imageAlt'], '(min-width: 900px) 50vw, 100vw')}</div>
  <div class="splittext"><h2 class="h2">{e(C['studio']['title'])}</h2>{''.join(f'<p>{e(t)}</p>' for t in C['studio']['text'])}<p><a class="more" href="{{r}}studio/">About the studio and Harsha</a></p></div>
</section>
<section class="wrap sec">
  <div class="sechd"><h2 class="h2">What we design</h2><a class="more" href="{{r}}services/">Services</a></div>
  <ul class="svc">{svc}</ul>
</section>
<section class="wrap sec">
  <div class="sechd"><h2 class="h2">How a project runs</h2></div>
  <ol class="proc">{proc}</ol>
</section>
{cta_band()}'''
    page('index.html', S['name'], body, jsonld=[clean(org_ld())], bodycls='home')


def build_work():
    items = projects()
    cats = [c for c in C['categories'] if any(p['category'] == c for p in items)]
    chips = '<button class="chip" aria-pressed="true" data-f="all">All <span>' + str(len(items)) + '</span></button>' + ''.join(f'<button class="chip" aria-pressed="false" data-f="{e(c)}">{e(c)} <span>{sum(p["category"] == c for p in items)}</span></button>' for c in cats)
    body = f'''
<section class="wrap pagehd"><h1 class="display sm">Work</h1><p class="lede">Homes, interiors, workplaces and more. {e(S['projectsCount'])} projects since {S['founded']}, a selection of which is shown here.</p></section>
<section class="wrap sec tight">
  <div class="tools"><div class="chips" role="group" aria-label="Filter by type">{chips}</div>
  <div class="view" role="group" aria-label="View"><button aria-pressed="true" data-v="grid">Pictures</button><button aria-pressed="false" data-v="list">List</button></div></div>
  <div class="grid" id="wgrid">{''.join(card(p) for p in items)}</div>
  <div id="wlist" hidden>{register(items)}</div>
  <p class="empty" id="wempty" hidden>No projects of this type are shown yet. <a href="{{r}}contact/">Ask us about it</a>.</p>
</section>
{cta_band()}'''
    page('work/index.html', 'Work', body, desc='Selected architecture and interior projects by Haarsha Architects, Bengaluru: homes, interiors, workplaces, hospitality and healthcare.', active='work/')


def build_project(p, i, items):
    if p.get('placeholder') and not MARK: return
    prev, nxt = items[i - 1], items[(i + 1) % len(items)]
    facts = [('Type', p['category']), ('Location', p['location']), ('Site area', p.get('siteArea')), ('Built-up area', p.get('builtArea')), ('Completed' if p.get('status') == 'Completed' else 'Status', p.get('year') or p.get('status'))]
    fl = ''.join(f'<div><dt>{k}</dt><dd>{e(v)}</dd></div>' for k, v in facts if v)
    if p.get('areaPlaceholder'): fl += f'<div><dt>Area</dt><dd>{ph("Area to be confirmed", p["name"] + ": area")}</dd></div>'
    story = ''.join(f'<p>{e(t)}</p>' for t in p.get('story', []))
    if p.get('storyPlaceholder'): story += f'<p>{ph(p["storyPlaceholder"], p["name"] + ": longer write-up")}</p>'
    gal = ''.join(f'<li><button class="gbtn" data-i="{k}" aria-label="Open photograph {k + 1}: {e(IMG[g][2])}">{img(g, IMG[g][2], "(min-width: 900px) 45vw, 100vw")}</button></li>' for k, g in enumerate(p.get('gallery', [])) if g in IMG)
    lb = json.dumps([{'src': f'../../img/{g}.webp', 'alt': IMG[g][2]} for g in p.get('gallery', []) if g in IMG])
    ld = {'@context': 'https://schema.org', '@type': 'CreativeWork', 'name': p['name'], 'creator': {'@type': 'Organization', 'name': S['name']}, 'locationCreated': p['location'], 'about': p['summary'],
          'image': [f'{S["url"]}/img/{g}.webp' for g in p.get('gallery', [])[:6]]}
    bc = {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': 1, 'name': 'Work', 'item': S['url'] + '/work/'}, {'@type': 'ListItem', 'position': 2, 'name': p['name'], 'item': f'{S["url"]}/work/{p["slug"]}/'}]}
    from urllib.parse import quote
    qtype = 'Apartment or villa interiors' if p['category'] == 'Interiors' else 'New home' if p['category'] == 'Residential' else 'Something else'
    body = f'''
<article>
<div class="wrap pagehd proj"><p class="crumb"><a href="{{r}}work/">Work</a> <span aria-hidden="true">/</span> {e(p['category'])}</p><h1 class="display sm">{e(p['name'])}</h1><p class="lede">{e(p['summary'])}</p></div>
<figure class="wrap pcover">{img(p.get('cover'), p['name'], '(min-width: 1200px) 1200px, 100vw', lazy=False, priority=True)}</figure>
<div class="wrap sec pbody"><dl class="facts"><div><dt>Project no.</dt><dd>{e(p['code'])}</dd></div>{fl}</dl><div class="story">{story}{f'<p class="credit">{e(p["credits"])}</p>' if p.get('credits') else ''}</div></div>
{f'<section class="wrap sec"><h2 class="h2">Photographs</h2><ul class="gallery">{gal}</ul></section>' if gal else ''}
<section class="wrap sec pcta"><h2 class="h2">Planning something like this?</h2><p class="actions"><a class="btn" href="{{r}}contact/?type={quote(qtype)}&ref={quote(p['name'])}">Start a project</a><a class="btn ghost" href="{wa_link('Hello, I saw ' + p['name'] + ' on your website and would like to talk about a project.')}" rel="noopener" target="_blank">Ask on WhatsApp</a></p></section>
<nav class="wrap pn" aria-label="More projects"><a href="{{r}}work/{prev['slug']}/"><span>Previous</span>{e(prev['name'])}</a><a href="{{r}}work/{nxt['slug']}/"><span>Next</span>{e(nxt['name'])}</a></nav>
</article>
<div class="lb" id="lb" hidden role="dialog" aria-modal="true" aria-label="Photographs"><button class="lbx" data-lb="close" aria-label="Close">Close</button><button class="lbp" data-lb="prev" aria-label="Previous photograph">Previous</button><figure><img alt=""><figcaption></figcaption></figure><button class="lbn" data-lb="next" aria-label="Next photograph">Next</button></div>
<script type="application/json" id="gal">{lb}</script>'''
    page(f'work/{p["slug"]}/index.html', p['name'], body, desc=f'{p["name"]}, {p["location"]}: {p["summary"]} By {S["name"]}.', image=p.get('cover') or None, jsonld=[ld, bc], active='work/')


def build_studio():
    Pr = C['principal']
    team = ''.join(f'<li class="{"isph" if t.get("placeholder") else ""}"><div class="tphoto">{drawing() if MARK else ""}</div><h3>{e(t["name"])}</h3><p>{e(t["role"])}</p></li>' for t in C['team'] if keep(t, 'Team member: ' + t['role']))
    rec = ''.join(f'<li class="{"isph" if r.get("placeholder") else ""}"><span>{e(r["year"])}</span><span>{e(r["title"])}</span><span>{e(r["by"])}</span></li>' for r in C['recognition'] if keep(r, 'Award or publication'))
    portrait = img(Pr['image'], Pr['name'], '(min-width: 900px) 40vw, 100vw') if Pr.get('image') else (f'<div class="noimg portrait">{drawing()}<span class="ph">Portrait of Harsha to come</span></div>' if MARK else '')
    if not Pr.get('image'): MISSING.append('Portrait of Harsha')
    tst = ''.join(f'<blockquote><p>{e(t["quote"])}</p><footer>{e(t["name"])}, {e(t["project"])}</footer></blockquote>' for t in C.get('testimonials', []))
    body = f'''
<section class="wrap pagehd"><h1 class="display sm">Studio</h1><p class="lede">{e(C['studio']['text'][0])}</p></section>
<section class="wrap sec split rev"><div class="splitimg">{portrait}</div>
  <div class="splittext"><h2 class="h2">{e(Pr['name'])}</h2><p class="role">{e(Pr['role'])}</p>{''.join(f'<p>{e(t)}</p>' for t in Pr['bio'])}</div></section>
<section class="wrap sec split"><div class="splitimg">{img(C['studio']['image'], C['studio']['imageAlt'], '(min-width: 900px) 50vw, 100vw')}</div>
  <div class="splittext"><h2 class="h2">{e(C['studio']['title'])}</h2>{''.join(f'<p>{e(t)}</p>' for t in C['studio']['text'][1:])}<p>We work out of Banashankari and visit our sites often. Most of our clients come to us through people we have built for.</p></div></section>
{f'<section class="wrap sec"><div class="sechd"><h2 class="h2">The team</h2></div><ul class="team">{team}</ul></section>' if team else ''}
{f'<section class="wrap sec"><div class="sechd"><h2 class="h2">Recognition</h2></div><ul class="rec">{rec}</ul></section>' if rec else ''}
{f'<section class="wrap sec"><div class="sechd"><h2 class="h2">From our clients</h2></div><div class="quotes">{tst}</div></section>' if tst else ''}
{cta_band()}'''
    page('studio/index.html', 'Studio', body, desc=f'About {S["name"]} and principal architect {Pr["name"]}: a Bengaluru studio founded in {S["founded"]}.', image=C['studio']['image'], jsonld=[clean(org_ld())], active='studio/')


def build_services():
    sv = ''.join(f'''<section class="wrap sec split{' rev' if k % 2 else ''}" id="{s['slug']}"><div class="splitimg">{img(s['image'], s['name'], '(min-width: 900px) 50vw, 100vw')}</div><div class="splittext"><h2 class="h2">{e(s['name'])}</h2><p>{e(s['text'])}</p><p><a class="more" href="{{r}}work/">See related work</a></p></div></section>''' for k, s in enumerate(C['services']))
    proc = ''.join(f'<li><h3>{e(s["name"])}</h3><p>{e(s["text"])}</p></li>' for s in C['process'])
    body = f'''
<section class="wrap pagehd"><h1 class="display sm">Services</h1><p class="lede">Architecture, interiors and landscape, designed together and followed through on site.</p></section>
{sv}
<section class="wrap sec"><div class="sechd"><h2 class="h2">How a project runs</h2></div><ol class="proc">{proc}</ol></section>
<section class="wrap sec narrow"><h2 class="h2">{e(C['fees']['title'])}</h2><p>{e(C['fees']['text'])}</p></section>
{cta_band()}'''
    page('services/index.html', 'Services', body, desc='Architecture, interior design, workplaces, hospitality and healthcare projects in Bengaluru, from first conversation to handover.', active='services/')


def build_careers():
    Cr = C['careers']
    roles = ''.join(f'<li class="{"isph" if r.get("placeholder") else ""}"><h3>{e(r["name"])}</h3><p class="note">{e(r["type"])}</p><p>{e(r["text"])}</p><a class="more" href="mailto:{e(S["careersEmail"])}?subject={e(r["name"])}%20application">Apply by email</a></li>' for r in Cr['roles'] if keep(r, 'Open role: ' + r['name']))
    body = f'''
<section class="wrap pagehd"><h1 class="display sm">Careers</h1><p class="lede">{e(Cr['intro'])}</p><p class="actions"><a class="btn" href="mailto:{e(S['careersEmail'])}?subject=Application">Email your CV and portfolio</a></p></section>
{f'<section class="wrap sec"><div class="sechd"><h2 class="h2">Open roles</h2></div><ul class="roles">{roles}</ul></section>' if roles else '<section class="wrap sec"><p>There are no open roles right now, but we read every application.</p></section>'}'''
    page('careers/index.html', 'Careers', body, desc=f'Work at {S["name"]}, Bengaluru: open roles for architects, interior designers and interns.', active='careers/')


def build_contact():
    O = C['enquiryOptions']
    opt = lambda L: ''.join(f'<option>{e(x)}</option>' for x in L)
    cfg = {'supabaseUrl': C['enquiries']['supabaseUrl'], 'supabaseAnonKey': C['enquiries']['supabaseAnonKey'], 'whatsapp': S['whatsapp'], 'email': S['email']}
    body = f'''
<section class="wrap pagehd"><h1 class="display sm">Start a project</h1><p class="lede">A few questions help us reply with something useful. It takes about two minutes.</p></section>
<section class="wrap sec contact">
  <form class="enq" id="enq" novalidate>
    <ol class="steps" aria-label="Progress"><li aria-current="step">Your project</li><li>Your details</li></ol>
    <fieldset data-step="1">
      <legend class="vh">Your project</legend>
      <div class="f"><span class="lbl" id="l-type">What are you planning?</span><div class="opts" role="radiogroup" aria-labelledby="l-type">{''.join(f'<label class="opt"><input type="radio" name="type" value="{e(t)}"><span>{e(t)}</span></label>' for t in O['projectTypes'])}</div><p class="err" data-for="type"></p></div>
      <div class="f two"><label>Where is it?<input name="location" autocomplete="address-level2" placeholder="Area and city, e.g. JP Nagar, Bengaluru"></label>
        <label data-show="size">Plot or built-up size<input name="size" placeholder="e.g. 30 by 40 plot, or 2,400 sq ft"></label>
        <label data-show="property" hidden>Type of property<select name="property"><option value="">Choose</option><option>Apartment</option><option>Villa or independent house</option><option>Office</option><option>Shop or showroom</option><option>Clinic</option></select></label></div>
      <div class="f two"><label>When would you like to start?<select name="timeline"><option value="">Choose</option>{opt(O['timelines'])}</select></label>
        <label>Rough budget for the whole project <span class="opt-note">optional</span><select name="budget"><option value="">Prefer to discuss</option>{opt(O['budgets'])}</select></label></div>
      <div class="f"><label>Anything we should know? <span class="opt-note">optional</span><textarea name="message" rows="4" placeholder="How you'll use the space, what you love or dislike, plans or photos you can share later"></textarea></label></div>
      <p class="actions"><button type="button" class="btn" data-next>Continue</button></p>
    </fieldset>
    <fieldset data-step="2" hidden>
      <legend class="vh">Your details</legend>
      <div class="f two"><label>Your name<input name="name" autocomplete="name" required></label><label>Phone or WhatsApp<input name="phone" type="tel" autocomplete="tel" inputmode="tel" required placeholder="+91"></label></div>
      <div class="f two"><label>Email <span class="opt-note">optional</span><input name="email" type="email" autocomplete="email"></label><label>How did you hear about us? <span class="opt-note">optional</span><select name="source"><option value="">Choose</option>{opt(O['sources'])}</select></label></div>
      <div class="f"><label class="check"><input type="checkbox" name="consent" required> <span>I agree that Haarsha Architects can contact me about this enquiry. <a href="{{r}}privacy/">How we use your details</a></span></label></div>
      <div class="hp" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label></div>
      <p class="err formerr" role="alert"></p>
      <p class="actions"><button type="button" class="btn ghost" data-back>Back</button><button type="submit" class="btn">Send enquiry</button></p>
    </fieldset>
    <div class="done" hidden tabindex="-1"><h2 class="h2">Thank you</h2><p class="donemsg"></p><p class="actions"><a class="btn ghost" href="{{r}}work/">Look at more work</a></p></div>
  </form>
  <aside class="side">
    <h2>Or reach us directly</h2>
    <p><a href="tel:{e(S['phoneRaw'])}">{e(S['phone'])}</a></p>
    <p><a class="wa" href="{wa_link('Hello Haarsha Architects, I would like to talk about a project.')}" rel="noopener" target="_blank">{ICON_WA}<span>WhatsApp us</span></a></p>
    <p><a href="mailto:{e(S['email'])}">{e(S['email'])}</a></p>
    <h2>Visit the studio</h2>
    <p>{e(S['address']['line1'])}<br>{e(S['address']['line2'])}<br>{e(S['address']['city'])} {e(S['address']['postcode'])}</p>
    <p><a href="{e(S['address']['mapsUrl'])}" rel="noopener" target="_blank">Open in Google Maps</a></p>
    <p>By appointment. {'<span class="ph">' + e(S['hours']['text']) + '</span>' if S['hours'].get('placeholder') and MARK else e(S['hours']['text']) if not S['hours'].get('placeholder') else ''}</p>
    <h2>Not a project?</h2>
    <p>For press, careers and suppliers, email <a href="mailto:{e(S['email'])}">{e(S['email'])}</a>.</p>
  </aside>
</section>
<script type="application/json" id="enqcfg">{json.dumps(cfg)}</script>'''
    page('contact/index.html', 'Start a project', body, desc=f'Tell {S["name"]} about your home, interior or commercial project in Bengaluru. Call {S["phone"]} or send a short enquiry.', jsonld=[clean(org_ld())], active='contact/', bodycls='contactpage')


def build_misc():
    page('privacy/index.html', 'Privacy', f'''<section class="wrap pagehd"><h1 class="display sm">Privacy</h1></section><section class="wrap sec narrow">
<p>When you send an enquiry, we keep your name, contact details and what you tell us about your project, so that we can reply and, if we work together, run your project.</p>
<p>We don't sell or share your details with anyone for marketing. Only people at the studio who work on enquiries and projects can see them.</p>
<p>You can ask us to show, correct or delete the details we hold about you at any time by writing to <a href="mailto:{e(S['email'])}">{e(S['email'])}</a>.</p>
<p class="note">{ph('Have this page reviewed by a lawyer before launch.', 'Privacy page legal review') or ''}</p></section>''', desc='How Haarsha Architects uses the details you share with us.')
    page('404.html', 'Page not found', '<section class="wrap pagehd"><h1 class="display sm">This page has moved or no longer exists</h1><p class="lede">Try the <a href="{r}work/">work</a>, or <a href="{r}contact/">get in touch</a>.</p></section>')


def finish():
    st = os.path.join(ROOT, 'static')
    for d in ('css', 'js', 'img', 'fonts'):
        shutil.copytree(os.path.join(st, d), os.path.join(OUT, d), dirs_exist_ok=True)
    shutil.copy(os.path.join(st, 'favicon.svg'), os.path.join(OUT, 'favicon.svg'))
    urls = ['', 'work/', 'studio/', 'services/', 'careers/', 'contact/', 'privacy/'] + [f'work/{p["slug"]}/' for p in projects(False)]
    today = dt.date.today().isoformat()
    with open(os.path.join(OUT, 'sitemap.xml'), 'w') as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'  <url><loc>{S["url"]}/{u}</loc><lastmod>{today}</lastmod></url>\n' for u in urls) + '</urlset>\n')
    with open(os.path.join(OUT, 'robots.txt'), 'w') as f:
        f.write(f'User-agent: *\n{"Disallow: /" if MARK else "Allow: /"}\nSitemap: {S["url"]}/sitemap.xml\n')
    with open(os.path.join(OUT, '_headers'), 'w') as f:  # Cloudflare Pages: cache images and assets for a year
        f.write('/img/*\n  Cache-Control: public, max-age=31536000, immutable\n/css/*\n  Cache-Control: public, max-age=604800\n/js/*\n  Cache-Control: public, max-age=604800\n')


if __name__ == '__main__':
    if os.path.exists(OUT): shutil.rmtree(OUT)
    os.makedirs(OUT)
    build_home(); build_work()
    items = projects()
    for i, p in enumerate(items): build_project(p, i, items)
    build_studio(); build_services(); build_careers(); build_contact(); build_misc(); finish()
    uniq = list(dict.fromkeys(MISSING))
    print(f'Built {"FINAL" if FINAL else "preview"} site into {os.path.basename(OUT)}/  ({sum(len(f) for _, _, f in os.walk(OUT))} files)')
    print(f'Placeholders still to replace ({len(uniq)}):' if uniq else 'No placeholders left.')
    for m in uniq: print('  -', m)
