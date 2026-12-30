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

    # ---- 2. deliverables, packages, handover, fees, hours, SketchUp
    as_('u1')
    E("() => { HA.ui.ws = HA.ui.ws || {}; HA.ui.ws.p2 = 'drawreg'; location.hash = 'p-p2'; HA.render(); }"); pg.wait_for_timeout(400)
    t = E("() => document.getElementById('main').innerText")
    check('drawing register: a "Deliverables and packages" card with Set up', 'Deliverables and packages' in t and E("() => !!document.querySelector('[data-a=pkgsetup]')"))
    before = D("HA.db().drawings.filter(d => d.pid === 'p2').length")
    E("() => HA.A.pkgsetup({ dataset: { id: 'p2' } })"); pg.wait_for_timeout(300)
    E("""() => { const set = (k, v) => { const el = document.getElementById('f_' + k); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); };
      set('tpl', 'Residential architecture'); set('type', '1'); set('hoursBudget', '10'); set('onb', '65');
      document.querySelectorAll('#f_mkfee input').forEach(i => i.checked = true); document.getElementById('mf').requestSubmit(); }"""); pg.wait_for_timeout(400)
    P = D("HA.proj('p2')")
    check('set up: 4 packages, each with the client decisions it needs first', len(P['pkgs']) == 4 and P['pkgs'][0]['needs'][0]['t'].startswith('Automation') and P['hoursBudget'] == 10, P.get('pkgs'))
    n1 = D("HA.db().drawings.filter(d => d.pid === 'p2' && d.planned).length")
    check('…a type 1 house gets the smaller list (no automation, HVAC or lift drawings)', n1 >= 12 and D("!HA.db().drawings.some(d => d.pid === 'p2' && d.planned && ['AU-101','AU-201','H-201','A-209'].includes(d.no))"), n1)
    check('…existing drawings are kept', D("HA.db().drawings.filter(d => d.pid === 'p2').length") == before + n1)
    fs = D("HA.db().feestages.filter(f => f.pid === 'p2' && (f.stage === 'Onboarding' || f.pkg))")
    check('…fee schedule: 65% at onboarding, the rest split across the 4 packages', len(fs) == 5 and fs[0]['pct'] == 65 and all(abs(f['pct'] - 8.75) < 0.01 for f in fs[1:]), [(f['stage'], f['pct']) for f in fs])
    t = E("() => document.getElementById('main').innerText")
    check('the card lists the packages with drawings issued and fee due on handover', 'Package 1: Foundation and structure' in t and '0 of' in t and 'Due on handover' in t)
    E("() => HA.A.dwadd({ dataset: { id: 'p2' } })"); pg.wait_for_timeout(250)
    check('adding a drawing offers its package', E("() => [...document.querySelectorAll('#f_pkg option')].map(o => o.textContent).includes('Package 3: Finishes')"))
    E("() => HA.close(true)")
    # finish package 4: issue every drawing in it
    E("() => { HA.db().drawings.filter(d => d.pid === 'p2' && d.pkg === 'pk4').forEach(d => Object.assign(d, { status: 'Issued', released: HA.today(), purpose: 'GFC', issuer: 'u1', author: 'u3', checker: 'u2', checkedBy: 'u2', recipients: [{ name: 'Contractor', ack: HA.today() }] })); HA.save(); HA.render(); }"); pg.wait_for_timeout(300)
    lead = D("HA.lead(HA.proj('p2'))")
    check('a complete package asks its lead to hand it over', any(k.startswith('pkgh:p2:pk4|' + lead) for k in E("() => HA.actionItems().map(i => i.key + '|' + i.owner)")))
    t = E("() => document.getElementById('main').innerText")
    check('…and the card says "Complete: hand over"', 'complete: hand over' in t.lower())
    E("() => HA.A.pkghand({ dataset: { id: 'p2', k: '3' } })"); pg.wait_for_timeout(250)
    E("""() => { const el = document.getElementById('f_via'); el.value = 'By hand'; el.dispatchEvent(new Event('input', {bubbles: true})); document.getElementById('mf').requestSubmit(); }"""); pg.wait_for_timeout(300)
    h = D("HA.proj('p2').pkgs[3].handover")
    check('handover recorded for good: date, who, to whom, how, and the list of drawings with revisions', h and h['via'] == 'By hand' and h['by'] == 'u1' and len(h['list']) >= 3 and all(x['rev'] and x['issued'] for x in h['list']), h)
    check('…the reminder to hand over is gone', not any(k.startswith('pkgh:p2:pk4') for k in E("() => HA.actionItems().map(i => i.key)")))
    keys = E("() => HA.actionItems().map(i => i.key + '|' + i.owner)")
    check('…accounts is asked to invoice the package fee', any(k.startswith('pkgf:p2:pk4|u7') for k in keys), [k for k in keys if 'pkgf' in k])
    E("() => { window.__opened = []; const c0 = URL.createObjectURL; URL.createObjectURL = b => { window.__blob = b; return c0.call(URL, b); }; HA.A.pkgsheet({ dataset: { id: 'p2', k: '3' } }); URL.createObjectURL = c0; }")
    check('handover sheet opens as a printable page', D("window.__opened.length === 1 && window.__opened[0].startsWith('blob:')"))
    html = E("async () => await window.__blob.text()")
    check('…listing every drawing, revision and issue date, with signature lines', 'Drawing handover' in html and 'A-401' in html and 'Received by the client' in html and 'Compound wall and gate' in html)
    E("() => { HA.ui.ws.p2 = 'drawreg'; HA.render(); }"); pg.wait_for_timeout(200)
    t = E("() => document.getElementById('main').innerText")
    check('finance sees "Ready to invoice" on the handed-over package', 'handed over' in t.lower() and 'ready to invoice' in t.lower())
    as_('u3'); E("() => { HA.ui.ws.p2 = 'drawreg'; location.hash = 'p-p2'; HA.render(); }"); pg.wait_for_timeout(300)
    t = E("() => document.getElementById('main').innerText")
    check('a project architect sees the packages but not the fees', 'Package 2: Superstructure' in t and 'Ready to invoice' not in t and 'Due on handover' not in t)
    as_('u1')
    E("() => { const D = HA.db(); D.timesheets = D.timesheets || []; D.timesheets.push({ id: 'ts-x1', pid: 'p2', who: 'u3', date: HA.today(), hours: 9, note: '' }); HA.save(); }")
    keys = E("() => HA.actionItems().map(i => i.key + '|' + i.owner)")
    check('hours: 80% of the budget used tells the lead', any(k.startswith('hrs80:p2') for k in keys), [k for k in keys if 'hrs' in k])
    E("() => { HA.db().timesheets.push({ id: 'ts-x2', pid: 'p2', who: 'u3', date: HA.today(), hours: 2, note: '' }); HA.save(); }")
    keys = E("() => HA.actionItems().map(i => i.key + '|' + i.owner)")
    check('…over budget tells the principal', any(k.startswith('hrs100:p2') and k.endswith('|u1') for k in keys))
    E("() => HA.A.pkgskp({ dataset: { id: 'p2' } })"); pg.wait_for_timeout(200)
    E("""() => { const el = document.getElementById('f_skpLink'); el.value = 'javascript:alert(1)'; el.dispatchEvent(new Event('input', {bubbles: true})); document.getElementById('mf').requestSubmit(); }"""); pg.wait_for_timeout(200)
    check('SketchUp link: only https links are accepted', D("!HA.proj('p2').skpLink") and E("() => !!document.getElementById('mf')"))
    E("""() => { const el = document.getElementById('f_skpLink'); el.value = 'https://drive.google.com/file/d/abc'; el.dispatchEvent(new Event('input', {bubbles: true})); document.getElementById('mf').requestSubmit(); }"""); pg.wait_for_timeout(200)
    check('…and the register links to the model', D("HA.proj('p2').skpLink") == 'https://drive.google.com/file/d/abc' and E("() => !!document.querySelector('a[href=\"https://drive.google.com/file/d/abc\"]')"))
    E("() => HA.F.doc(null, 'p2')"); pg.wait_for_timeout(250)
    pg.set_input_files('#f_files', files=[{'name': 'model.skp', 'mimeType': 'application/octet-stream', 'buffer': b'sketchup'}])
    E("() => document.getElementById('mf').requestSubmit()"); pg.wait_for_timeout(250)
    check('uploading a SketchUp file is refused, pointing to the link', 'SketchUp model' in E("() => document.getElementById('ferr').textContent"), E("() => document.getElementById('ferr').textContent"))
    E("() => HA.close(true)")

    check('no page errors', not errs, errs)
    b.close()
print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
