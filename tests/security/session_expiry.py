# Session expiry while saving: (a) the token has expired but the refresh works -> the save is repeated silently;
# (b) the refresh also fails -> the change is kept on the device and the user is asked to sign in; nothing is lost.
import asyncio, json, sys
from playwright.async_api import async_playwright
MOCK = open(__import__('os').path.join(__import__('os').path.dirname(__file__), 'mock_supabase.js')).read()
TASK = {'collection':'tasks','id':'t1','data':{'id':'t1','title':'Issue drawings','desc':'','pid':'','mid':'','who':'tm-a','pri':'Medium','due':'2026-12-30','status':'To do','cat':'Drafting','subs':[],'comments':[],'archived':False}}
R = []
def check(n, c, info=''): R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(); await ctx.add_init_script(MOCK); pg = await ctx.new_page()
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        await pg.goto('http://localhost:8766/index.html'); await pg.wait_for_timeout(300)
        st = {'records': [TASK], 'members': [{'email':'a@s.in','team_id':'tm-a','role':'Studio Administrator','name':'A','active':True}], 'import_batches': [], 'session': {'user': {'id':'x','email':'a@s.in'}}}
        await pg.evaluate("s=>{localStorage.clear();localStorage.setItem('ha-install-dismissed',1);localStorage.setItem('__mock',JSON.stringify(s))}", st); await pg.reload(); await pg.wait_for_timeout(2500)

        E = pg.evaluate; srv = lambda: E("__mock.records.find(r=>r.id==='t1').data")
        await E("__mock.expireOnce=1")
        await E("()=>{const t=HA.db().tasks.find(t=>t.id==='t1'); t.desc='saved after a silent refresh'; HA.save();}"); await pg.wait_for_timeout(2500)
        d = await srv(); check('expired token, refresh works: change saved without asking the user', d['desc'] == 'saved after a silent refresh' and await E("HA.live.status") == 'saved' and await E("__mock.refreshed") >= 1, (d['desc'], await E("HA.live.status")))
        check('…no sign-in screen shown', await pg.locator('#gate').count() == 0)
        await E("__mock.expired=true")
        await E("()=>{const t=HA.db().tasks.find(t=>t.id==='t1'); t.desc='typed after the sign-in ran out'; HA.save();}"); await pg.wait_for_timeout(2500)
        check('refresh also fails: status asks to sign in', await E("HA.live.status") == 'signin', await E("HA.live.status"))
        check('…the change is kept on the device', 'typed after the sign-in ran out' in (await E("localStorage.getItem('ha-unsent-a@s.in')||''")))
        check('…and nothing was written with the expired token', (await srv())['desc'] == 'saved after a silent refresh')
        await E("__mock.expired=false")
        await E("()=>{const s=JSON.parse(localStorage.getItem('__mock')); s.session={user:{id:'x',email:'a@s.in'}}; localStorage.setItem('__mock',JSON.stringify(s));}"); await pg.reload(); await pg.wait_for_timeout(3000)
        check('after signing in again the kept change is sent', (await srv())['desc'] == 'typed after the sign-in ran out', (await srv())['desc'])
        await E("__mock.members[0].active=false; __mock.persist()")
        await E("()=>{const t=HA.db().tasks.find(t=>t.id==='t1'); t.desc='after being removed'; HA.save();}"); await pg.wait_for_timeout(500)
        await E("HA.live?.reconcile && HA.live.reconcile()"); await pg.wait_for_timeout(2500)
        check('member removed while signed in: the app notices and reloads to the sign-in', (await E("HA.live?.status")) in ("reload", "signin") or await pg.locator("#gate").count() > 0, await E("HA.live?.status"))
        check('no uncaught page errors', not errs, errs)
        await b.close()
asyncio.run(main()); print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
