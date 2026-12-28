# CSV exports can't carry spreadsheet formulas; names like "constructor" or "__proto__" in user data can't break grouping.
# Needs the demo copy on http://localhost:8765 (see README in this folder).
import sys
from playwright.sync_api import sync_playwright
R = []
def check(n, c, info=''): R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(2500)
    out = pg.evaluate("HA.csv([['=HYPERLINK(\"http://x\",\"click\")', '+1+1', '@SUM(A1)', '-2+3', '\\t=1', 'Normal name', '-5', -5, 12.5, '-x']])")
    cells = out.split(',')
    check('cells starting with = + @ or tab are made plain text', out.startswith('"\'=HYPERLINK') and "'+1+1" in out and "'@SUM(A1)" in out and "'\t=1" in out, out)
    check('"-" followed by text is neutralised, negative numbers are not', "'-2+3" not in out and "'-x" in out and ',-5,-5,12.5,' in out, out)
    check('normal text untouched', 'Normal name' in out and "'Normal" not in out)
    check('app category lookup ignores built-in names', pg.evaluate("[HA.pcCat('constructor'), HA.pcCat('__proto__'), HA.pcCat('toString'), HA.pcCat('AutoCAD')]") == ['Other', 'Other', 'Other', 'Work'])
    pg.evaluate("() => { const D = HA.db(); D.pcusage.push({ id: 'pc-x', date: HA.today(), who: D.team[1].id, pc: 'PC-X', first: '09:00', last: '18:00', apps: { constructor: 30, __proto__: 20, toString: 'lots', AutoCAD: 60 }, byPc: {}, times: {} }); }")
    pg.evaluate("location.hash = '#pcs'"); pg.wait_for_timeout(1500); shown = pg.evaluate("document.getElementById('main').innerText")
    for t in pg.locator('[data-a="teamtab"], .tabs button').all()[:8]:
        try: t.click(timeout=800); pg.wait_for_timeout(300)
        except Exception: pass
    check('PC usage with hostile app names: Office PCs screen renders, no errors', not errs and pg.locator('.failbox').count() == 0 and 'Office' in shown and 'NaN' not in shown, (errs, shown[:200]))
    b.close()
print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
