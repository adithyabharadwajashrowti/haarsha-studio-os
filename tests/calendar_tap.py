import asyncio
from playwright.async_api import async_playwright
MOCK=open('/tmp/mocksb.js').read()
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); out=[]
    for w,mobile in [(390,True),(1280,False)]:
      ctx=await b.new_context(viewport={'width':w,'height':844},is_mobile=mobile,has_touch=mobile); await ctx.add_init_script(MOCK); pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
      await pg.goto('http://localhost:8766/index.html'); await pg.wait_for_timeout(200)
      st={'records':[{'collection':'team','id':'tm-a','data':{'id':'tm-a','name':'H','role':'Principal Architect','email':'a@s.in','color':'#9a5b3d'}}],'members':[{'email':'a@s.in','team_id':'tm-a','role':'Principal Architect','name':'H','active':True}],'import_batches':[],'session':{'user':{'id':'x','email':'a@s.in'}}}
      await pg.evaluate("s=>{localStorage.clear();localStorage.setItem('ha-install-dismissed',1);localStorage.setItem('__mock',JSON.stringify(s))}", st); await pg.reload(); await pg.wait_for_timeout(2500)
      await pg.evaluate("HA.F.appt()"); await pg.wait_for_timeout(250); await pg.fill('#f_title','Client meeting'); await pg.fill('#f_date', await pg.evaluate("HA.today()")); await pg.click('#mf button[type=submit]'); await pg.wait_for_timeout(600)
      await pg.evaluate("HA.ui.cal.view='month'; HA.ui.cal.anchor=''; location.hash='calendar'; HA.render()"); await pg.wait_for_timeout(500)
      td=await pg.evaluate("HA.today()"); empty=await pg.evaluate("(()=>{const d=new Date(HA.pd(HA.today())); d.setDate(d.getDate()+1); return HA.iso(d)})()")
      day=pg.locator(f'.cal .day[data-id="{td}"]'); await day.evaluate("e=>e.scrollIntoView({block:'center'})"); await pg.wait_for_timeout(200); box=await day.bounding_box()
      print(w, await pg.evaluate(f"(()=>{{const e=document.elementFromPoint({box['x']+box['width']-6},{box['y']+box['height']-6}); return e.tagName+'.'+e.className+' a='+(e.closest('[data-a]')||{{}}).outerHTML?.slice(0,120)}})()"), box)
      if mobile: await pg.touchscreen.tap(box['x']+box['width']-6, box['y']+box['height']-6)
      else: await pg.mouse.click(box['x']+box['width']-6, box['y']+box['height']-6)
      await pg.wait_for_timeout(500)
      r1={'view':await pg.evaluate("HA.ui.cal.view"),'form open':await pg.locator('#mf').count()>0,'day list shows it':'Client meeting' in await pg.inner_text('#main')}
      if await pg.locator('#mf').count(): await pg.evaluate("HA.close(true)")
      # tap the appointment button in the day list, opens it
      if r1['view']=='day': await pg.click('#main .week button.ev'); await pg.wait_for_timeout(400); r1['appointment opens']='Client meeting' in await pg.evaluate("document.getElementById('layer').innerText"); await pg.evaluate('HA.close(true)'); await pg.wait_for_timeout(300)
      await pg.evaluate("HA.ui.cal.view='month'; HA.render()"); await pg.wait_for_timeout(300)
      e=pg.locator(f'.cal .day[data-id="{empty}"]'); await e.evaluate("e=>e.scrollIntoView({block:'center'})"); await pg.wait_for_timeout(200); bx=await e.bounding_box()
      if mobile: await pg.touchscreen.tap(bx['x']+bx['width']/2, bx['y']+bx['height']-6)
      else: await pg.mouse.click(bx['x']+bx['width']/2, bx['y']+bx['height']-6)
      await pg.wait_for_timeout(400); r1['empty day starts new appointment']=await pg.locator('#mf').count()>0
      out.append((w,r1,errs)); await ctx.close()
    for o in out: print(o)
    await b.close()
asyncio.run(main())
