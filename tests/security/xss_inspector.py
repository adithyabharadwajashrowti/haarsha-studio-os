import asyncio, json, sys
from playwright.async_api import async_playwright
MOCK=open('/tmp/mocksb.js').read()
P=lambda k: f"\"'><img src=x onerror=__x('{k}')>"
def recs(today):
    pid='p1'
    R=[{'collection':'team','id':'tm-i','data':{'id':'tm-i','name':'Ravi'+P('team.name'),'role':'Site Inspector','email':'i@s.in','color':'#6b7a3d'+P('team.color')}},
       {'collection':'sirooms','id':'r1','data':{'id':'r1','pid':pid,'name':'Kitchen'+P('sirooms.name'),'floor':'Ground'+P('sirooms.floor'),'type':'Kitchen'+P('sirooms.type'),'items':[{'label':'Sink'+P('items.label'),'type':'Plumbing'+P('items.type'),'count':P('items.count')}]}},
       {'collection':'sitasks','id':'st1','data':{'id':'st1','pid':pid,'room':'r1','name':'Tiling'+P('sitasks.name'),'trade':'Tiles'+P('sitasks.trade'),'k':1,'deps':[],'contractor':'ABC'+P('sitasks.contractor')}},
       {'collection':'siinsp','id':'i1','data':{'id':'i1','pid':pid,'inspector':'tm-i','date':today,'status':'Scheduled','rooms':['r1'],'notes':'Check'+P('siinsp.notes'),
          'checkpoints':[{'id':'c1','room':'r1','title':'Wall tiles'+P('cp.title'),'kind':'photo','photos':P('cp.photos'),'hint':'Stand back'+P('cp.hint'),'minS':P('cp.minS'),'maxS':P('cp.maxS')},
                         {'id':'c2','room':'r1','title':'Walkthrough'+P('cp.title2'),'kind':'video','minS':P('cp.minS2'),'maxS':P('cp.maxS2'),'hint':P('cp.hint2')}]}},
       {'collection':'sidraw','id':'d1','data':{'id':'d1','pid':pid,'name':'Plan'+P('sidraw.name'),'disc':'Arch'+P('sidraw.disc'),'rooms':['r1']}},
       {'collection':'sifind','id':'f1','data':{'id':'f1','pid':pid,'insp':'i1','room':'r1','task':'st1','status':'Potential defect','obs':'Crack'+P('sifind.obs'),'action':'Fix'+P('sifind.action')}}]
    return R
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); csp = len(sys.argv)>1 and sys.argv[1]=='csp'
    ctx=await b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,bypass_csp=not csp); await ctx.add_init_script(MOCK)
    await ctx.add_init_script("window.__hits={}; window.__x=k=>{window.__hits[k]=(window.__hits[k]||0)+1}")
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)[:150])); pg.on('dialog', lambda d: asyncio.ensure_future(d.dismiss()))
    await pg.goto('http://localhost:8766/inspect.html'); await pg.wait_for_timeout(200)
    today=await pg.evaluate("new Date(Date.now()+19800000).toISOString().slice(0,10)")
    R=recs(today)+[{'collection':'projects','id':'p1','data':{'id':'p1','name':'Villa'+P('projects.name'),'site':'JP Nagar'+P('projects.site'),'team':['tm-i'],'client':''}}]
    st={'records':R,'members':[{'email':'i@s.in','team_id':'tm-i','role':'Site Inspector','name':'Ravi','active':True}],'import_batches':[],'session':{'user':{'id':'x','email':'i@s.in'}}}
    await pg.evaluate("s=>{localStorage.clear();localStorage.setItem('__mock',JSON.stringify(s))}", st); await pg.reload(); await pg.wait_for_timeout(3000)
    clicked=0; seen=set()
    for depth in range(6):
      btns=await pg.evaluate("[...document.querySelectorAll('#app button, #app a, #app [data-a], #app [data-act]')].filter(e=>e.offsetParent).map((e,i)=>i)")
      for i in btns[:25]:
        try:
          lab=await pg.evaluate("i=>{const L=[...document.querySelectorAll('#app button, #app a, #app [data-a], #app [data-act]')].filter(e=>e.offsetParent); const e=L[i]; if(!e) return null; const t=(e.textContent||'').trim().slice(0,30); if(/sign out|delete|submit/i.test(t)) return null; e.click(); return t}", i)
          if lab and lab not in seen: seen.add(lab); clicked+=1
          await pg.wait_for_timeout(250)
        except Exception as ex: pass
    h=await pg.evaluate("window.__hits")
    print('inspector app, policy', 'ON' if csp else 'bypassed', '| buttons tapped', clicked, '| fields that EXECUTED:', sorted(h.keys()), '| page errors', errs[:3])
    print('screen text sample:', (await pg.inner_text('#app'))[:160].replace('\n',' | '))
    await b.close()
asyncio.run(main())
