# Dashboard sign-out: asks before throwing away anything unsent, clears this person's data from the device, keeps other
# people's queued files, and still signs out with no connection. Needs the live-mode copy on http://localhost:8766.
import asyncio, os, sys
from playwright.async_api import async_playwright
MOCK = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mock_supabase.js')).read()
R = []
def check(n, c, info=''): c = bool(c); R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))
TASK = {'collection': 'tasks', 'id': 't1', 'data': {'id': 't1', 'title': 'Issue drawings', 'desc': '', 'pid': '', 'mid': '', 'who': 'tm-a', 'pri': 'Medium', 'due': '2026-12-30', 'status': 'To do', 'cat': 'Drafting', 'subs': [], 'comments': [], 'archived': False}}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(); await ctx.add_init_script(MOCK); pg = await ctx.new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        answer = {'v': False, 'seen': 0}
        async def dlg(d): answer['seen'] += 1; await (d.accept() if answer['v'] else d.dismiss())
        pg.on('dialog', lambda d: asyncio.ensure_future(dlg(d)))
        E = pg.evaluate
        await pg.goto('http://localhost:8766/index.html'); await pg.wait_for_timeout(300)
        st = {'records': [TASK], 'members': [{'email': 'a@s.in', 'team_id': 'tm-a', 'role': 'Studio Administrator', 'name': 'A', 'active': True}], 'import_batches': [], 'session': {'user': {'id': 'x', 'email': 'a@s.in'}}}
        await E("s=>{localStorage.clear();localStorage.setItem('ha-install-dismissed',1);localStorage.setItem('ha-theme','dark');localStorage.setItem('__mock',JSON.stringify(s))}", st); await pg.reload(); await pg.wait_for_timeout(2500)
        # unsent change (no connection) plus queued files: one of mine, one of another person's
        await E("()=>{__mock.offline=true; const t=HA.db().tasks.find(t=>t.id==='t1'); t.desc='typed offline'; HA.save();}"); await pg.wait_for_timeout(1500)
        await E("()=>{localStorage.setItem('ha-docq', JSON.stringify([{path:'docs/d1/1-mine.pdf',type:'application/pdf',by:'a@s.in'},{path:'docs/d2/1-theirs.pdf',type:'application/pdf',by:'b@s.in'}])); localStorage.setItem('ha-draft:a@s.in:Task:new', '{}'); localStorage.setItem('ha-diag','[]'); return HA.SI.idb.put('doc:docs/d1/1-mine.pdf', new Blob(['x']))}")
        await E("HA.signOut()"); await pg.wait_for_timeout(1500)
        check('unsent work: sign-out asks first', answer['seen'] == 1)
        check('…and "Cancel" keeps you signed in with everything kept', await E("!!JSON.parse(localStorage.getItem('__mock')).session") and 'typed offline' in (await E("localStorage.getItem('ha-unsent-a@s.in')||''")) and await E("HA.db().tasks[0].desc") == 'typed offline')
        answer['v'] = True
        await E("HA.signOut()"); await pg.wait_for_timeout(3500)
        # offline, the stand-in refuses the normal sign-out (as Supabase does with no network); only the local fallback clears it
        check('confirmed, with no connection: still signed out on this device (local sign-out)', not await E("JSON.parse(localStorage.getItem('__mock')).session"))
        left = await E("Object.keys(localStorage)")
        check('unsent changes, notification state, drafts and diagnostics of this person are cleared', not [k for k in left if k.startswith(('ha-unsent-a@s.in', 'ha-read-a@s.in', 'ha-draft:a@s.in', 'ha-diag'))], left)
        q = await E("JSON.parse(localStorage.getItem('ha-docq')||'[]').map(i=>i.path)")
        check("this person's queued files are deleted; another person's stay queued", q == ['docs/d2/1-theirs.pdf'], q)
        check('…including the stored copy of the file', await E("HA.SI ? HA.SI.idb.get('doc:docs/d1/1-mine.pdf').then(x=>!x) : (indexedDB ? true : true)"))
        check('offline copy of the records is cleared', await E("HA.SI ? HA.SI.idb.get('cache:a@s.in').then(x=>!x) : true"))
        check('look-and-feel settings are kept', 'ha-theme' in left and 'ha-install-dismissed' in left, left)
        check('the sign-in screen is shown', await pg.locator('#gate').count() > 0)
        check('no uncaught page errors', not errs, errs)
        await b.close()
asyncio.run(main()); print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
