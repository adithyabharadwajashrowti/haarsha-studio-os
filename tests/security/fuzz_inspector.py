import asyncio, json, random
from playwright.async_api import async_playwright
MOCK=open('/tmp/mocksb.js').read()
JUNK=[None, 0, '', 'x', [], {}, [None], {'a':1}, True, 'a'*20000, [1,'2',None]]
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); total_err=0; blanks=0
    for seed in range(1,6):
      rnd=random.Random(seed)
      ctx=await b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True); await ctx.add_init_script(MOCK); pg=await ctx.new_page(); errs=[]
      pg.on('pageerror',lambda e:errs.append(str(e)[:140])); pg.on('dialog', lambda d: asyncio.ensure_future(d.dismiss()))
      await pg.goto('http://localhost:8766/inspect.html'); await pg.wait_for_timeout(200)
      today=await pg.evaluate("new Date(Date.now()+19800000).toISOString().slice(0,10)")
      R=[{'collection':'team','id':'tm-i','data':{'id':'tm-i','name':'Ravi','role':'Site Inspector','email':'i@s.in','color':'#6b7a3d'}},
         {'collection':'projects','id':'p1','data':{'id':'p1','name':'Villa','site':'JP Nagar','team':['tm-i'],'client':''}},
         {'collection':'sirooms','id':'r1','data':{'id':'r1','pid':'p1','name':'Kitchen','floor':'Ground','type':'Kitchen','items':[{'label':'Sink','type':'Plumbing','count':1}]}},
         {'collection':'siinsp','id':'i1','data':{'id':'i1','pid':'p1','inspector':'tm-i','date':today,'status':'Scheduled','rooms':['r1'],'notes':'',
            'checkpoints':[{'id':'c1','room':'r1','title':'Wall tiles','kind':'photo','photos':2,'hint':'Stand back'},{'id':'c2','room':'r1','title':'Walk','kind':'video','minS':10,'maxS':40}]}}]
      for r in R[1:]:
        d=r['data']
        for k in rnd.sample([k for k in d if k!='id'], min(3, len(d)-1)): d[k]=rnd.choice(JUNK)
        if isinstance(d.get('checkpoints'), list):
          for c in d['checkpoints']:
            for k in rnd.sample(list(c.keys()), 2): c[k]=rnd.choice(JUNK)
      R.append({'collection':'siinsp','id':'i2','data':rnd.choice([None,'x',[],42])})
      st={'records':R,'members':[{'email':'i@s.in','team_id':'tm-i','role':'Site Inspector','name':'Ravi','active':True}],'import_batches':[],'session':{'user':{'id':'x','email':'i@s.in'}}}
      await pg.evaluate("s=>{localStorage.clear();localStorage.setItem('__mock',JSON.stringify(s))}", st); await pg.reload(); await pg.wait_for_timeout(3000)
      for depth in range(5):
        n=await pg.evaluate("[...document.querySelectorAll('#app button, #app a')].filter(e=>e.offsetParent).length")
        for i in range(min(n,10)):
          await pg.evaluate("i=>{const L=[...document.querySelectorAll('#app button, #app a')].filter(e=>e.offsetParent); const e=L[i]; if(e && !/sign out|submit/i.test(e.textContent)) e.click()}", i); await pg.wait_for_timeout(200)
      txt=(await pg.inner_text('#app')).strip(); blank = len(txt) < 10
      total_err+=len(errs); blanks+=blank
      print(f'inspector seed {seed}: uncaught errors {len(errs)} | blank screen {blank} | shows: {txt[:70]!r}', errs[:2])
      await ctx.close()
    print('INSPECTOR FUZZ total uncaught', total_err, 'blank', blanks)
    await b.close()
asyncio.run(main())
