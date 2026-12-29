# Corrupt every new practice-manual field (lead, deputy, cover, handovers, drawing status, people, recipients, returns)
# with junk and check that the team tab, drawing register and Action Centre still render with no errors.
# Needs the demo copy on http://localhost:8765.
import json, random, sys
from playwright.sync_api import sync_playwright
JUNK = [None, 0, -1, 1e308, '', ' ', '__proto__', 'constructor', '<img src=x onerror=window.__x=1>', [], [None, 5, 'x'], {}, {'acting': 5}, True, 'Issued', 'Superseded', '9999-99-99', 'x' * 5000]
FIELDS_P = ['projLead', 'deputy', 'cover', 'handovers']
FIELDS_D = ['status', 'author', 'checker', 'checkedBy', 'sentBy', 'issuer', 'recipients', 'returns', 'purpose', 'released', 'rev', 'no', 'file', 'sentAt', 'supersededBy']
R = []
def check(n, c, info=''): c = bool(c); R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1300, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    for seed in range(6):
        random.seed(seed); errs.clear()
        pg.goto('http://localhost:8765/index.html'); pg.evaluate("localStorage.clear(); localStorage.setItem('ha-install-dismissed', 1)"); pg.reload(); pg.wait_for_timeout(1200)
        plan = {'p': [[f, random.choice(JUNK)] for f in FIELDS_P for _ in range(1)], 'd': [[f, random.choice(JUNK)] for f in FIELDS_D]}
        pg.evaluate("""plan => { const D = HA.db(); D.projects.forEach((p, i) => { if (i % 2 === 0) plan.p.forEach(([k, v]) => { p[k] = v; }); });
            D.drawings.forEach((d, i) => { if (i % 2 === 0) plan.d.forEach(([k, v]) => { d[k] = v; }); }); HA.save(); }""", plan)
        for pid in pg.evaluate("HA.db().projects.slice(0, 6).map(p => p.id)"):
            for t in ['team', 'drawreg']:
                pg.evaluate(f"() => {{ HA.ui.ws = HA.ui.ws || {{}}; HA.ui.ws['{pid}'] = '{t}'; location.hash = 'p-{pid}'; HA.render(); }}"); pg.wait_for_timeout(120)
                for a in ['dwsend', 'dwapprove', 'dwissue', 'dwedit', 'dwnewrev', 'dwack', 'pmcover', 'pmend', 'pmaccept', 'pmlead']:
                    pg.evaluate(f"() => {{ const el = document.querySelector('[data-a={a}]'); if (el) el.click(); }}"); pg.wait_for_timeout(60); pg.evaluate("() => HA.close && HA.close(true)")
        pg.evaluate("() => { location.hash = 'actions'; HA.render(); }"); pg.wait_for_timeout(400)
        n = pg.evaluate("HA.actionItems().length")
        boxes = pg.locator('.failbox').count(); ran = pg.evaluate("window.__x === 1")
        check(f'seed {seed}: team tabs, drawing registers, their buttons and the Action Centre ({n} items) run with junk in every new field', not errs and not ran and boxes == 0, (errs[:3], boxes, ran))
    b.close()
print(f'{sum(R)} passed, {len(R) - sum(R)} failed'); sys.exit(0 if all(R) else 1)
