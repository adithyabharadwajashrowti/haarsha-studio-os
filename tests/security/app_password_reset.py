# The chat app's "Forgot password" email opens the Studio OS page. A client (not on the studio team) who sets a new
# password there is told to go back to the app, and is signed out of the page; a team member goes on into Studio OS.
# Needs the live-mode copy on http://localhost:8766.
import asyncio, os, sys
from playwright.async_api import async_playwright
MOCK = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mock_supabase.js')).read()
R = []
def check(n, c, info=''): c = bool(c); R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))
TEAM = [{'email': 'a@s.in', 'team_id': 'tm-a', 'role': 'Studio Administrator', 'name': 'A', 'active': True}]

async def run(b, email):
    ctx = await b.new_context(); await ctx.add_init_script(MOCK); pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200])); E = pg.evaluate
    await pg.goto('http://localhost:8766/index.html'); await pg.wait_for_timeout(300)
    st = {'records': [], 'members': TEAM, 'import_batches': [], 'session': {'user': {'id': 'x', 'email': email}}}
    await E("s=>{localStorage.clear();localStorage.setItem('ha-install-dismissed',1);localStorage.setItem('__mock',JSON.stringify(s))}", st)
    await pg.goto('http://localhost:8766/index.html?reset=1#access_token=x&type=recovery'); await pg.wait_for_timeout(2500)
    shown = await pg.locator('#np1').count()
    await pg.fill('#np1', 'new-password-123'); await pg.fill('#np2', 'new-password-123'); await pg.click('#nform button[type=submit]'); await pg.wait_for_timeout(2500)
    out = (await pg.inner_text('body'), await E("!!JSON.parse(localStorage.getItem('__mock')).session"), shown, errs)
    await ctx.close(); return out

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        text, still, shown, errs = await run(b, 'client@example.com')
        check('reset link: the page asks for a new password', shown == 1)
        check('a client who is not on the team is told the password is saved and to go back to the app', 'Your new password is saved' in text and 'Haarsha app' in text and "isn't on the studio's team list" not in text, text[:300])
        check('…and is signed out of the page', not still)
        check('…no page errors', not errs, errs)
        text, still, shown, errs = await run(b, 'a@s.in')
        check('a team member who resets goes on into Studio OS as before', 'Your new password is saved' not in text and still and "isn't on the studio's team list" not in text, text[:300])
        check('…no page errors', not errs, errs)
        await b.close()
asyncio.run(main()); print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
