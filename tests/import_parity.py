import asyncio, json, base64, math
from playwright.async_api import async_playwright
PY=json.load(open('/tmp/imptest/py.json'))
JS=open('/home/claude/haarsha-studio-os/docs/importer.js').read()
def norm(x):
    if isinstance(x, float) and x.is_integer(): return int(x)
    if isinstance(x, dict): return {k: norm(v) for k, v in x.items()}
    if isinstance(x, list): return [norm(v) for v in x]
    return x
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(); await pg.goto('http://localhost:8765/manifest-test-missing.html')
        await pg.evaluate("window.HA={}"); await pg.add_script_tag(content=JS)
        bad=0
        for f, py in PY.items():
            b64=base64.b64encode(open('/tmp/imptest/'+f,'rb').read()).decode()
            js=await pg.evaluate("""async ([b64,today])=>{const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)); const book=await HA.importer.readXlsx(new File([bytes],'x.xlsx')); const r=await HA.importer.build(book,today); return {R:r.R,errors:r.errors,warnings:r.warnings}}""", [b64, py['today']])
            a, c = norm(py['R']), norm(js['R'])
            diffs=[]
            for col in sorted(set(a)|set(c)):
                for i in sorted(set(a.get(col,{}))|set(c.get(col,{}))):
                    x, y = a.get(col,{}).get(i), c.get(col,{}).get(i)
                    if x != y:
                        if x is None or y is None: diffs.append(f'{col}/{i}: only in {"app" if x is None else "python"}')
                        else: diffs.append(f'{col}/{i}: ' + '; '.join(f'{k}: py={x.get(k)!r} app={y.get(k)!r}' for k in sorted(set(x)|set(y)) if x.get(k)!=y.get(k)))
            for kind in ('errors','warnings'):
                if py[kind]!=js[kind]:
                    for m in sorted(set(py[kind])^set(js[kind])): diffs.append(f'{kind}: {"python" if m in py[kind] else "app"} only: {m}')
                    if sorted(py[kind])==sorted(js[kind]): diffs.append(f'{kind}: same messages, different order')
            n=sum(len(v) for v in a.values())
            print(f"{f}: {n} records, {len(py['errors'])} errors, {len(py['warnings'])} warnings -> {'IDENTICAL' if not diffs else str(len(diffs))+' differences'}")
            for d in diffs[:12]: print('   ', d)
            bad+=len(diffs)
        await b.close(); print('TOTAL DIFFERENCES', bad)
asyncio.run(main())
