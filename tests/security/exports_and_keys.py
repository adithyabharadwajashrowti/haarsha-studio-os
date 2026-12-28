# CSV exports can't carry spreadsheet formulas; names like "constructor" or "__proto__" in user data can't break grouping.
# Needs the demo copy on http://localhost:8765 (see README in this folder).
import sys
from playwright.sync_api import sync_playwright
R = []
def check(n, c, info=''): R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(2500)
    cells = pg.evaluate("""[ '=HYPERLINK(\"http://x\",\"click\")', '+1+1', '@SUM(A1)', '-2+3', '\\t=1', '\\r=1', ' =1+1', '\\u00a0@x', '\\uff1d1', 'Normal name', '-5', -5, 12.5, '1,20,000', '-12.5', '-x', '+91 98450 12345' ].map(HA.csvCell)""")
    bad = ['=HYPERLINK', '+1+1', '@SUM', '-2+3', '\t=1', '\r=1', ' =1+1', '\u00a0@x', '\uff1d1', '-x', '+91']
    unsafe = [c for c in cells if isinstance(c, str) and any(c.lstrip('"').startswith(x) for x in bad)]
    check('every cell starting (after spaces) with = + - @, full-width forms, tab or CR becomes text', not unsafe, (unsafe, cells))
    check('plain numbers stay numbers: -5, 12.5, 1,20,000, -12.5', cells[10] == '-5' and cells[11] == '-5' and cells[12] == '12.5' and cells[13] == '"1,20,000"' and cells[14] == '-12.5', cells[10:15])
    check('normal text untouched', cells[9] == 'Normal name')
    check('every export goes through the same rule (HA.csv uses HA.csvCell)', pg.evaluate("HA.csv([['=1','x']])") == "'=1,x")
    check('lookup tables ignore built-in names (HA.own)', pg.evaluate("[HA.own({a:1},'constructor'), HA.own({a:1},'toString'), HA.own({a:1},'__proto__'), HA.own({a:1},'a'), HA.own(null,'a')]") == [None, None, None, 1, None])
    pg.evaluate("location.hash = '#constructor'"); pg.wait_for_timeout(600)
    check('an address like #constructor goes to the overview, no error', pg.evaluate("location.hash") in ('#overview', '') and not errs, (pg.evaluate("location.hash"), errs))
    pg.evaluate("location.hash = '#overview'"); pg.wait_for_timeout(400)
    pg.evaluate("() => { const D = HA.db(); D.ideas.push({ id: 'idz', title: 'x', col: 'constructor', by: D.team[0].id, notes: '' }); const t = D.tasks[0]; t.pri = 'toString'; D.appts && D.appts[0] && (D.appts[0].type = 'constructor'); }")
    for h in ['#marketing', '#tasks', '#calendar', '#overview']:
        pg.evaluate(f"location.hash = '{h}'"); pg.wait_for_timeout(700)
    check('records holding built-in names as their status, priority or type: screens render, no errors', not errs and pg.locator('.failbox').count() == 0, errs)
    check('app category lookup ignores built-in names', pg.evaluate("[HA.pcCat('constructor'), HA.pcCat('__proto__'), HA.pcCat('toString'), HA.pcCat('AutoCAD')]") == ['Other', 'Other', 'Other', 'Work'])
    pg.evaluate("() => { const D = HA.db(); D.pcusage.push({ id: 'pc-x', date: HA.today(), who: D.team[1].id, pc: 'PC-X', first: '09:00', last: '18:00', apps: { constructor: 30, __proto__: 20, toString: 'lots', AutoCAD: 60 }, byPc: {}, times: {} }); }")
    pg.evaluate("location.hash = '#pcs'"); pg.wait_for_timeout(1500); shown = pg.evaluate("document.getElementById('main').innerText")
    for t in pg.locator('[data-a="teamtab"], .tabs button').all()[:8]:
        try: t.click(timeout=800); pg.wait_for_timeout(300)
        except Exception: pass
    check('PC usage with hostile app names: Office PCs screen renders, no errors', not errs and pg.locator('.failbox').count() == 0 and 'Office' in shown and 'NaN' not in shown, (errs, shown[:200]))
    b.close()
print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
