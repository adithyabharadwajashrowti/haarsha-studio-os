import asyncio, glob, os
from playwright.async_api import async_playwright
ROOT='/home/claude/haarsha-studio-os/docs/www'
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(); ctx=await b.new_context(); pg=await ctx.new_page()
    csp=[]; errs=[]; posted=[]
    pg.on('console', lambda m: csp.append((pg.url, m.text[:160])) if 'Content Security Policy' in m.text or 'Refused' in m.text else None)
    pg.on('pageerror', lambda e: errs.append((pg.url, str(e)[:160])))
    async def handle(route):
      posted.append(route.request.post_data); await route.fulfill(status=201, body='')
    await pg.route('https://ryfivuxwpicyznyfgjka.supabase.co/**', handle)
    pages=sorted(glob.glob(ROOT+'/**/*.html', recursive=True))
    for f in pages:
      rel=os.path.relpath(f, ROOT); await pg.goto('http://localhost:8765/www/'+rel); await pg.wait_for_timeout(250)
    print('pages loaded', len(pages))
    # the enquiry form, end to end
    await pg.goto('http://localhost:8765/www/contact/index.html?type=Home&ref=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E'); await pg.wait_for_timeout(300)
    msg=await pg.input_value('textarea[name=message]') if await pg.locator('textarea[name=message]').count() else ''
    for _ in range(20):
        if await pg.is_visible('input[name=name]'): break
        if await pg.is_visible('#brief input'): await pg.fill('#brief input', 'Mysuru'); await pg.click('#brief .actions .btn:not(.ghost)'); continue
        await pg.locator('#brief .bopt').first.click(); await pg.wait_for_timeout(30)
    await pg.fill('input[name=name]','Priya <b>Test</b>'); await pg.fill('input[name=phone]','+91 98450 11122'); await pg.fill('input[name=email]','priya@example.com'); await pg.check('input[name=consent]')
    await pg.click('button[type=submit]'); await pg.wait_for_timeout(800)
    done=await pg.inner_text('.done') if await pg.locator('.done').count() else ''
    imgs=await pg.evaluate("document.querySelectorAll('.done img').length")
    print('message prefilled as text:', repr(msg[:70])); print('enquiry sent to the database:', len(posted)==1, '| confirmation:', done[:110].replace('\n',' '), '| injected elements:', imgs)
    print('CSP violations', csp[:6]); print('page errors', errs[:6]); await b.close()
asyncio.run(main())
