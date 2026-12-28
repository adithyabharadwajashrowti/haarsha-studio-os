import asyncio, json
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); pg=await b.new_page()
    await pg.goto('http://localhost:8765/index.html'); await pg.evaluate("localStorage.clear();localStorage.setItem('ha-install-dismissed',1)"); await pg.reload(); await pg.wait_for_timeout(1500)
    pid=await pg.evaluate("HA.db().projects[1].id")
    for t in ['site']:
      await pg.evaluate(f"location.hash='p-{pid}'"); await pg.wait_for_timeout(300); await pg.evaluate(f"HA.ui.ws['{pid}']='site'; HA.render()"); await pg.wait_for_timeout(500)
    d=await pg.evaluate("(()=>{const D=HA.db(), out=[]; Object.keys(D).forEach(c=>{ if(Array.isArray(D[c])) D[c].forEach(r=>{ if(r&&typeof r==='object'&&r.id!=null) out.push({collection:c,id:String(r.id),data:r}); }); }); return JSON.stringify(out); })()")
    open('/tmp/demo_dump.json','w').write(d); L=json.loads(d); print(len(L), sorted(set(r['collection'] for r in L)))
    await b.close()
asyncio.run(main())
