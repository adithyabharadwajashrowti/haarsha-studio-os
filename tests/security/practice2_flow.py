# Practice manual part 2 in the app (demo copy on http://localhost:8765): P1-P5 priorities and the task record,
# the escalation ladder (right owner, right people see it), the registers and stage checklist, practice manual mode
# (stages, fee split, folders), the new reports, health labels and the morning review.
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
    def fill(vals):
        for k, v in vals.items():
            if isinstance(v, list): E(f"() => document.querySelectorAll('#f_{k} input').forEach(i => i.checked = {v!r}.includes(i.value))")
            else: E("([k, v]) => { const el = document.getElementById('f_' + k); el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); }", [k, str(v)])
        E("() => document.getElementById('mf').requestSubmit()"); pg.wait_for_timeout(300)
    err = lambda: E("() => (document.querySelector('.ferrf') || document.getElementById('ferr') || {}).textContent || ''")
    open_ = lambda: E("() => !!document.getElementById('mf')")
    keys = lambda: E("() => HA.actionItems().map(i => i.key + '|' + i.owner)")
    day = lambda n: E(f"() => {{ const d = HA.pd(HA.today()); d.setDate(d.getDate() + {n}); return HA.iso(d); }}")   # the app's own date (India time)
    as_('u1')

    # ---- priorities and the task record
    E("() => HA.F.task(null, { pid: 'p2' })"); pg.wait_for_timeout(300)
    labels = E("() => [...document.querySelectorAll('#f_pri option')].map(o => o.textContent.slice(0, 11))")
    check('the task form offers P1 Critical to P5 Planned', labels == ['P1 Critical', 'P2 High: ur', 'P3 Medium: ', 'P4 Routine:', 'P5 Planned:'], labels)
    check('…plus reviewer, estimated and actual hours, "waits for" and delay reason', E("() => ['reviewer','est','actual','dep','delay'].every(k => document.getElementById('f_' + k))"))
    fill({'title': 'Research facade options', 'who': 'u5', 'pri': 'Planned', 'due': day(10), 'est': '6'})
    t = D("HA.db().tasks.find(t => t.title === 'Research facade options')")
    check('a new task keeps its original deadline and who created it', t['origDue'] == day(10) and t['by'] == 'u1' and t['est'] == 6, t)
    E(f"() => HA.F.task(HA.db().tasks.find(t => t.id === '{t['id']}'))"); pg.wait_for_timeout(300); fill({'due': day(14)})
    t = D(f"HA.db().tasks.find(t => t.id === '{t['id']}')")
    check('moving the deadline keeps the original date', t['origDue'] == day(10) and t['due'] == day(14), t)
    check('…and a deadline moved without a reason is flagged', any(k.startswith('tlr:' + t['id']) for k in keys()))
    E(f"() => HA.F.task(HA.db().tasks.find(t => t.id === '{t['id']}'))"); pg.wait_for_timeout(300)
    check('the edit form shows the original date', 'originally' in E("() => document.querySelector('label:has(#f_due)').textContent"))
    fill({'delay': 'Client asked for two more options'})
    check('…adding the reason clears the flag', not any(k.startswith('tlr:' + t['id']) for k in keys()))
    E("() => { location.hash = 'tasks'; HA.render(); }"); pg.wait_for_timeout(400)
    check('task lists carry the P-labels', 'P1 Critical' in E("() => document.getElementById('main').textContent") and '>Medium<' not in E("() => document.getElementById('main').innerHTML"))

    # ---- escalation ladder
    E(f"""() => {{ const D = HA.db(); [[1,'Medium','e1'],[3,'Medium','e3'],[6,'Low','e5'],[1,'Urgent','eu']].forEach(([n, pri, id]) => {{ const d = HA.pd(HA.today()); d.setDate(d.getDate() - n);
      D.tasks.push({{ id, pid: 'p2', title: 'Ladder ' + id, who: 'u5', pri, due: HA.iso(d), status: 'In progress', cat: 'Drafting', subs: [], comments: [], archived: false, created: '2026-12-01', origDue: HA.iso(d) }}); }});
      ['r2', 'r0'].forEach((id, k) => {{ const d = HA.pd(HA.today()); d.setDate(d.getDate() + (k ? 0 : 2)); D.tasks.push({{ id, pid: 'p2', title: 'Remind ' + id, who: 'u5', pri: 'Medium', due: HA.iso(d), status: 'To do', cat: 'Drafting', subs: [], comments: [], archived: false, created: '2026-12-01' }}); }}); HA.save(); }}""")
    lead = D("HA.lead(HA.proj('p2'))"); K = keys()
    own = lambda pre: [k.split('|')[1] for k in K if k.startswith(pre)]
    check('1 day overdue goes to the project lead', own('esc1:e1') == [lead], own('esc1:e1'))
    check('3 days overdue goes to the Associate (the principal when there is none)', own('esc3:e3') == ['u1'], own('esc3:e3'))
    check('5+ days overdue: the Associate reviews recovery', own('esc5:e5') == ['u1'] and 'reserved matters' in E("() => HA.actionItems().find(i => i.key.startsWith('esc5:e5')).action"))
    check('a P1 critical task goes to the lead at once, top priority', own('esc1:eu') == [lead] and D("HA.actionItems().find(i => i.key.startsWith('esc1:eu')).pri") == 0)
    check("48-hour and due-today reminders don't fill the principal's list", not any(k.startswith(('tl48:', 'tl0:')) for k in K))
    as_('u5'); K5 = keys()
    check('…the person doing the work gets them', any(k.startswith('tl48:r2') for k in K5) and any(k.startswith('tl0:r0') for k in K5), [k for k in K5 if k.startswith('tl')])
    check("someone else's escalations aren't shown to the junior", not any(k.startswith('esc') for k in K5) and all(k.split('|')[1] == 'u5' for k in K5), [k for k in K5 if not k.endswith('|u5')][:5])
    as_('u1')

    # ---- registers (the demo has one of each on p2)
    K = keys()
    for pre, what in [('mom:', 'minutes not issued in 24 hours'), ('dec:', 'client decision pending 3+ days'), ('con:', 'consultant submission late'), ('mat:', 'material to order before its lead time'), ('sng:', 'snag not rectified')]:
        check(f'Action Centre: {what}', any(k.startswith(pre) for k in K))
    E("() => { HA.ui.ws = HA.ui.ws || {}; HA.ui.ws.p2 = 'registers'; location.hash = 'p-p2'; HA.render(); }"); pg.wait_for_timeout(400)
    tabs = E("() => [...document.querySelectorAll('[data-a=pmregtab]')].map(b => b.textContent)")
    check('the Registers tab has all seven registers', tabs == ['Minutes of meetings', 'Client decisions', 'Consultants', 'Materials and procurement', 'Snagging and handover', 'Timesheets', 'Stage checklist'], tabs)
    for k in ['moms', 'cdecisions', 'consults', 'materials', 'snags', 'timesheets', 'checklist']:
        E(f"() => {{ (HA.ui.reg = HA.ui.reg || Object.create(null)).p2 = '{k}'; HA.render(); }}"); pg.wait_for_timeout(150)
    E("() => { HA.ui.reg.p2 = 'checklist'; HA.render(); }"); pg.wait_for_timeout(200); click('[data-a="pmchkcopy"][data-id="p2"]')
    n = D("HA.db().checklist.filter(c => c.pid === 'p2').length")
    check('"Copy the standard checklist" adds the manual\'s checks across 8 gates', n == 31 and len(set(D("HA.db().checklist.filter(c => c.pid === 'p2').map(c => c.stage)"))) == 8, n)
    check('…each check has an owner', D("HA.db().checklist.filter(c => c.pid === 'p2').every(c => c.owner)"))
    cid = D("HA.db().checklist.find(c => c.pid === 'p2').id"); click(f'[data-a="pmregedit"][data-k="checklist"][data-id="{cid}"]'); fill({'status': 'Not applicable', 'reason': ''})
    check('marking a check "Not applicable" needs a reason', open_() and 'Say why' in err(), err())
    fill({'status': 'Not applicable', 'reason': 'Soil report supplied by the client'}); check('…with a reason it is accepted', D(f"HA.db().checklist.find(c => c.id === '{cid}').status") == 'Not applicable')
    E("() => { HA.ui.reg.p2 = 'timesheets'; HA.render(); }"); pg.wait_for_timeout(200); click('[data-a="pmregadd"][data-k="timesheets"]'); fill({'date': day(0), 'hours': '30'})
    check('more than 24 hours in a day is refused', open_() and 'between 0 and 24' in err(), err())
    fill({'date': day(0), 'hours': '7.5'}); ts = D("HA.db().timesheets.find(t => t.pid === 'p2')")
    check('a time entry is recorded as the person entering it', ts and ts['who'] == 'u1' and ts['hours'] == 7.5, ts)
    as_('u3'); E(f"() => HA.A.pmregedit({{ dataset: {{ k: 'timesheets', id: '{ts['id']}' }} }})"); pg.wait_for_timeout(300)
    check("someone else can't open another person's time entry", not open_())
    as_('u1'); E("() => { HA.ui.reg.p2 = 'moms'; HA.render(); }"); pg.wait_for_timeout(200); click('[data-a="pmregadd"][data-k="moms"]')
    fill({'date': day(0), 'kind': 'Client meeting', 'attendees': 'Client, Vikram', 'points': 'Approve elevation, client, Friday', 'issued': day(0)})
    check('minutes can be added and issued', D("HA.db().moms.some(m => m.points.startsWith('Approve elevation') && m.issued)"))

    # ---- practice manual mode
    E("() => { location.hash = 'settings'; HA.render(); }"); pg.wait_for_timeout(400)
    check('Settings has the practice manual card', 'Practice manual' in E("() => document.getElementById('main').innerText"))
    click('[data-a="pmmode"]')
    check('manual mode: new projects get the 12 stages', D("HA.db().settings.manual") and D("HA.db().settings.defaultStages") == D("HA.MANUAL_STAGES"))
    check('…documents are filed in the numbered folders', D("HA.DOC_CATS.slice(0, 3)") == ['00 Administration', '01 Client inputs', '02 Site information'])
    E("() => HA.F.project(null, {})"); pg.wait_for_timeout(300); fill({'name': 'Manual test house', 'client': D("HA.db().contacts[0].id"), 'stage': 'Appointment', 'fee': '1000000'})
    np = D("HA.db().projects.find(p => p.name === 'Manual test house')")
    check('a new project is created on the manual stages', np and np['stages'][-1] == 'Completed' and 'Drawings and costs' in np['stages'], np and np['stages'])
    E(f"() => HA.A.fsstd({{ dataset: {{ id: '{np['id']}' }} }})"); pg.wait_for_timeout(200)
    fs = D(f"HA.db().feestages.filter(f => f.pid === '{np['id']}').map(f => [f.stage, f.pct, f.trigger])")
    check("…its standard fee schedule is the manual's split (10/15/15/10/25/10/10/5)", [x[1] for x in fs] == [10, 15, 15, 10, 25, 10, 10, 5] and all(x[2] in np['stages'] for x in fs), fs)
    old = D("HA.proj('p5').stage")
    E("() => HA.A.pmstages({ dataset: { id: 'p5' } })"); pg.wait_for_timeout(200)
    p5 = D("[HA.proj('p5').stage, HA.proj('p5').stages.includes('Drawings and costs'), HA.db().feestages.filter(f => f.pid === 'p5').every(f => HA.proj('p5').stages.includes(f.trigger))]")
    check(f'moving an existing project maps its stage ("{old}" → "{p5[0]}") and its fee triggers', p5[1] and p5[2] and p5[0] in D("HA.MANUAL_STAGES"), p5)
    E("() => { location.hash = 'settings'; HA.render(); }"); pg.wait_for_timeout(300); click('[data-a="pmmode"]'); check('manual mode can be switched off again (earlier stages back for new projects)', not D("HA.db().settings.manual") and D("HA.db().settings.defaultStages[0]") == 'New Inquiry')

    # ---- reports, health, morning review
    for rep in ['Monthly performance', 'Practice independence', 'Timesheet hours', 'Hours and cost']:
        r = E(f"() => HA.report('{rep}', '2020-01-01', '2030-12-31', 'all')")
        check(f'report "{rep}" builds ({len(r["rows"])} rows)', isinstance(r['rows'], list) and r['cols'])
    as_('u5'); check('a junior is not offered "Hours and cost"', 'Hours and cost' not in E("() => HA.REPORTS.filter(r => HA.can('finance') || !HA.FIN_R.includes(r))"))
    as_('u1'); E("() => { HA.db().rates.push({ id: 'rate-u1', who: 'u1', perHour: 2000 }); }")
    r = E("() => HA.report('Hours and cost', '2020-01-01', '2030-12-31', 'all')")
    check('"Hours and cost" multiplies hours by the rate (7.5 h × ₹2,000)', any(row[1] == 7.5 and row[2] == 15000 for row in r['rows']), r['rows'])
    E("() => { location.hash = 'overview'; HA.render(); }"); pg.wait_for_timeout(500); ov = E("() => document.getElementById('main').innerText")
    check("health uses the manual's words (no \"At risk\" or \"Delayed\")", 'At risk' not in ov and 'Delayed' not in ov and D("HA.db().projects.map(p => HA.health(p).s).every(s => ['On track','Attention','Critical','Awaiting approval','On hold','Completed'].includes(s))"))
    E("() => { location.hash = 'actions'; HA.render(); }"); pg.wait_for_timeout(500)
    check('the Action Centre opens with the morning review', 'Morning review' in E("() => document.getElementById('main').innerText.slice(0, 600)"))
    click('[data-a="ac_pmgo"][data-id="registers"]') if E("() => !!document.querySelector('[data-a=ac_pmgo][data-id=registers]')") else None
    check('register reminders open the Registers tab', E("() => HA.ui.ws[location.hash.slice(3)] === 'registers'"))
    check('no uncaught page errors, no broken panels', not errs and pg.locator('.failbox').count() == 0, errs)
    b.close()
print(f'{sum(R)} passed, {len(R) - sum(R)} failed'); sys.exit(0 if all(R) else 1)
