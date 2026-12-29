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
        # registers, rates, timesheets and the new task fields: junk values, junk entries and records pointing nowhere
        reg = {k: [[f, random.choice(JUNK)] for f in fs] for k, fs in {
            'moms': ['date', 'kind', 'points', 'issued'], 'cdecisions': ['what', 'owner', 'due', 'status', 'created'], 'consults': ['consultant', 'item', 'due', 'status'],
            'materials': ['category', 'lead', 'needBy', 'approval', 'procurement'], 'snags': ['item', 'kind', 'due', 'status', 'pri'], 'timesheets': ['who', 'hours', 'date', 'stage'],
            'checklist': ['stage', 'item', 'owner', 'status', 'due'], 'rates': ['who', 'perHour']}.items()}
        tk = [[f, random.choice(JUNK)] for f in ['origDue', 'delay', 'dep', 'est', 'actual', 'reviewer', 'pri']]
        pg.evaluate("""([reg, tk]) => { const D = HA.db(); Object.entries(reg).forEach(([k, fs]) => {
            D[k] = Array.isArray(D[k]) ? D[k] : []; D[k].push(null, 5, 'junk', [], { id: 'zz-' + k, pid: 'p2' }, { id: 'zy-' + k, pid: 'nope' });
            D[k].forEach(r => { if (r && typeof r === 'object') fs.forEach(([f, v]) => { r[f] = v; }); }); });
            D.tasks.forEach((t, i) => { if (i % 3 === 0) tk.forEach(([f, v]) => { t[f] = v; }); });
            D.settings.manual = [true, 'yes', 1, null][Math.floor(Math.random() * 4)]; HA.save(); }""", [reg, tk])
        for pid in pg.evaluate("HA.db().projects.slice(0, 6).map(p => p.id)"):
            for t in ['team', 'drawreg']:
                pg.evaluate(f"() => {{ HA.ui.ws = HA.ui.ws || {{}}; HA.ui.ws['{pid}'] = '{t}'; location.hash = 'p-{pid}'; HA.render(); }}"); pg.wait_for_timeout(120)
                for a in ['dwsend', 'dwapprove', 'dwissue', 'dwedit', 'dwnewrev', 'dwack', 'pmcover', 'pmend', 'pmaccept', 'pmlead']:
                    pg.evaluate(f"() => {{ const el = document.querySelector('[data-a={a}]'); if (el) el.click(); }}"); pg.wait_for_timeout(60); pg.evaluate("() => HA.close && HA.close(true)")
        for k in ['moms', 'cdecisions', 'consults', 'materials', 'snags', 'timesheets', 'checklist']:
            pg.evaluate(f"() => {{ HA.ui.ws = HA.ui.ws || {{}}; HA.ui.ws.p2 = 'registers'; (HA.ui.reg = HA.ui.reg || Object.create(null)).p2 = '{k}'; location.hash = 'p-p2'; HA.render(); }}"); pg.wait_for_timeout(100)
            for a in ['pmregedit', 'pmregadd', 'pmchkcopy', 'pmstages']:
                pg.evaluate(f"() => {{ const el = document.querySelector('[data-a={a}]'); if (el) el.click(); }}"); pg.wait_for_timeout(60); pg.evaluate("() => HA.close && HA.close(true)")
        for rep in ['Monthly performance', 'Practice independence', 'Timesheet hours', 'Hours and cost']:
            pg.evaluate(f"() => HA.report('{rep}', '2020-01-01', '2030-12-31', 'all')")
        for h in ['settings', 'tasks', 'overview', 'documents', 'reports']:
            pg.evaluate(f"() => {{ location.hash = '{h}'; HA.render(); }}"); pg.wait_for_timeout(150)
        pg.evaluate("() => { location.hash = 'actions'; HA.render(); }"); pg.wait_for_timeout(400)
        n = pg.evaluate("HA.actionItems().length")
        boxes = pg.locator('.failbox').count(); ran = pg.evaluate("window.__x === 1")
        diag = pg.evaluate("(()=>{try{return JSON.parse(localStorage.getItem('ha-diag')||'[]').filter(d=>d.kind==='fail').map(d=>d.msg).slice(-3)}catch(e){return []}})()")
        check(f'seed {seed}: team tabs, drawing registers, their buttons and the Action Centre ({n} items) run with junk in every new field (registers, rates, task fields, settings included)', not errs and not ran and boxes == 0, (errs[:3], boxes, ran, diag))
    b.close()
print(f'{sum(R)} passed, {len(R) - sum(R)} failed'); sys.exit(0 if all(R) else 1)
