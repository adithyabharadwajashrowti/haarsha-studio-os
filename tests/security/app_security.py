# Browser-side security checks against the local stand-in database (no live data).
import asyncio, json
from playwright.async_api import async_playwright
MOCK=open('/tmp/mocksb.js').read()
def team(i,n,r,e): return {'collection':'team','id':i,'data':{'id':i,'name':n,'role':r,'email':e,'color':'#9a5b3d'}}
BASE=[{'collection':'contacts','id':'c1','data':{'id':'c1','name':'Client One','cat':'Existing Client','email':'','phone':'','addr':'','owner':'tm-b','req':'','style':'','loc':'','budget':0,'ptype':'','source':'','notes':'','follow':'','history':[],'created':'2026-12-01'}}, team('tm-b','Boss','Principal Architect','b@s.in'), team('tm-j','Junior','Junior Architect','j@s.in'),
      {'collection':'projects','id':'p1','data':{'id':'p1','name':'Mine','code':'HA-26-001','cat':'Residential','client':'c1','stage':'Concept Design','stages':['Concept Design','Design Development'],'site':'','priority':'Medium','start':'2026-12-01','end':'','team':['tm-j'],'consultants':[],'desc':'','status':'Active','principal':'tm-b','hue':10}},
      {'collection':'projects','id':'p2','data':{'id':'p2','name':'Not mine','code':'HA-26-002','cat':'Residential','client':'c1','stage':'Concept Design','stages':['Concept Design','Design Development'],'site':'','priority':'Medium','start':'2026-12-01','end':'','team':['tm-b'],'consultants':[],'desc':'','status':'Active','principal':'tm-b','hue':20}}]
BAD=[{'collection':'__proto__','id':'x','data':{'id':'x','push':1}}, {'collection':'me','id':'y','data':{'id':'y'}},
     {'collection':'meta','id':'projects','data':{'oops':1}}, {'collection':'meta','id':'me','data':'tm-x'},
     {'collection':'tasks','id':'t"><img src=x onerror=window.__pwn=1>','data':{'id':'t"><img src=x onerror=window.__pwn=1>','title':'Bad id','pid':'p1','status':'To do','due':'2026-12-30','who':'tm-j','comments':[],'subs':[]}},
     {'collection':'futurecol','id':'f1','data':{'id':'f1','note':'a collection a newer app version uses'}}]
async def boot(b, email, role, tid, extra=[]):
    ctx=await b.new_context(viewport={'width':1280,'height':900}); await ctx.add_init_script(MOCK); pg=await ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)[:160])); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto('http://localhost:8766/index.html'); await pg.wait_for_timeout(200)
    st={'records':BASE+extra,'members':[{'email':email,'team_id':tid,'role':role,'name':role,'active':True}],'import_batches':[],'session':{'user':{'id':'x','email':email}}}
    await pg.evaluate("s=>{localStorage.clear();localStorage.setItem('ha-install-dismissed',1);localStorage.setItem('__mock',JSON.stringify(s))}", st); await pg.reload(); await pg.wait_for_timeout(2500)
    return ctx, pg, errs
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); res=[]
    def ok(name, cond, extra=''): res.append(('PASS' if cond else 'FAIL', name, extra))
    # 1. bad records do not crash the app and are not deleted
    ctx,pg,errs=await boot(b,'b@s.in','Principal Architect','tm-b',BAD)
    txt=await pg.inner_text('#main'); 
    ok('app opens with junk records present (no crash)', not errs and 'Mine' in (await pg.evaluate("JSON.stringify(HA.db().projects.map(p=>p.name))")), str(errs[:2]))
    ok('projects list not overwritten by a meta record named projects', await pg.evaluate("Array.isArray(HA.db().projects) && HA.db().me === 'tm-b'"))
    ok('Object prototype untouched', await pg.evaluate("({}).push === undefined && ({}).id === undefined"))
    for h in ['tasks','overview','projects']:
        await pg.evaluate(f"location.hash='{h}'"); await pg.wait_for_timeout(500)
    ok('task with an HTML id: nothing executes, task ignored', not await pg.evaluate("!!window.__pwn") and await pg.evaluate("!HA.db().tasks.some(t=>t.title==='Bad id')"))
    await pg.evaluate("HA.F.task(); "); await pg.wait_for_timeout(200); await pg.fill('#f_title','A normal task'); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(2500)
    left=await pg.evaluate("__mock.records.filter(r=>['__proto__','me','futurecol'].includes(r.collection) || (r.collection==='meta' && ['projects','me'].includes(r.id)) || r.id.includes('onerror')).length")
    ok('after a save, the ignored records are still in the database (no silent delete)', left==len(BAD), f'{left} of {len(BAD)}')
    ok('the normal save still works', await pg.evaluate("__mock.records.some(r=>r.collection==='tasks' && r.data.title==='A normal task')"))
    # 2. principal sees Delete on project, client and lead forms
    await pg.evaluate("HA.F.project(HA.db().projects.find(p=>p.id==='p2'))"); await pg.wait_for_timeout(200)
    ok('principal: project form has Delete', await pg.locator('#mf [data-a=del], #mf .del, #mf button:has-text("Delete")').count() > 0)
    await pg.evaluate("HA.close(true)")
    # 3. html upload is stored as a download
    await pg.evaluate("HA.F.doc({pid:'p1'})"); await pg.wait_for_timeout(250)
    await pg.set_input_files('#mf input[type=file]', files=[{'name':'phish.html','mimeType':'text/html','buffer':b'<script>alert(1)</script>'}])
    await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(2500)
    await pg.evaluate("HA.close(true)"); await pg.wait_for_timeout(400); await pg.evaluate("HA.F.doc({pid:'p1'})"); await pg.wait_for_timeout(300)
    await pg.set_input_files('#mf input[type=file]', files=[{'name':'plan.pdf','mimeType':'application/pdf','buffer':b'%PDF-1.4'}])
    await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(2500)
    await pg.evaluate("HA.close(true)"); await pg.wait_for_timeout(400); await pg.evaluate("HA.F.doc({pid:'p1'})"); await pg.wait_for_timeout(300)
    await pg.set_input_files('#mf input[type=file]', files=[{'name':'logo.svg','mimeType':'image/svg+xml','buffer':b'<svg onload="alert(1)"/>'}])
    await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(2500)
    await pg.evaluate("HA.close(true)"); await pg.wait_for_timeout(400); await pg.evaluate("HA.F.doc({pid:'p1'})"); await pg.wait_for_timeout(300)
    await pg.set_input_files('#mf input[type=file]', files=[{'name':'weird.bin','mimeType':'text/html; charset=utf-8','buffer':b'<script>x</script>'}])
    await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(2500)
    types=await pg.evaluate("Object.entries(__mock.files).map(([k,v])=>[k.split('/').pop(), v.type])")
    ok('HTML document stored as a plain download under a .txt name, PDF unchanged', any(t[1]=='application/octet-stream' and t[0].endswith('.html.txt') for t in types) and any(t[1]=='application/pdf' for t in types), str(types))
    ok('SVG document stored as a plain download under a .txt name', any(t[1]=='application/octet-stream' and t[0].endswith('.svg.txt') for t in types), str(types))
    ok('a file claiming an HTML type is stored as a plain download', any(t[1]=='application/octet-stream' and t[0].endswith('weird.bin') for t in types), str(types))
    await pg.evaluate("HA.close(true)"); await pg.wait_for_timeout(400); await pg.evaluate("HA.F.doc({pid:'p1'})"); await pg.wait_for_timeout(300)
    n_before=await pg.evaluate("Object.keys(__mock.files).length")
    await pg.set_input_files('#mf input[type=file]', files='/tmp/huge.pdf')
    await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(1500)
    msg=await pg.evaluate("document.getElementById('ferr')?.textContent||''")
    ok('a file over 50 MB is refused with a message, nothing uploaded', await pg.evaluate("Object.keys(__mock.files).length")==n_before and '50' in msg, msg)
    await ctx.close()
    # 4. junior: no Delete on projects; team field only on own project
    ctx,pg,errs=await boot(b,'j@s.in','Junior Architect','tm-j')
    await pg.evaluate("HA.F.project(HA.db().projects.find(p=>p.id==='p2'))"); await pg.wait_for_timeout(200)
    ok('junior: project form has no Delete', await pg.locator('#mf button:has-text("Delete")').count() == 0)
    ok('junior: no team field on a project they are not on', await pg.locator('#mf [name=team], #mf [data-k=team], #mf #f_team').count() == 0 and 'Design team' not in await pg.inner_text('#mf'))
    await pg.evaluate("HA.close(true)"); await pg.wait_for_timeout(400); await pg.evaluate("HA.F.project(HA.db().projects.find(p=>p.id==='p1'))"); await pg.wait_for_timeout(300)
    ok('junior: team field shown on their own project', 'Design team' in await pg.inner_text('#mf'))
    await pg.fill('#f_name','Mine renamed'); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(2500)
    0 and print('DEBUG junior p1:', await pg.evaluate("JSON.stringify(__mock.records.find(r=>r.collection==='projects'&&r.id==='p1').data).slice(0,300)"), '| form open:', await pg.locator('#mf').count(), '| err:', await pg.evaluate("document.getElementById('ferr')?.textContent||''"), '| sync:', await pg.evaluate('HA.live&&HA.live.status'))
    ok('junior: editing their project still saves, team unchanged', await pg.evaluate("(()=>{const r=__mock.records.find(r=>r.collection==='projects'&&r.id==='p1'); return r.data.name==='Mine renamed' && JSON.stringify(r.data.team)==='[\"tm-j\"]'})()"))
    ok('junior: no page errors', not errs, str(errs[:2]))
    await ctx.close()
    # 5. the page refuses to run inside another site's frame
    ctx=await b.new_context(); pg=await ctx.new_page()

    await pg.goto('http://127.0.0.1:8899/frame.html'); await pg.wait_for_timeout(2500)
    fr=pg.frames[1] if len(pg.frames)>1 else None
    hidden = (await fr.evaluate("getComputedStyle(document.documentElement).display")) if fr else 'gone'
    ok('framed by another site: the app hides itself', hidden in ('none','gone'), hidden)
    await ctx.close()
    for r in res: print(*r)
    print(sum(1 for r in res if r[0]=='PASS'),'passed,',sum(1 for r in res if r[0]=='FAIL'),'failed')
    await b.close()
asyncio.run(main())
