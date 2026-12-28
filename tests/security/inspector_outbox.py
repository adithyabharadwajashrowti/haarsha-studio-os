# Inspector evidence: never dropped, never overwritten, never sent by the wrong person; sign-out clears the copy of the
# inspections but keeps waiting recordings for their owner. Needs the live-mode copy on http://localhost:8766.
import asyncio, json, os, sys
from playwright.async_api import async_playwright
MOCK = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mock_supabase.js')).read()
R = []
def check(n, c, info=''): c = bool(c); R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))
MEM = [{'email': 'i@s.in', 'team_id': 'tm-i', 'role': 'Site Inspector', 'name': 'Insp', 'active': True}, {'email': 'j@s.in', 'team_id': 'tm-j', 'role': 'Site Inspector', 'name': 'Other', 'active': True}]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(viewport={'width': 390, 'height': 844}); await ctx.add_init_script(MOCK); pg = await ctx.new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        E = pg.evaluate
        async def boot(email, files=None):
            st = {'records': [], 'members': MEM, 'session': {'user': {'id': 'x', 'email': email}}, 'files': files or {}}
            await E("s=>{const keep=localStorage.getItem('__keep'); localStorage.setItem('__mock',JSON.stringify(s));}", st); await pg.reload(); await pg.wait_for_timeout(2500)
        await pg.goto('http://localhost:8766/inspect.html'); await pg.wait_for_timeout(300)
        await E("()=>{localStorage.clear(); indexedDB.deleteDatabase('ha-site');}"); await boot('i@s.in')
        out = lambda: E("HA.SI.idb.outAll().then(a=>a.map(i=>({path:i.path||i.id,by:i.by,parked:i.parked||''})))")
        # 1. an upload whose reply was lost: the file is already in storage, the retry must count as done (not parked)
        await E("()=>{__mock.files['p1/ev/a.webm']={size:3,type:'video/webm'}; __mock.persist();}")
        await E("HA.SI.idb.outAdd({k:'1-a',type:'file',path:'p1/ev/a.webm',blob:new Blob(['abc'],{type:'video/webm'}),ctype:'video/webm',tries:0,by:'i@s.in'}).then(()=>dispatchEvent(new Event('online')))"); await pg.wait_for_timeout(1500)
        o = await out(); check('upload retried after a lost reply ("already exists") is treated as done, not parked', not [x for x in o if x['path'] == 'p1/ev/a.webm'], o)
        check('…and the stored file was not overwritten', await E("__mock.uploads || 0") == 0)
        # 2. a waiting item whose recording vanished from the phone is kept and marked, not deleted
        await E("HA.SI.idb.outAdd({k:'2-b',type:'file',path:'p1/ev/b.webm',blob:null,ctype:'video/webm',tries:0,by:'i@s.in'}).then(()=>dispatchEvent(new Event('online')))"); await pg.wait_for_timeout(1500)
        o = await out(); x = [i for i in o if i['path'] == 'p1/ev/b.webm']; check('missing recording: kept in the queue and marked, never silently dropped', x and 'missing' in x[0]['parked'], o)
        # 3. refused by storage: kept and parked
        await E("()=>{__mock.failNext=5; __mock.failMsg='mime type video/x not supported'}")
        await E("HA.SI.idb.outAdd({k:'3-c',type:'file',path:'p1/ev/c.webm',blob:new Blob(['x'],{type:'video/webm'}),ctype:'video/webm',tries:0,by:'i@s.in'}).then(()=>dispatchEvent(new Event('online')))"); await pg.wait_for_timeout(1500)
        o = await out(); x = [i for i in o if i['path'] == 'p1/ev/c.webm']; check('refused upload: kept on the phone and marked', x and x[0]['parked'], o)
        await E("()=>{__mock.failNext=0}")
        # 4. an item recorded by someone else on this phone is never sent by this inspector
        await E("HA.SI.idb.outAdd({k:'4-d',type:'file',path:'p2/ev/d.webm',blob:new Blob(['d'],{type:'video/webm'}),ctype:'video/webm',tries:0,by:'j@s.in'}).then(()=>dispatchEvent(new Event('online')))"); await pg.wait_for_timeout(1500)
        check("another inspector's waiting recording is not sent under this account", 'p2/ev/d.webm' not in await E("Object.keys(__mock.files)"))
        # 5. sign out: confirm (accepted), the offline copy goes, waiting recordings stay with their owners
        await E("HA.SI.idb.put('icache:i@s.in', {at: Date.now(), me: {email:'i@s.in'}, rows: []})")
        await pg.locator('#iout').click(); await pg.wait_for_timeout(2500)
        check('sign-out clears the offline copy of the inspections', await E("HA.SI.idb.get('icache:i@s.in').then(x=>!x)"))
        o = await out(); check("sign-out keeps waiting recordings (owner's and others')", len([i for i in o if i['path'] in ('p1/ev/b.webm', 'p1/ev/c.webm', 'p2/ev/d.webm')]) == 3, o)
        check('signed out on this phone', not await E("JSON.parse(localStorage.getItem('__mock')||'{}').session"))
        # 6. the other inspector signs in on the same phone: only their own item is sent
        await boot('j@s.in', await E("JSON.parse(localStorage.getItem('__mock')).files")); await E("dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(2000)
        files = await E("Object.keys(__mock.files)")
        check("the other inspector's recording uploads when they sign in", 'p2/ev/d.webm' in files, files)
        check("…and the first inspector's waiting recordings are not sent under their account", 'p1/ev/c.webm' not in files, files)
        check('no uncaught page errors', not errs, errs)
        await b.close()
asyncio.run(main()); print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
