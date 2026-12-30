# The clicks-only enquiry brief (docs/www/js/brief.js): the studio's minimums, the budget worked out from the area,
# branching per kind of project, the ad tag, Back, and what reaches the database.
# Run from the repository root: python3 tests/security/website_brief.py
import functools, http.server, json, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'docs', 'www'); PORT = 8984
class TS(socketserver.ThreadingMixIn, http.server.HTTPServer): daemon_threads = True; allow_reuse_address = True
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = TS(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
R = []
def check(n, c, info=''): c = bool(c); R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))
sent = []
with sync_playwright() as p:
    b = p.chromium.launch()
    def page(q='', w=1280):
        ctx = b.new_context(viewport={'width': w, 'height': 900}); pg = ctx.new_page(); pg.errs = []
        pg.on('pageerror', lambda e: pg.errs.append(str(e)[:200]))
        def handle(route):
            if route.request.method == 'OPTIONS': return route.fulfill(status=204, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST'})
            sent.append(json.loads(route.request.post_data or '{}')); route.fulfill(status=201, headers={'Access-Control-Allow-Origin': '*'}, body='')
        pg.route('**/rest/v1/enquiries*', handle)
        pg.goto(f'http://127.0.0.1:{PORT}/contact/{q}'); pg.wait_for_selector('#brief .bopt'); return pg
    ask = lambda pg: pg.inner_text('#brief .bask')
    opts = lambda pg: pg.locator('#brief .bopt').all_inner_texts()
    def pick(pg, text): pg.locator('#brief .bopt', has_text=text).first.click(); pg.wait_for_timeout(20)
    def details(pg):
        pg.fill('[name=name]', 'Asha Rao'); pg.fill('[name=phone]', '98450 12345'); pg.fill('[name=email]', 'asha@example.com')
        pg.locator('[name=consent]').check(force=True); pg.click('button[type=submit]'); pg.wait_for_selector('.done:not([hidden])')

    # 1. residential house: Harsha's rules
    pg = page()
    check('first question is Architecture or Interiors', ask(pg) == 'What do you need?' and len(opts(pg)) == 2, opts(pg))
    pick(pg, 'Architecture'); pick(pg, 'Residential'); pick(pg, 'Independent house')
    o = opts(pg); check('plot sizes start at 1,000 sq ft (nothing smaller is offered)', o[0].startswith('1,000 to 2,000') and not any('500' in x for x in o), o)
    pick(pg, '1,000 to 2,000')
    o = opts(pg); check('a 1,000-2,000 plot: built-up choices start at 4,000 sq ft, buttons only', o[0] == 'About 4,000 sq ft' and pg.locator('#brief input').count() == 0, o)
    pick(pg, 'About 4,000')
    o = opts(pg); check('4,000 sq ft at ₹5,000 a sq ft: budget choices start at ₹2 crore, no wide ranges', o[0] == '₹2 crore' and not any('to' in x for x in o), o)
    pick(pg, '₹2.5 crore')
    pick(pg, 'In Bengaluru'); pick(pg, 'South Bengaluru'); pick(pg, 'Within the city'); pick(pg, 'In the next 3 months')
    check('asks how they heard about the studio when the link has no ad tag', 'hear' in ask(pg))
    pick(pg, 'Instagram')
    check('all questions answered: moves to the contact details', pg.is_visible('[name=name]'))
    details(pg)
    E = sent[-1]; B = E.get('brief', {})
    check('saved with the brief: house, plot, 4,000 sq ft, budget from ₹2.5 crore, South Bengaluru',
          B.get('sector') == 'Residential' and B.get('kind') == 'Independent house' and B.get('plot') == '1000-2000' and B.get('sqft') == 4000 and B.get('budget_min') == 25000000 and B.get('zone') == 'South', B)
    check('…readable fields for the studio too', E['project_type'] == 'Architecture · Residential · Independent house' and 'South Bengaluru' in E['location'] and E['budget'] == '₹2.5 crore', E)
    check('no page errors', not pg.errs, pg.errs)

    # 2. interiors, ad tag, Back
    pg = page('?src=ig-JPnagar_Interiors%3Cscript%3E')
    pick(pg, 'Interiors'); pick(pg, 'Residential interiors'); pick(pg, 'Apartment')
    o = opts(pg); check('residential interiors: sizes start at 2,000 sq ft', o[0] == 'About 2,000 sq ft', o)
    pick(pg, 'About 3,000')
    o = opts(pg); check('3,000 sq ft interiors at ₹5,000: budget starts at ₹1.5 crore', o[0] == '₹1.5 crore', o)
    pg.click('#brief .btn.ghost'); pg.wait_for_timeout(30)
    check('Back returns to the previous question', 'big is the space' in ask(pg), ask(pg))
    pick(pg, 'About 5,000'); o = opts(pg); check('…and a new answer recalculates the budget (5,000 sq ft: ₹2.5 crore)', o[0] == '₹2.5 crore', o)
    pick(pg, '₹2.5 crore'); pick(pg, 'Outside Karnataka')
    check('outside Karnataka: one short box for the city', pg.locator('#brief input').count() == 1)
    pg.fill('#brief input', 'Chennai'); pg.click('#brief .actions .btn:not(.ghost)'); pick(pg, 'Just exploring')
    check('an ad link skips "how did you hear" (the tag says it)', pg.is_visible('[name=name]'))
    pg.click('[data-back]'); pg.wait_for_timeout(50)
    check('Back from the details step reopens the last question', 'start' in ask(pg), ask(pg))
    pick(pg, 'Just exploring'); details(pg)
    E = sent[-1]
    check('ad tag cleaned to safe characters and saved', E.get('src_tag') == 'ig-jpnagar_interiorsscript' and E['brief']['src'] == E['src_tag'], E.get('src_tag'))
    check('city saved, region outside Karnataka', E['brief']['city'] == 'Chennai' and 'outside Karnataka' in E['location'], E['location'])

    # 3. master planning: no budget question; commercial uses its own (draft) rate
    pg = page(); pick(pg, 'Architecture'); pick(pg, 'Urban or master planning')
    check('master planning asks the site size, not a built-up area', 'site' in ask(pg), ask(pg))
    pick(pg, '5 to 25'); check('…and no budget question', 'Where' in ask(pg), ask(pg))
    pg = page(); pick(pg, 'Architecture'); pick(pg, 'Commercial'); pick(pg, '2,000 to 3,000')
    o = opts(pg); check('commercial: built-up from twice the plot (4,000)', o[0] == 'About 4,000 sq ft', o)

    # 4. phone layout and the old ?type= links
    pg = page('?type=Apartment%20or%20villa%20interiors', w=390)
    check('old links with ?type=…interiors start on the interiors questions', 'kind of project' in ask(pg) and 'Residential interiors' in opts(pg), opts(pg))
    w = pg.evaluate("Math.max(...[...document.querySelectorAll('#brief .bopt')].map(e => e.getBoundingClientRect().right))")
    check('phone (390 px): buttons fit the screen and are at least 52 px tall', w <= 390 and pg.evaluate("Math.min(...[...document.querySelectorAll('#brief .bopt')].map(e => e.getBoundingClientRect().height))") >= 52, w)
    pg.screenshot(path='/tmp/brief_phone.png', full_page=True)
    b.close()
srv.shutdown(); print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
