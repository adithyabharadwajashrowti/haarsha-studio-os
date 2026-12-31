# The studio's consultant deliverables in Studio OS (files from Harsha's team, 30 Dec 2026): the Consultants tab,
# the release warning (lead can release with a note), and both files exported in the studio's own format.
# Demo copy on :8765 (database rules: db_ctrack.sh).
import asyncio, csv, io, os, sys
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
R = []
def check(n, c, info=''): c = bool(c); R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))
TRACKER = list(csv.DictReader(open(os.path.join(ROOT, 'templates/consultants/Harsha_Consultant_Tracker.csv'), encoding='utf-8-sig')))
CROSS = list(csv.DictReader(open(os.path.join(ROOT, 'templates/consultants/Harsha_Architectural_Crosswalk.csv'), encoding='utf-8-sig')))
STAGE = {r['ID']: r['Stage'] for r in TRACKER}
ORDER = ['Feasibility', 'Design', 'Tender', 'Issue', 'Site', 'Handover']

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(accept_downloads=True); pg = await ctx.new_page(); E = pg.evaluate
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(300)
        await E("()=>{localStorage.clear();localStorage.setItem('ha-install-dismissed',1)}"); await pg.reload(); await pg.wait_for_timeout(1500)
        check('the studio’s list is in the app: 26 packages, 230 deliverables, 100 views', await E("[HA.CONS_DISC.length, HA.CONS_DEL.length, HA.ARCH_VIEWS.length]") == [26, 230, 100])
        pid = await E("""() => { const D = HA.db(), p = D.projects.find(x => x.stage !== 'Archived'); p.projLead = D.me; p.team = Array.from(new Set([...(p.team || []), D.me]));
          const O = D.team.filter(m => m.id !== D.me), mk = (no, title, st) => ({ id: HA.nid('dw'), pid: p.id, no, title, disc: 'Architectural', rev: 'R01', status: st, author: O[0].id, checker: O[1].id, checkedBy: O[1].id, released: '', executed: '', recipients: [] });
          D.drawings.push(mk('A-005', 'Basement plan', 'Approved'), mk('A-012.02', 'Lift vertical section', 'Approved'), mk('A-021', 'Railing details', 'In progress'));
          HA.save(); HA.ui.ws = HA.ui.ws || {}; HA.ui.ws[p.id] = 'cons'; location.hash = 'p-' + p.id; HA.render(); return p.id; }""")
        await pg.wait_for_timeout(500)
        await pg.click('[data-a="conson"]'); await pg.wait_for_timeout(300)
        ticked = await E("[...document.querySelectorAll('#f_disc input:checked')].map(x => x.value)")
        check('starting the tracker suggests a draft set of packages', ticked == ['SUR', 'GEO', 'LIA', 'STR', 'PHE', 'ELE', 'QST'], ticked)
        await pg.click('#f_disc input[value="LFT"]'); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(400)
        check('…the lead adds the lift package; the project records the packages used', await E(f"HA.proj('{pid}').cons.disc") == ['SUR', 'GEO', 'LIA', 'STR', 'PHE', 'ELE', 'LFT', 'QST'])
        t = await pg.inner_text('body')
        check('the tab shows each package, the drawings still to go out and the deliverables not accepted yet', 'Structural engineering' in t and 'Drawings still to go out' in t and 'A-005' in t and 'Deliverables' in t, t[-1500:])
        # what each drawing needs, from the crosswalk
        views = await E(f"HA.dwViews(HA.db().drawings.find(d => d.no === 'A-005'))")
        check('a drawing numbered A-005 covers the five basement views of the crosswalk', views == ['A-005.01', 'A-005.02', 'A-005.03', 'A-005.04', 'A-005.05'], views)
        on = {'SUR', 'GEO', 'LIA', 'STR', 'PHE', 'ELE', 'LFT', 'QST'}
        want = sorted({d.strip() for r in CROSS if r['View ID'].startswith('A-005.') for d in r['Consultant deliverable IDs'].split(',') if d.strip() and d.strip()[:3] in on})
        app = await E(f"HA.consApplicable(HA.proj('{pid}'), HA.db().drawings.find(d => d.no === 'A-005'))")
        check('its applicable inputs are exactly the crosswalk’s, for the packages this project uses', app == want, [app, want])
        gfc = await E(f"HA.consPending(HA.proj('{pid}'), HA.db().drawings.find(d => d.no === 'A-005'), 'GFC').map(x => x.id)")
        appr = await E(f"HA.consPending(HA.proj('{pid}'), HA.db().drawings.find(d => d.no === 'A-005'), 'APP').map(x => x.id)")
        check('for construction, inputs up to the Issue stage must be accepted (Site and Handover come later)', gfc == [x for x in want if ORDER.index(STAGE[x]) <= 3], gfc)
        check('…for approval, only up to the Design stage', appr == [x for x in want if ORDER.index(STAGE[x]) <= 1] and len(appr) < len(gfc), appr)
        # updating a deliverable
        async def upd(did, **f):
            await E(f"() => {{ const b = document.createElement('button'); b.dataset.id = '{pid}'; b.dataset.del = '{did}'; HA.A.consedit(b); }}"); await pg.wait_for_timeout(200)
            for k, v in f.items():
                if k == 'status': await pg.select_option('#f_status', v)
                else: await pg.fill('#f_' + k, v)
            await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(250)
            return await pg.inner_text('#ferr') if await pg.locator('#mf').count() else ''
        e = await upd('STR-04', status='N/A')
        check('“not needed” needs a reason', 'why' in e, e); await E("HA.close(true)")
        e = await upd('STR-04', status='Revise', recv='2026-12-20')
        check('“revise” needs the resubmission date', 'corrected submission' in e, e); await E("HA.close(true)")
        e = await upd('STR-04', status='Accepted')
        check('“accepted” needs the date it was received', 'received' in e, e); await E("HA.close(true)")
        await upd('STR-04', status='Accepted', recv='2026-12-22', rev='R02', transmittal='TR-014')
        r = await E(f"HA.consRow('{pid}', 'STR-04')")
        check('the lead accepts it: who and when are recorded, with the revision and transmittal', r['status'] == 'Accepted' and r['accBy'] == await E("HA.db().me") and r['rev'] == 'R02' and r['transmittal'] == 'TR-014' and r['hist'][-1]['to'] == 'Accepted', r)
        await upd('ELE-08', status='N/A', comments='No EV chargers in this house')
        check('a deliverable marked “not needed” drops out of the drawing’s inputs', 'ELE-08' not in await E(f"HA.consApplicable(HA.proj('{pid}'), HA.db().drawings.find(d => d.no === 'A-005'))"))
        await upd('SUR-01', due='2026-12-01')
        check('a late submission reaches the project lead in the Action Centre', any(i.startswith('conslate:') for i in await E("HA.actionItems().map(i => i.key)")))
        # release with inputs still open: warned, the lead can go ahead with a note
        await E("() => { HA.ui.ws[HA.db().drawings.find(d => d.no === 'A-005').pid] = 'drawreg'; HA.render(); }"); await pg.wait_for_timeout(300)
        dw = await E("HA.db().drawings.find(d => d.no === 'A-005').id")
        await E(f"() => {{ const b = document.createElement('button'); b.dataset.id = '{dw}'; HA.A.dwissue(b); }}"); await pg.wait_for_timeout(300)
        t = await pg.inner_text('#layer')
        check('issuing A-005: the form lists the consultant inputs not accepted yet', 'consultant inputs not accepted yet' in t and 'PHE-01' in t, t[:600])
        await pg.fill('#f_recipients', 'Ravi Interiors, client'); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(300)
        e = await pg.inner_text('#ferr') if await pg.locator('#mf').count() else ''
        fe = await E("document.querySelector('#mf .fieldmsg, #mf [role=alert], #mf .err')?.textContent || document.getElementById('f_consnote')?.getAttribute('aria-invalid') || ''")
        check('…releasing without saying why is refused', await pg.locator('#mf').count() == 1 and await E(f"HA.dwState(HA.db().drawings.find(d => d.id === '{dw}'))") == 'Approved', [e, fe])
        await pg.fill('#f_consnote', 'Client needs the set for the bank; services inputs follow in R02'); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(400)
        d = await E(f"HA.db().drawings.find(d => d.id === '{dw}')")
        check('…with a note it is issued, and the open inputs and the reason are kept with the issue', d['status'] == 'Issued' and d['consCheck']['note'].startswith('Client needs') and set(d['consCheck']['open']) == set(gfc) - {'STR-04', 'ELE-08'} and d['cleared'] is False, d.get('consCheck'))
        # a drawing whose inputs are all done goes out with no note
        lift = await E("HA.db().drawings.find(d => d.no === 'A-012.02').id")
        need = await E(f"HA.consPending(HA.proj('{pid}'), HA.db().drawings.find(d => d.id === '{lift}'), 'GFC').map(x => x.id)")
        for x in need: await upd(x, status='Accepted', recv='2026-12-28')
        await E(f"() => {{ const b = document.createElement('button'); b.dataset.id = '{lift}'; HA.A.dwissue(b); }}"); await pg.wait_for_timeout(300)
        check('a drawing with every input accepted says so at release', 'Every consultant input for this drawing is accepted' in await pg.inner_text('#layer'))
        await pg.fill('#f_recipients', 'Lift vendor'); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(400)
        d = await E(f"HA.db().drawings.find(d => d.id === '{lift}')")
        check('…and is issued with no note needed, marked cleared', d['status'] == 'Issued' and d['cleared'] is True and d['consCheck']['open'] == [], d.get('consCheck'))
        # views typed on a drawing are checked against the crosswalk
        rail = await E("HA.db().drawings.find(d => d.no === 'A-021').id")
        await E(f"() => {{ const b = document.createElement('button'); b.dataset.id = '{rail}'; HA.A.dwedit(b); }}"); await pg.wait_for_timeout(300)
        await pg.fill('#f_views', 'A-021.02, A-999.01'); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(250)
        check('a view not in the crosswalk is refused on the drawing', await pg.locator('#mf').count() == 1 and 'A-999.01' in (await E("document.getElementById('f_views').closest('.full, div')?.textContent || ''") + await pg.inner_text('#mf')))
        await pg.fill('#f_views', 'a-021.02 A-021.03'); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(300)
        check('…valid ones are kept (any case, any separator)', await E(f"HA.db().drawings.find(d => d.id === '{rail}').views") == ['A-021.02', 'A-021.03'])
        # the files come back in the studio's format
        tr = list(csv.reader(io.StringIO((await E(f"HA.consTrackerCsv(HA.proj('{pid}'))")))))
        check('tracker download: the same 25 columns and 230 rows as the studio’s file', tr[0] == list(TRACKER[0].keys()) and len(tr) == 231, tr[0])
        row = {x[0]: dict(zip(tr[0], x)) for x in tr[1:]}
        check('…with this project’s entries filled in', row['STR-04']['Status'] == 'Accepted' and row['STR-04']['Transmittal'] == 'TR-014' and row['STR-04']['Accepted by'] and row['ELE-08']['Status'] == 'N/A' and row['ELE-08']['Comments or exclusion reason'].startswith('No EV'), row['STR-04'])
        check('…and packages not used marked out of scope', row['FAC-01']['In scope'] == 'No' and row['FAC-01']['Status'] == 'N/A' and row['STR-01']['In scope'] == 'Yes', row['FAC-01'])
        cw = list(csv.reader(io.StringIO(await E(f"HA.consCrosswalkCsv(HA.proj('{pid}'))"))))
        check('crosswalk download: the studio’s 9 columns, 100 views', cw[0] == list(CROSS[0].keys()) and len(cw) == 101, cw[0])
        cr = {x[0]: dict(zip(cw[0], x)) for x in cw[1:]}
        check('…Applicable and Pending filled per view; Release reviewer and Evidence from the issue', cr['A-005.02']['Applicable IDs'] and 'ELE-08' not in cr['A-005.02']['Applicable IDs'] and cr['A-005.02']['Release reviewer'] and 'released with' in cr['A-005.02']['Evidence'] and 'Client needs' in cr['A-005.02']['Evidence'], cr['A-005.02'])
        check('…a view whose inputs were all accepted shows that in its evidence', 'consultant inputs accepted' in cr['A-012.02']['Evidence'] and cr['A-012.02']['Pending IDs'] == '', cr['A-012.02'])
        await upd('GEO-02', comments='=HYPERLINK("http://x.example","open")')
        tr2 = list(csv.reader(io.StringIO(await E(f"HA.consTrackerCsv(HA.proj('{pid}'))"))))
        cell = {x[0]: dict(zip(tr2[0], x)) for x in tr2[1:]}['GEO-02']['Comments or exclusion reason']
        check('…a comment typed as a formula is exported as plain text', cell.startswith("'="), cell)
        bad = [c for r in tr2[1:] + cw[1:] for c in r if c and c[0] in '=+@']
        check('…cells that start like a formula cannot run in Excel', not bad, bad[:3])
        # a project not using the tracker keeps the earlier tick box
        other = await E(f"(() => {{ const D = HA.db(), p = D.projects.find(x => x.id !== '{pid}' && !x.cons); return p && p.id; }})()")
        if other:
            await E(f"""() => {{ const D = HA.db(); D.drawings.push({{ id: 'dwx', pid: '{other}', no: 'A-001', title: 'Site', disc: 'Architectural', rev: 'R00', status: 'Approved', author: 'x', checker: D.team.filter(m => m.id !== D.me)[1].id, checkedBy: D.team.filter(m => m.id !== D.me)[1].id, recipients: [] }}); const p = HA.proj('{other}'); p.projLead = D.me; HA.save(); const b = document.createElement('button'); b.dataset.id = 'dwx'; HA.A.dwissue(b); }}"""); await pg.wait_for_timeout(300)
            check('a project without the tracker keeps the manual “consultant inputs cleared” tick', await pg.locator('#f_cleared').count() == 1 and await pg.locator('#f_consnote').count() == 0)
            await E("HA.close(true)")
        check('no uncaught page errors', not errs, errs)
        await b.close()
if __name__ == '__main__':
    asyncio.run(main()); print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
