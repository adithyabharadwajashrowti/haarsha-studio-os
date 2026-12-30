# Features from the meeting with Harsha (30 Dec 2026), demo copy on http://localhost:8765.
import sys
from playwright.sync_api import sync_playwright
R = []
def check(n, c, info=''): c = bool(c); R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto('http://localhost:8765/index.html'); pg.evaluate("localStorage.clear(); localStorage.setItem('ha-install-dismissed', 1)"); pg.reload(); pg.wait_for_timeout(1500)
    E = pg.evaluate
    D = lambda js: E("() => " + js)
    def as_(uid): E(f"() => {{ HA.db().me = '{uid}'; HA.save(); HA.render(); }}")
    def click(sel): E(f"() => document.querySelector({sel!r}).click()"); pg.wait_for_timeout(250)
    E("() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; }")
    as_('u1')

    # ---- 1. website enquiries
    E("""() => { const D = HA.db();
      D.contacts.unshift({ id: 'c-web-t1', name: 'Asha Rao', cat: 'Prospective Client', email: 'asha@example.com', phone: '+91 98450 12345', addr: '', owner: 'u1', req: 'Architecture · Residential · Independent house', style: '', loc: 'South Bengaluru (within the city)', budget: 20000000, ptype: 'Residential', source: 'Instagram', notes: '', follow: HA.today(), history: [], created: HA.today() });
      D.contacts.unshift({ id: 'c-web-t2', name: 'Vikram', cat: 'Prospective Client', email: '', phone: '9000000002', addr: '', owner: 'u1', req: '', style: '', loc: 'Mysuru, Karnataka', budget: 0, ptype: 'Interior Design', source: 'Website', notes: '', follow: '', history: [], created: HA.today() });
      D.leads.unshift({ id: 'l-web-t1', cid: 'c-web-t1', title: 'Residential · Independent house in South Bengaluru', stage: 'New Inquiry', owner: 'u1', value: 0, created: HA.today(), source: 'Instagram', web: true, srcTag: 'ig-jpnagar', notes: [],
        brief: { need: 'Architecture', sector: 'Residential', kind: 'Independent house', plot: '1000-2000', sqft: 4000, budget_min: 20000000, budget_label: '₹2 crore', region: 'In Bengaluru', zone: 'South', setting: 'Within the city', timeline: 'In the next 3 months', src: 'ig-jpnagar' } });
      D.leads.unshift({ id: 'l-web-t2', cid: 'c-web-t2', title: 'Residential interiors in Mysuru', stage: 'New Inquiry', owner: 'u1', value: 0, created: HA.today(), source: 'Website', web: true, notes: [],
        brief: { need: 'Interiors', sector: 'Residential interiors', kind: 'Apartment', sqft: 3000, budget_label: '₹1.5 crore', region: 'Elsewhere in Karnataka', city: 'Mysuru', timeline: 'Just exploring', heard: 'Google' } });
      HA.save(); HA.render(); }""")
    E("() => HA.A.lead({ dataset: { id: 'l-web-t1' } })"); pg.wait_for_timeout(300)
    t = E("() => document.querySelector('.mo').innerText")
    check('lead shows the brief from the form: type, plot, built-up, budget, area, start, ad', all(x in t for x in ['Independent house', '1000 to 2000 sq ft', '4,000 sq ft', '₹2 crore', 'South Bengaluru', 'In the next 3 months', 'Ad: ig-jpnagar']), t[:400])
    href = E("() => document.querySelector('[data-a=enqack]').href")
    check('"Reply on WhatsApp" opens their number with the we-will-get-back message', href.startswith('https://wa.me/919845012345?text=') and 'get%20back%20to%20you%20shortly' in href and 'Asha' in href, href)
    click('[data-a=enqack]')
    check('…opens WhatsApp and notes the reply on the lead', D("window.__opened.length") == 1 and 'Replied on WhatsApp' in D("HA.db().leads.find(l => l.id === 'l-web-t1').notes[0].t"))
    E("() => HA.A.lead({ dataset: { id: 'l-web-t1' } })"); pg.wait_for_timeout(200); click('[data-a=enqdecline]')
    msg = E("() => document.getElementById('decmsg').value")
    check('"Not taking this up": a polite message, editable, before anything is sent', 'fully committed' in msg and 'Asha' in msg and 'home project' in msg, msg)
    click('[data-a=enqdecsend][data-via=WhatsApp]')
    l = D("HA.db().leads.find(l => l.id === 'l-web-t1')")
    check('…sent on WhatsApp: lead moves to Not proceeding, with the date and how', l['stage'] == 'Not Proceeding' and l['declined'] and l['declinedVia'] == 'WhatsApp' and 'Declined by the studio' in l['notes'][0]['t'], l['stage'])
    check('…the WhatsApp message is the edited text, to their number', 'wa.me/919845012345' in D("window.__opened[1]") and 'fully%20committed' in D("window.__opened[1]"))
    E("() => HA.A.lead({ dataset: { id: 'l-web-t1' } })"); pg.wait_for_timeout(200)
    check('a declined lead no longer offers reply or decline, and says when it was declined', E("() => !document.querySelector('[data-a=enqack]') && !document.querySelector('[data-a=enqdecline]') && document.querySelector('.mo').innerText.includes('Declined')"))
    E("() => HA.close(true)")
    E("() => { HA.ui.crm.tab = 'conv'; location.hash = 'crm'; HA.render(); }"); pg.wait_for_timeout(400)
    t = E("() => document.getElementById('main').innerText")
    check('CRM conversion: where enquiries come from, by area, ad, type and budget', all(x in t for x in ['Where enquiries come from', 'By area', 'South Bengaluru', 'Mysuru', 'By ad or source', 'Ad: ig-jpnagar', 'By type', 'By budget']), t[-600:])
    check('…with how each area turned out', 'South Bengaluru: 0 confirmed, 1 not proceeding' in t)

    check('no page errors', not errs, errs)
    b.close()
print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
