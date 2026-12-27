import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch()
    for bypass in (False, True):
      ctx=await b.new_context(bypass_csp=bypass); pg=await ctx.new_page(); viol=[]
      pg.on('console', lambda m: viol.append(m.text[:90]) if 'Content Security Policy' in m.text else None)
      await pg.goto('http://localhost:8765/index.html'); await pg.evaluate("localStorage.clear();localStorage.setItem('ha-install-dismissed',1)"); await pg.reload(); await pg.wait_for_timeout(1500)
      await pg.evaluate("window.__ran=0; window.__x=()=>{window.__ran++}; document.getElementById('main').insertAdjacentHTML('beforeend', '<img src=x onerror=__x()><svg onload=__x()></svg><a href=\"javascript:__x()\" id=jl>j</a>'); const s=document.createElement('script'); s.textContent='__x()'; document.body.appendChild(s);")
      await pg.wait_for_timeout(500); await pg.click('#jl'); await pg.wait_for_timeout(300)
      ran=await pg.evaluate("window.__ran"); app=await pg.evaluate("typeof HA.render")
      print('policy', 'BYPASSED' if bypass else 'ON', '| injected handlers/scripts that ran:', ran, 'of 4 | app still works:', app=='function', '| violations reported:', len(viol))
      await ctx.close()
    await b.close()
asyncio.run(main())
