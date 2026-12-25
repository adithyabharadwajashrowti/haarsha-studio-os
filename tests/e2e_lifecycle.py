import asyncio, json, re
from playwright.async_api import async_playwright
MOCK=open('/tmp/mocksb.js').read()
ME={'email':'a@s.in','team_id':'tm-a','role':'Principal Architect','name':'Harsha Test','active':True}
INSP={'email':'i@s.in','team_id':'tm-i','role':'Site Inspector','name':'Ravi Test','active':True}
def ist(): import datetime as d; return (d.datetime.now(d.timezone.utc)+d.timedelta(hours=5,minutes=30)).date()
async def main():
    import datetime as dt
    T=ist(); D=lambda n:(T+dt.timedelta(days=n)).isoformat()
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':1280,'height':900}); await ctx.add_init_script(MOCK); pg=await ctx.new_page()
        errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)[:200])); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto('http://localhost:8766/index.html'); await pg.wait_for_timeout(200)
        TEAM=[{'collection':'team','id':'tm-a','data':{'id':'tm-a','name':'Harsha Test','role':'Principal Architect','email':'a@s.in','color':'#9a5b3d'}},{'collection':'team','id':'tm-i','data':{'id':'tm-i','name':'Ravi Test','role':'Site Inspector','email':'i@s.in','color':'#57735c'}}]
        st={'records':TEAM,'members':[ME,INSP],'import_batches':[],'session':{'user':{'id':'x','email':'a@s.in'}}}
        await pg.evaluate("s=>{localStorage.clear();localStorage.setItem('ha-install-dismissed',1);localStorage.setItem('__mock',JSON.stringify(s))}", st); await pg.reload(); await pg.wait_for_timeout(2500)
        E=pg.evaluate
        async def fill(vals):
            for k,v in vals.items():
                el=pg.locator('#f_'+k); tag=await el.evaluate('e=>e.tagName')
                if tag=='SELECT': await el.select_option(v)
                else: await el.fill(str(v))
            await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(500)
            if await pg.locator('#mf').count(): print('   FORM DID NOT SAVE:', await pg.inner_text('#ferr'))
        async def R(c):
            await pg.wait_for_function("HA.live && HA.live.status==='saved'", timeout=15000); await pg.wait_for_timeout(200)
            return await E(f"__mock.records.filter(r=>r.collection==='{c}').map(r=>r.data)")
        # 1 website enquiry (what the database trigger writes), arriving live
        k='web1'; today=D(0)
        recs=[{'collection':'contacts','id':'c-web-'+k,'data':{'id':'c-web-'+k,'name':'Priya Raghavendra Subramaniam','cat':'Prospective Client','email':'priya@example.com','phone':'+91 98450 11122','addr':'','owner':'tm-a','req':'3BHK interiors','style':'','loc':'JP Nagar','budget':0,'ptype':'Interior Design','source':'Website','notes':'Interior design. JP Nagar','follow':today,'history':[{'d':today,'t':'Website enquiry: Interior design. JP Nagar','by':'tm-a'}],'created':today}},
              {'collection':'leads','id':'l-web-'+k,'data':{'id':'l-web-'+k,'cid':'c-web-'+k,'title':'Interior design in JP Nagar','stage':'New Inquiry','owner':'tm-a','value':0,'created':today,'source':'Website','notes':[{'d':today,'t':'3BHK interiors','by':'tm-a'}]}},
              {'collection':'activity','id':'ac-web-'+k,'data':{'id':'ac-web-'+k,'d':D(0)+'T02:30','type':'inquiry','t':'New website enquiry: Priya Raghavendra Subramaniam, Interior design','pid':'','by':''}}]
        for r in recs: await E("r=>{__mock.records.push(r); __mock.rt({eventType:'INSERT',new:r})}", r)
        await pg.wait_for_timeout(600)
        await E("location.hash='crm'"); await pg.wait_for_timeout(500); crm=await pg.inner_text('#main')
        print('1 website enquiry appears in CRM:', 'Interior design in JP Nagar' in crm, '| on Home activity:', 'New website enquiry' in await E("(location.hash='overview', new Promise(r=>setTimeout(()=>r(document.getElementById('main').innerText),400)))"))
        # 2 lead moves to Project Confirmed, contact becomes a client
        await E("HA.F.lead(HA.db().leads[0])"); await pg.wait_for_timeout(300); await fill({'stage':'Project Confirmed','value':'2400000'})
        await E("HA.F.client(HA.db().contacts.find(c=>c.id==='c-web-web1'))"); await pg.wait_for_timeout(300); await fill({'cat':'Existing Client'})
        L=(await R('leads'))[0]; C=[c for c in await R('contacts') if c['id']=='c-web-web1'][0]
        print('2 lead stage saved:', L['stage'], L['value'], '| client category saved:', C['cat'], '| history kept:', len(C['history']))
        # 3 project linked to the client, fee, no end date
        await E("HA.F.project()"); await pg.wait_for_timeout(300)
        await fill({'name':'Raghavendra Residence Interiors, JP Nagar 7th Phase','cat':'Interior Design','client':'c-web-web1','stage':'Design Development','fee':'2000000','start':D(-30)})
        P=(await R('projects'))[0]; pid=P['id']; F=[f for f in await R('projfees') if f['id']==pid]
        print('3 project saved, client', P['client'], '| fee in finance-only record:', F[0]['fee'] if F else None, '| fee field on project row:', 'fee' in P, '| end date', repr(P['end']))
        # 4 milestones, tasks (overdue, today, later, no date, done)
        await E(f"HA.F.milestone(null,'{pid}')"); await pg.wait_for_timeout(300); await fill({'name':'Design sign-off','due':D(10)})
        for t,due,stt in [('Measure the site',D(-5),'To do'),('Kitchen layout options',D(0),'In progress'),('Material board',D(14),'To do'),('Call electrician','', 'To do'),('Concept presentation',D(-12),'Done')]:
            await E("HA.F.task()"); await pg.wait_for_timeout(250); vals={'title':t,'pid':pid,'who':'tm-a','status':stt}
            if due: vals['due']=due
            await fill(vals)
        TK=await R('tasks'); print('4 tasks saved:', len(TK), '| no-date task got due', [t['due'] for t in TK if t['title']=='Call electrician'], '| milestone', (await R('milestones'))[0]['name'])
        # 5 site visit
        await E("HA.F.visit()"); await pg.wait_for_timeout(300); await fill({'pid':pid,'date':D(2),'purpose':'Check false ceiling levels'})
        print('5 site visit saved:', [(v['purpose'],v['date']) for v in await R('visits')])
        # 6 inspection scheduled for the inspector (needs a room first)
        await E(f"()=>{{const D=HA.db(); D.sirooms.push({{id:'r1',pid:'{pid}',name:'Kitchen',floor:'Ground',type:'Kitchen',items:[]}}); HA.save();}}"); await pg.wait_for_timeout(800)
        await E(f"HA.A.sisched({{dataset:{{id:'{pid}'}}}})"); await pg.wait_for_timeout(300); await fill({'inspector':'tm-i'})
        SI=await R('siinsp'); print('6 inspection saved:', len(SI), SI[0]['inspector'] if SI else None, SI[0]['date'] if SI else None, 'checkpoints', len(SI[0]['checkpoints']) if SI else 0, '(tomorrow IST =', D(1)+')')
        # 7 documents, a revision
        for n in range(2):
            await E(f"HA.F.doc({{pid:'{pid}'}})"); await pg.wait_for_timeout(300)
            await pg.set_input_files('#mf input[type=file]', files=[{'name':'Kitchen layout - option A.pdf','mimeType':'application/pdf','buffer':b'%PDF-1.4 rev'+str(n).encode()},{'name':'Material board.jpg','mimeType':'image/jpeg','buffer':b'\xff\xd8\xff'+bytes(100)}] if n==0 else [{'name':'Kitchen layout - option A.pdf','mimeType':'application/pdf','buffer':b'%PDF-1.4 rev1'}])
            await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(1500)
        DC=await R('docs'); files=sorted(await E("Object.keys(__mock.files)"))
        print('7 documents:', [(d['name'],d['rev'],len(d['revs'])) for d in DC], '| files stored', files)
        # 8 invoice, partial payments, then full
        await E("HA.F.invoice()"); await pg.wait_for_timeout(300); await fill({'pid':pid,'date':D(-20),'due':D(-5),'desc':'Design development stage','amt':'200000','gst':'18','sent':'Sent'})
        inv=(await R('invoices'))[0]; t=await E(f"(()=>{{const x=HA.invT(HA.db().invoices.find(i=>i.id==='{inv['id']}')); return x}})()")
        print('8 invoice:', inv['no'], 'total', t['total'], 'status', t['status'])
        for amt in ['100000','50000']:
            await E(f"HA.F.payment(HA.db().invoices.find(i=>i.id==='{inv['id']}'))"); await pg.wait_for_timeout(300); await fill({'amt':amt,'d':D(-2),'mode':'UPI'})
        t=await E(f"HA.invT(HA.db().invoices.find(i=>i.id==='{inv['id']}'))")
        print('9 after ₹1,00,000 + ₹50,000:', 'paid', t['paid'], 'due', t['due'], 'status', t['status'], '| stored payments', [x['amt'] for x in (await R('invoices'))[0]['payments']])
        await E("HA.F.expense()"); await pg.wait_for_timeout(300); await fill({'date':D(-3),'cat':'Travel','amt':'1500','pid':pid,'note':'Site cab'})
        # 10 the same facts on every screen
        async def scr(h):
            await E(f"location.hash='{h}'"); await pg.wait_for_timeout(600); return await pg.inner_text('#main')
        home=await scr('overview'); fin=await scr('finance'); proj=await scr('p-'+pid); tasks=await scr('tasks'); cal=await scr('calendar'); rep=await scr('reports'); docs=await scr('documents'); act=await scr('actions')
        has=lambda txt, s: s in txt
        print('10 Home: fees outstanding ₹86,000', has(home,'₹86,000'), '| active project shown', has(home,'Raghavendra Residence'))
        net=await E("HA.db().invoices.reduce((s,i)=>s+HA.invT(i).paidNet,0)") if await E("typeof HA.invT(HA.db().invoices[0]).paidNet")=='number' else None
        print('   Finance: outstanding ₹86,000', has(fin,'₹86,000'), '| fees received tile', re.search(r'(₹[\d.,]+ ?L?)\s*\n\s*TOTAL FEES RECEIVED', fin, re.I).group(1) if re.search(r'(₹[\d.,]+ ?L?)\s*\n\s*TOTAL FEES RECEIVED', fin, re.I) else '?', '| exact ex-GST figure', net, '| overdue count line', re.search(r'\d+ overdue invoices?', fin).group(0))
        print('   Project page: name', has(proj,'Raghavendra Residence Interiors'), '| fee ₹20 L', has(proj,'₹20 L') or has(proj,'₹20,00,000'), '| client', has(proj,'Priya Raghavendra'))
        print('   Tasks: overdue group has Measure the site', bool(re.search(r'OVERDUE\s*\|?\s*1\s*\|?\s*Measure the site', tasks.replace('\n',' | '))), '| today group has Kitchen layout', bool(re.search(r'TODAY[\s\S]*Kitchen layout options[\s\S]*LATER', tasks)), '| done task hidden', 'Concept presentation' not in tasks)
        print('   Calendar (appointments only, by design): visit shown', has(cal,'Check false ceiling'), '| milestone shown', has(cal,'Design sign-off'))
        print('   Documents: 2 files listed', has(docs,'Kitchen layout - option A') and has(docs,'Material board'), '| revision R1 shown', has(docs,'R1'))
        print('   Action centre: overdue invoice or task raised', has(act,'HA/') or has(act,'overdue') or has(act,'Overdue'))
        print('   Reports render with figures:', len(rep) > 200, '| NaN/undefined anywhere:', [w for w in ['NaN','undefined','Infinity','Invalid Date'] if any(w in x for x in [home,fin,proj,tasks,cal,rep,docs,act])])
        await pg.screenshot(path='/tmp/e2e_fin.png') if False else None
        open('/tmp/e2e_texts.json','w').write(json.dumps({'home':home,'fin':fin,'proj':proj,'rep':rep,'act':act,'tasks':tasks,'cal':cal}))
        # 11 final payment clears the balance
        await E(f"HA.F.payment(HA.db().invoices.find(i=>i.id==='{inv['id']}'))"); await pg.wait_for_timeout(300); await fill({'amt':'86000','d':D(0)})
        t=await E(f"HA.invT(HA.db().invoices.find(i=>i.id==='{inv['id']}'))"); fin2=await scr('finance')
        print('11 final ₹86,000:', 'due', t['due'], 'status', t['status'], '| finance outstanding now ₹0', has(fin2,'₹0'), '| fees received tile', re.search(r'(₹[\d.,]+ ?L?)\s*\n\s*TOTAL FEES RECEIVED', fin2, re.I).group(1))

        # 13 extras: partial payment before due date, empty project, minimal client
        await E("HA.F.invoice()"); await pg.wait_for_timeout(300); await fill({'pid':pid,'date':D(0),'due':D(30),'desc':'Working drawings stage','amt':'100000','gst':'0','sent':'Sent'})
        inv2=[i for i in await R('invoices') if 'Working drawings' in json.dumps(i)][0]
        await E(f"HA.F.payment(HA.db().invoices.find(i=>i.id==='{inv2['id']}'))"); await pg.wait_for_timeout(300); await fill({'amt':'40000','d':D(0)})
        t2=await E(f"HA.invT(HA.db().invoices.find(i=>i.id==='{inv2['id']}'))"); print('13 not-yet-due invoice after ₹40,000:', t2['status'], 'due', t2['due'])
        await E("HA.F.client()"); await pg.wait_for_timeout(300); await fill({'name':'Minimal Client'})
        await E("HA.F.project()"); await pg.wait_for_timeout(300); await fill({'name':'Empty Project','client':[c['id'] for c in await R('contacts') if c['name']=='Minimal Client'][0]})
        ep=[p for p in await R('projects') if p['name']=='Empty Project'][0]
        bad=[]
        for tab in ['overview','client','tasks','milestones','team','appts','visits','site','changes','drawreg','docs','fees','finance','activity']:
            await E(f"location.hash='p-{ep['id']}'"); await pg.wait_for_timeout(250); await E(f"HA.A.wtab({{dataset:{{id:'{tab}',p:'{ep['id']}'}}}})"); await E("HA.render()"); await pg.wait_for_timeout(300); tx=await pg.inner_text('#main')
            if any(w in tx for w in ['NaN','undefined','Infinity','Invalid Date']) or len(tx)<40: bad.append(tab)
        cl=await E("(HA.ui.crm.tab='contacts', location.hash='crm', HA.render(), new Promise(r=>setTimeout(()=>r(document.getElementById('main').innerText),400)))")
        print('   empty project tabs with problems:', bad, '| minimal client listed', 'Minimal Client' in cl, '| ERRORS so far', errs)
        # 12 inspector app sees the inspection
        await E("()=>{const s=JSON.parse(localStorage.getItem('__mock')); s.session={user:{id:'y',email:'i@s.in'}}; localStorage.setItem('__mock',JSON.stringify(s));}")
        await pg.goto('http://localhost:8766/inspect.html'); await pg.wait_for_timeout(3000)
        it=await pg.inner_text('#app'); print('12 inspector app lists it:', 'Raghavendra Residence' in it, '| date shown', it.split('\n')[1][:40] if '\n' in it else it[:60])
        print('ERRORS', errs); await b.close()
asyncio.run(main())
