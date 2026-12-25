import asyncio, json
from playwright.async_api import async_playwright
MOCK=open('/tmp/mocksb.js').read()
LONG='Sri Venkateshwara Gruha Nirmana Residential Villa Development with Landscape and Interiors at Kanakapura Road Phase Two'
LC='Dr. Raghavendra Subramaniam Venkatachalapathy Iyengar and Mrs. Shrividya Raghavendra Venkatachalapathy Family Trust'
ME={'email':'a@s.in','team_id':'tm-a','role':'Principal Architect','name':'Harsha Test','active':True}
SCREENS=['overview','actions','crm','projects','calendar','tasks','finance','documents','reports','team','settings']
JS="""(scale)=>{const vw=document.documentElement.clientWidth, out=[];
 if(document.documentElement.scrollWidth>vw+1) out.push('PAGE scrolls sideways '+document.documentElement.scrollWidth);
 document.querySelectorAll('#main *').forEach(e=>{const r=e.getBoundingClientRect(); if(!r.width||!r.height) return;
   let p=e.parentElement, inScroll=false; while(p){const o=getComputedStyle(p).overflowX; if(o==='auto'||o==='scroll'||o==='hidden'){inScroll=true;break} p=p.parentElement}
   if(!inScroll && r.right>vw+2) out.push('off-screen: '+e.tagName+'.'+e.className+' '+(e.innerText||'').slice(0,40));
 });
 document.querySelectorAll('#main *').forEach(e=>{const cs=getComputedStyle(e); if(cs.display==='grid'){const cols=cs.gridTemplateColumns.split(' ').map(parseFloat).filter(x=>!isNaN(x)); if(cols.some(c=>c<36)&&e.getBoundingClientRect().width>0) out.push('squashed grid '+e.className+'#'+e.id+' cols '+cols.map(Math.round).join('/'));}
   const r=e.getBoundingClientRect(); if(r.width>0&&r.width<60&&(e.innerText||'').length>40&&e.children.length>1) out.push('squashed box '+Math.round(r.width)+'px '+e.tagName+'.'+e.className);});
 document.querySelectorAll('#main button, #main a, #main input, #main select').forEach(e=>{const r=e.getBoundingClientRect(); if(r.width&&r.height&&r.height<24&&getComputedStyle(e).display!=='inline') out.push('small target '+Math.round(r.width)+'x'+Math.round(r.height)+' '+(e.innerText||e.getAttribute('aria-label')||e.id).slice(0,30));});
 return [...new Set(out)].slice(0,12);}"""
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); res={}
    for (w,h,font,label) in [(320,640,100,'320 phone'),(360,760,100,'360 phone'),(390,844,100,'390 iPhone-size'),(390,844,130,'390 + 130% text'),(844,390,100,'landscape 844x390'),(768,1024,100,'768 tablet')]:
      ctx=await b.new_context(viewport={'width':w,'height':h},is_mobile=True,has_touch=True,device_scale_factor=2); await ctx.add_init_script(MOCK); pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append((e.stack or str(e))[:300]))
      await pg.goto('http://localhost:8766/index.html'); await pg.wait_for_timeout(200)
      today=await pg.evaluate("new Date(Date.now()+19800000).toISOString().slice(0,10)")
      R=[{'collection':'team','id':'tm-a','data':{'id':'tm-a','name':'Harsha Ravindra Prasad Venkataramanaiah','role':'Principal Architect','email':'a@s.in','color':'#9a5b3d'}}]
      st={'records':R,'members':[ME],'import_batches':[],'session':{'user':{'id':'x','email':'a@s.in'}}}
      await pg.evaluate("s=>{localStorage.clear();localStorage.setItem('ha-install-dismissed',1);localStorage.setItem('__mock',JSON.stringify(s))}", st)
      await pg.reload(); await pg.wait_for_timeout(2500)
      async def fill(vals, files=None):
        for k,v in vals.items():
          el=pg.locator('#f_'+k)
          if await el.evaluate('e=>e.tagName')=='SELECT': await el.select_option(v)
          else: await el.fill(str(v))
        if files: await pg.set_input_files('#mf input[type=file]', files=files)
        await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(700)
      await pg.evaluate("HA.F.client()"); await pg.wait_for_timeout(250); await fill({'name':LC,'email':'very.long.email.address.for.testing@exampledomain.co.in','loc':'Kanakapura Road','budget':'125000000'})
      cid=await pg.evaluate("HA.db().contacts[0].id")
      await pg.evaluate("HA.F.lead()"); await pg.wait_for_timeout(250); await fill({'title':LONG,'cid':cid,'value':'125000000'})
      await pg.evaluate("HA.F.project()"); await pg.wait_for_timeout(250); await fill({'name':LONG,'client':cid,'site':'Survey No. 123/4A, Kanakapura Road, Bengaluru South','fee':'9876543','budget':'125000000'})
      pid=await pg.evaluate("HA.db().projects[0].id")
      await pg.evaluate("HA.F.task()"); await pg.wait_for_timeout(250); await fill({'title':'Coordinate '+LONG,'pid':pid})
      await pg.evaluate("HA.F.invoice()"); await pg.wait_for_timeout(250); await fill({'pid':pid,'date':today,'due':today,'desc':LONG,'amt':'12345678','gst':'18','sent':'Sent'})
      await pg.evaluate("HA.F.appt()"); await pg.wait_for_timeout(250); await fill({'title':'Design review: '+LONG,'date':today,'pid':pid})
      await pg.evaluate(f"HA.F.doc({{pid:'{pid}'}})"); await pg.wait_for_timeout(250); await fill({}, [{'name':LONG+' - Ground floor working drawing.pdf','mimeType':'application/pdf','buffer':b'%PDF-1.4'}])
      await pg.wait_for_timeout(1200)
      if font!=100: await pg.add_style_tag(content=f'html{{font-size:{font}% !important}}')
      out={}
      for s in SCREENS+['p-'+pid]:
        await pg.evaluate(f"location.hash='{s}'"); await pg.wait_for_timeout(500)
        r=await pg.evaluate(JS, font/100)
        if r: out[s]=r
      # a form, interrupted entry: type, go to background (visibility), come back, draft kept?
      await pg.evaluate("location.hash='projects'"); await pg.wait_for_timeout(300); await pg.evaluate("HA.F.task()"); await pg.wait_for_timeout(300)
      await pg.fill('#f_title', 'Half-typed task'); await pg.wait_for_timeout(1200)
      fr=await pg.evaluate(JS.replace('#main','#mf'), font/100)
      if fr: out['task form']=fr
      await pg.reload(); await pg.wait_for_timeout(2500); await pg.evaluate("HA.F.task()"); await pg.wait_for_timeout(400)
      draft=await pg.locator('#mfrestore').count()
      await pg.screenshot(path=f"/tmp/mob2_{w}_{font}.png")
      res[label]={'issues':out,'draft offered after reload':bool(draft),'errors':errs}
      await ctx.close()
    print(json.dumps({k:{**v,'errors':sorted(set(v['errors']))} for k,v in res.items()},indent=1)); await b.close()
asyncio.run(main())
