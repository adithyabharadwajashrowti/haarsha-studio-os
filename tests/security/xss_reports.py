import asyncio, sys
from playwright.async_api import async_playwright
POISON=open('/tmp/poison.py').read().split('POISON = r"""')[1].split('"""')[0]
CAPTURE="""()=>{ window.__rep=''; window.open = () => ({ document: { open(){}, write(h){ window.__rep += h; }, close(){}, getElementById(){ return null; } }, focus(){}, print(){} }); }"""
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':1280,'height':900},bypass_csp=True); pg=await ctx.new_page()
    await pg.goto('http://localhost:8765/index.html'); await pg.evaluate("localStorage.clear();localStorage.setItem('ha-install-dismissed',1)"); await pg.reload(); await pg.wait_for_timeout(1500)
    for mode in ['strings','numbers','dates']:
      await pg.evaluate("localStorage.clear();localStorage.setItem('ha-install-dismissed',1)"); await pg.reload(); await pg.wait_for_timeout(1200)
      await pg.evaluate(POISON, mode); await pg.evaluate(CAPTURE)
      ins=await pg.evaluate("HA.db().siinsp.map(i=>[i.id,i.pid])")
      for kind,js,arg in [('inspection report',"id=>HA.A.sireport({dataset:{id}})", ins[0][0]),('weekly report',"pid=>HA.A.siweekly({dataset:{id:pid}})", ins[0][1])]:
        await pg.evaluate("window.__rep=''")
        try: await pg.evaluate(js, arg); await pg.wait_for_timeout(2500)
        except Exception as e: print(mode, kind, 'error', str(e)[:120]); continue
        html=await pg.evaluate("window.__rep")
        if not html: print(mode, kind, 'no report written (', await pg.evaluate("document.querySelector('.toast')?.textContent||''"), ')'); continue
        w=await ctx.new_page(); await w.evaluate("window.__hits={}; window.__x=k=>{window.__hits[k]=1}; 0")   # the trailing 0: Playwright would otherwise call the function it returns
        await w.set_content(html); await w.wait_for_timeout(800)
        import re as _re
        for m in _re.finditer(r'.{0,120}onerror=.{0,40}', html):
            if "&lt;img" not in m.group(0): print('   CTX', mode, kind, m.group(0).replace(chr(10),' ')[:200])
        print(mode, kind, '| report size', len(html), '| fields that EXECUTED:', sorted((await w.evaluate("window.__hits")).keys()))
        await w.close()
    await b.close()
asyncio.run(main())
