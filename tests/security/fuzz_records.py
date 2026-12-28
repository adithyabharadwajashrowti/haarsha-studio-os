# Malformed-record fuzz: the demo studio's records, corrupted in many ways, loaded through the live loader (stand-in database).
import asyncio, json, random, sys, copy
from playwright.async_api import async_playwright
MOCK=open('/tmp/mocksb.js').read()
PORT=sys.argv[1] if len(sys.argv)>1 else '8766'; SEEDS=[int(x) for x in (sys.argv[2] if len(sys.argv)>2 else '1,2,3').split(',')]
BASE=json.load(open('/tmp/demo_dump.json'))
JUNK=[None, 0, -1, 1e300, '', 'x', '<b>x</b>', [], {}, [None], {'a': 1}, True, False, 'a'*20000, [1,'2',None,{}], '2026-13-45', 'NaN', -0.5]
MODS=['overview','actions','crm','projects','calendar','tasks','marketing','finance','documents','reports','team','pcs','settings']
WT=['overview','client','design','tasks','milestones','team','appts','visits','site','changes','drawreg','wa','docs','fees','finance','activity']
SI=['ov','rooms','work','insp','find','ev','draw','mat','rep']
def corrupt(seed):
    if seed == 0: return copy.deepcopy(BASE)
    rnd=random.Random(seed); recs=[]; ids=[r['data']['id'] for r in BASE]
    for r in copy.deepcopy(BASE):
        d=r['data']; c=r['collection']; roll=rnd.random()
        if roll<0.30:                                   # wrong types in 1-4 fields
            for k in rnd.sample(list(d.keys()), min(len(d), rnd.randint(1,4))):
                if k!='id': d[k]=rnd.choice(JUNK)
        elif roll<0.40:                                 # junk inside lists and nested objects
            for k,v in d.items():
                if isinstance(v,list): d[k]=v+[rnd.choice([None,'x',5,[],{'zz':None}])]
                elif isinstance(v,dict) and v: kk=rnd.choice(list(v.keys())); v[kk]=rnd.choice(JUNK)
        elif roll<0.48:                                 # missing fields
            for k in rnd.sample(list(d.keys()), min(len(d), rnd.randint(1,5))):
                if k!='id' or rnd.random()<0.3: d.pop(k,None)
        elif roll<0.55:                                 # broken links to other records
            for k in ('pid','cid','client','who','owner','mid','room','task','insp','inspector','principal'):
                if k in d: d[k]=rnd.choice(['missing-'+str(rnd.randint(1,99)), '', None, 7])
        elif roll<0.58:                                 # not a record at all
            r['data']=rnd.choice([None, 'just text', [], 42, '{"broken json', []])
        elif roll<0.60:                                 # an unsafe or empty id
            r['id']=rnd.choice(['', 'a b', '"><x>', '__proto__', 'x'*300])
        recs.append(r)
    # whole collections in odd states, and junk rows
    recs.append({'collection':'tasks','id':'big1','data':{'id':'big1','title':'Huge','desc':'z'*900000,'pid':ids[0],'status':'To do','due':'2026-12-30','who':'','comments':[],'subs':[]}})
    recs += [{'collection':rnd.choice(['__proto__','constructor','me','v','x y','']),'id':'j'+str(i),'data':{'id':'j'+str(i)}} for i in range(5)]
    recs += [{'collection':'meta','id':rnd.choice(['settings','resolved','assigned','projects','me']),'data':rnd.choice([None,'x',[],{'weird':1}])} for i in range(4)]
    return recs
async def run(seed, b):
    recs=corrupt(seed)
    ctx=await b.new_context(viewport={'width':1280,'height':900}); await ctx.add_init_script(MOCK); pg=await ctx.new_page()
    errs=[]; cur={'k':'boot'}; pg.on('pageerror',lambda e:errs.append((cur['k'],str(e)[:140]))); pg.on('dialog', lambda d: asyncio.ensure_future(d.dismiss()))
    ctx.on('page',lambda np: asyncio.ensure_future(np.close()))
    await pg.goto(f'http://localhost:{PORT}/index.html'); await pg.wait_for_timeout(200)
    st={'records':[{'collection':'team','id':'tm-fz','data':{'id':'tm-fz','name':'Fuzz Principal','role':'Principal Architect','email':'f@s.in','color':'#9a5b3d'}}]+recs,
        'members':[{'email':'f@s.in','team_id':'tm-fz','role':'Principal Architect','name':'Fuzz','active':True}],'import_batches':[],'session':{'user':{'id':'x','email':'f@s.in'}}}
    await pg.evaluate("s=>{localStorage.clear();localStorage.setItem('ha-install-dismissed',1);localStorage.setItem('__mock',JSON.stringify(s))}", st)
    await pg.reload(); await pg.wait_for_timeout(5000)
    # loading alone must not change the database (normalised fields stay on this device until someone edits)
    after=await pg.evaluate("JSON.parse(localStorage.getItem('__mock')).records")
    from collections import Counter
    key=lambda r:(r.get('collection'),str(r.get('id')),json.dumps(r.get('data'),sort_keys=True))
    cb=Counter(key(r) for r in st['records']); ca=Counter(key(r) for r in after)
    gone=cb-ca; new=ca-cb
    changed=sorted({(k[0],k[1]) for k in gone} & {(k[0],k[1]) for k in new})
    removed=sorted({(k[0],k[1]) for k in gone} - {(k[0],k[1]) for k in new})
    added=sorted({(k[0],k[1]) for k in new} - {(k[0],k[1]) for k in gone})
    # writes the app makes for valid data on purpose: the fee split (fee moves to projfees) and its starter settings
    expected=lambda k: k[0] in ('projects','projfees') or (k[0]=='meta' and k[1] in ('settings','resolved','assigned'))
    unexpected=[k for k in changed+removed+added if not expected(k)]
    loaded = await pg.evaluate("!!(window.HA && HA.db && Array.isArray(HA.db().projects))")
    if not loaded:
        print(f'seed {seed}: APP DID NOT LOAD | errors {errs[:3]}'); await ctx.close(); return {'loaded':False}
    pids=await pg.evaluate("HA.db().projects.slice(0,3).map(p=>p.id)")
    if not pids:
        print('DEBUG counts', await pg.evaluate("Object.fromEntries(Object.entries(HA.db()).filter(([k,v])=>Array.isArray(v)).map(([k,v])=>[k,v.length]))"))
        print('DEBUG diag', await pg.evaluate("localStorage.getItem('ha-diag')"))
        print('DEBUG mock records', await pg.evaluate("(()=>{try{return JSON.parse(localStorage.getItem('__mock')).records.length}catch(e){return 'unreadable: '+e.message}})()"), 'status', await pg.evaluate("HA.live&&HA.live.status"), 'mode', await pg.evaluate("HA.mode"))
        print('DEBUG errs', errs[:4]); await ctx.close(); return {}
    blank=[]; boxes=set(); visited=0; clicks=0
    async def check(k):
        nonlocal visited
        visited+=1; cur['k']=k
        t=await pg.evaluate("(document.getElementById('main')?.innerText||'').trim().length")
        if t<15: blank.append(k)
        for x in await pg.evaluate("[...document.querySelectorAll('.failbox small')].map(e=>e.textContent)"): boxes.add(x)
    routes=[('#'+m,None,None) for m in MODS]+[('#p-'+p,t,None) for p in pids for t in WT if t!='site']+[('#p-'+pids[0],'site',s) for s in SI]
    for hsh,tab,sub in routes:
        await pg.evaluate("h=>{HA.close&&HA.close(true); if(location.hash!==h) location.hash=h; else HA.render()}", hsh); await pg.wait_for_timeout(150)
        if tab: await pg.evaluate("([p,t,s])=>{HA.ui.ws[p]=t; if(s){HA.ui.si=HA.ui.si||{};HA.ui.si[p]=Object.assign(HA.ui.si[p]||{},{sub:s})} HA.render()}", [hsh[3:],tab,sub]); await pg.wait_for_timeout(120)
        k=hsh+('/'+tab if tab else '')+('/'+sub if sub else ''); await check(k)
        n=await pg.evaluate("[...document.querySelectorAll('#main [data-a]')].filter(e=>e.offsetParent).length")
        for i in range(min(n,8)):
            info=await pg.evaluate("i=>{const L=[...document.querySelectorAll('#main [data-a]')].filter(e=>e.offsetParent);const e=L[i];if(!e||['signout','reset','wipe','del','ddel','demox'].includes(e.dataset.a))return null;e.click();return e.dataset.a}", i)
            if info: clicks+=1; cur['k']=k+' :: '+info; await pg.wait_for_timeout(110)
            await pg.evaluate("HA.close&&HA.close(true)")
    # forms on corrupted records, search, notifications, assistant
    for js in ["['client','lead','project','task','appt','visit','invoice','expense'].forEach(f=>{const D=HA.db(), m={client:'contacts',lead:'leads',project:'projects',task:'tasks',appt:'appts',visit:'visits',invoice:'invoices',expense:'expenses'}; (D[m[f]]||[]).slice(0,6).forEach(r=>{HA.safe('test form '+f, ()=>{HA.F[f](r); HA.close(true);}, null)})})",
               "document.getElementById('gsearch').value='a'; document.getElementById('gsearch').dispatchEvent(new Event('input'))",
               "document.getElementById('nbtn')?.click()", "HA.ask && ['brief me','what is overdue','invoices','who is busy'].forEach(q=>HA.safe('test assistant', ()=>HA.ask(q), null))"]:
        cur['k']='extra'; await pg.evaluate(js); await pg.wait_for_timeout(300)
    diag=await pg.evaluate("(()=>{try{return JSON.parse(localStorage.getItem('ha-diag')||'[]').filter(d=>d.kind==='fail').map(d=>d.msg)}catch(e){return []}})()")
    # did loading write anything back without anyone editing? (it must not)
    await pg.wait_for_timeout(1500)
    res={'loaded':True,'uncaught':len(errs),'blank':blank,'failparts':len(set(diag)),'visited':visited,'clicks':clicks,'changed':changed,'removed':removed}
    print(f"seed {seed}: screens {visited}, clicks {clicks} | uncaught errors {len(errs)} | blank screens {len(blank)} | parts shown as 'couldn't be shown' {len(set(diag))} | on load: changed {len(changed)}, removed {len(removed)}, added {len(added)}, unexpected writes {len(unexpected)}")
    if unexpected: print('   UNEXPECTED WRITES', unexpected[:10])
    for e in errs[:6]: print('   UNCAUGHT', e)
    for d in sorted(set(diag))[:10]: print('   FAILBOX', d[:150])
    if blank: print('   BLANK', blank[:6])
    await ctx.close(); return res
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch()
    for s in SEEDS: await run(s, b)
    await b.close()
asyncio.run(main())
