import asyncio, json, sys
from playwright.async_api import async_playwright
MODE = sys.argv[1] if len(sys.argv)>1 else 'strings'     # strings | numbers | ids
W,H=(int(sys.argv[2]),int(sys.argv[3])) if len(sys.argv)>3 else (1440,900)
MODS=['actions','overview','crm','projects','calendar','tasks','marketing','finance','documents','reports','team','pcs','settings']
WT=['overview','client','design','tasks','milestones','team','appts','visits','site','changes','drawreg','wa','docs','fees','finance','activity']
SI=['ov','rooms','work','insp','find','ev','draw','mat','rep']
SKIP={'signout','close','ovclose','readall','demox','reset','wipe'}
POISON = r"""(mode)=>{
  window.__hits = window.__hits || {}; window.__x = (k,el) => { window.__hits[k] = (window.__hits[k]||0)+1; (window.__ctx=window.__ctx||{})[k] = window.__ctx[k] || (el && el.parentElement ? el.parentElement.outerHTML.slice(0,260) : ''); };
  const D = HA.db(), ids = new Set();
  Object.keys(D).forEach(c => Array.isArray(D[c]) && D[c].forEach(r => r && r.id != null && ids.add(String(r.id))));
  const P = k => `"'><img src=x onerror=__x('${k}',this)>`;
  const dateish = s => /^\d{4}-\d\d-\d\d/.test(s) || /^\d\d:\d\d$/.test(s);
  let n = 0;
  const walk = (o, path, top) => {
    if (Array.isArray(o)) { o.forEach((v, i) => { if (typeof v === 'string') { if (mode==='strings' && !ids.has(v) && !dateish(v)) { o[i] = v + P(path); n++; } else if (mode==='dates' && dateish(v)) { o[i] = v + P(path); n++; } } else if (v && typeof v === 'object') walk(v, path, false); }); return; }
    Object.keys(o).forEach(k => {
      const v = o[k], p = path + '.' + k;
      if (typeof v === 'string') {
        if (mode === 'strings' && k !== 'id' && !ids.has(v) && !dateish(v)) { o[k] = v + P(p); n++; }
        if (mode === 'dates' && dateish(v)) { o[k] = v + P(p); n++; }
        if (mode === 'ids' && (ids.has(v) || k === 'id')) { /* skipped: ids poisoned separately below */ }
      } else if (typeof v === 'number' && mode === 'numbers') { o[k] = P(p); n++; }
      else if (v && typeof v === 'object') walk(v, p, false);
    });
  };
  Object.keys(D).forEach(c => {
    if (['me','v','seq','read'].includes(c)) return;
    if (Array.isArray(D[c])) D[c].forEach(r => r && typeof r === 'object' && walk(r, c, true));
    else if (D[c] && typeof D[c] === 'object') walk(D[c], c, true);
  });
  if (mode === 'ids') {      // a crafted id: every reference to it changes too, so links stay intact
    const map = {}; Object.keys(D).forEach(c => Array.isArray(D[c]) && D[c].forEach((r, i) => { if (r && r.id != null && i < 2 && c !== 'team') { const nid = r.id + `"'><img src=x onerror=__x('id:${c}')>`; map[r.id] = nid; } }));
    const swap = o => { if (Array.isArray(o)) return o.map(v => typeof v === 'string' && map[v] ? map[v] : (v && typeof v === 'object' ? swap(v) : v));
      Object.keys(o).forEach(k => { const v = o[k]; if (typeof v === 'string' && map[v]) o[k] = map[v]; else if (v && typeof v === 'object') o[k] = swap(v); }); return o; };
    Object.keys(D).forEach(c => { if (Array.isArray(D[c])) D[c] = D[c].map(r => r && typeof r === 'object' ? swap(r) : r); }); n = Object.keys(map).length;
  }
  return n; }"""
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':W,'height':H},has_touch=W<800,is_mobile=W<800,bypass_csp=(len(sys.argv)<5 or sys.argv[4]!='csp')); pg=await ctx.new_page()
    errs=[]; cur={'k':''}; dialogs=[]
    pg.on('pageerror',lambda e:errs.append((cur['k'],str(e)[:160])))
    pg.on('dialog',lambda d: (dialogs.append((cur['k'], d.message[:80])), asyncio.ensure_future(d.dismiss())))
    ctx.on('page',lambda np: asyncio.ensure_future(np.close()))
    await pg.goto('http://localhost:8765/index.html'); await pg.evaluate("localStorage.clear();localStorage.setItem('ha-install-dismissed',1)"); await pg.reload(); await pg.wait_for_timeout(1500)
    n=await pg.evaluate(POISON, MODE); print('poisoned values:', n)
    pid=await pg.evaluate("HA.db().projects[1].id")
    routes=[('#'+m,None,None) for m in MODS]+[('#p-'+pid,t,None) for t in WT if t!='site']+[('#p-'+pid,'site',s) for s in SI]
    async def hits(): return await pg.evaluate("window.__hits||{}")
    seen={}
    async def note(where):
      h=await hits()
      for k,v in h.items():
        if k not in seen: seen[k]=where
    total=0
    for hsh,tab,sub in routes:
      async def goto():
        await pg.evaluate("h=>{HA.close&&HA.close(true); if(location.hash!==h) location.hash=h; else HA.render()}", hsh); await pg.wait_for_timeout(200)
        if tab: await pg.evaluate("([p,t,s])=>{HA.ui.ws[p]=t; if(s){HA.ui.si=HA.ui.si||{};HA.ui.si[p]=Object.assign(HA.ui.si[p]||{},{sub:s})} HA.render()}", [pid,tab,sub]); await pg.wait_for_timeout(150)
      await goto(); key=hsh+(('/'+tab) if tab else '')+(('/'+sub) if sub else ''); cur['k']=key; await note(key)
      n=await pg.evaluate("[...document.querySelectorAll('#main [data-a]')].filter(e=>e.offsetParent).length")
      for i in range(min(n,30)):
        await goto()
        info=await pg.evaluate("i=>{const L=[...document.querySelectorAll('#main [data-a]')].filter(e=>e.offsetParent);const e=L[i];if(!e)return null;return [e.dataset.a,(e.textContent||'').trim().slice(0,30)]}", i)
        if not info or info[0] in SKIP: continue
        cur['k']=f"{key} :: {info[0]}"
        try:
          await pg.evaluate("i=>{const L=[...document.querySelectorAll('#main [data-a]')].filter(e=>e.offsetParent);L[i].click()}", i); await pg.wait_for_timeout(160)
          await note(cur['k'])
          # one level into an opened panel
          m=await pg.evaluate("[...document.querySelectorAll('#layer [data-a]')].filter(e=>e.offsetParent).length")
          for j in range(min(m,6)):
            a=await pg.evaluate("j=>{const L=[...document.querySelectorAll('#layer [data-a]')].filter(e=>e.offsetParent);const e=L[j]; if(!e||['close','del','ddel','signout'].includes(e.dataset.a)) return null; e.click(); return e.dataset.a}", j)
            if a: await pg.wait_for_timeout(120); await note(cur['k']+' > '+a)
          total+=1
        except Exception as ex: errs.append((cur['k'],'click:'+str(ex)[:100]))
    # global surfaces: search, notifications, assistant, every form with the first record
    extras = {
      'search': "HA.search && HA.search('a')",
      'notifications': "document.querySelector('[data-a=notif],[data-a=bell]')?.click()",
      'forms': "['client','lead','project','task','appt','visit','invoice','expense','milestone','member'].forEach(f=>{try{const D=HA.db(); const rec={client:D.contacts[0],lead:D.leads[0],project:D.projects[0],task:D.tasks[0],appt:D.appts[0],visit:D.visits[0],invoice:D.invoices[0],expense:D.expenses[0],milestone:D.milestones[0],member:D.team[1]}[f]; HA.F[f](rec); HA.close(true);}catch(e){}})",
    }
    for k,js in extras.items():
      cur['k']=k
      try: await pg.evaluate(js); await pg.wait_for_timeout(300); await note(k)
      except Exception as ex: errs.append((k,str(ex)[:120]))
    for q in ['what is overdue','show leads','brief me','who is busy','invoices','tell me about '+await pg.evaluate("HA.db().projects[0].name.slice(0,12)"), await pg.evaluate("HA.db().contacts[0].name.slice(0,10)")]:
      cur['k']='assistant: '+q
      try:
        await pg.evaluate("q=>{ if (HA.assistant && HA.assistant.ask) HA.assistant.ask(q); else if (HA.ask) HA.ask(q); }", q); await pg.wait_for_timeout(300); await note(cur['k'])
      except Exception as ex: errs.append((cur['k'],str(ex)[:120]))
    h=await hits()
    print('MODE',MODE,'clicked',total,'| fields that EXECUTED:',len(h))
    ctx=await pg.evaluate('window.__ctx||{}')
    for k,v in sorted(h.items()): print('  XSS', k, '| first seen at:', seen.get(k,'?'), '\n     ', ctx.get(k,'')[:260])
    print('dialogs',dialogs[:5]); print('page errors',len(errs)); [print('  ',e) for e in errs[:15]]
    await b.close()
asyncio.run(main())
