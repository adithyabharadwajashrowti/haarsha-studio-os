# Website enquiry form end to end: saved, server error, connection that never answers (15 s limit), and hostile text.
# The form never stays on "Sending…", and when the studio database can't be reached it offers WhatsApp/email instead.
# Run from the repository root: python3 tests/security/website_enquiry.py
import functools, http.server, json, os, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'docs', 'www'); PORT = 8983
class TS(socketserver.ThreadingMixIn, http.server.HTTPServer): daemon_threads = True; allow_reuse_address = True
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = TS(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
R = []
def check(n, c, info=''): c = bool(c); R.append(c); print(('PASS  ' if c else 'FAIL  ') + n + ('' if c else f'   {info}'))
sent = []
with sync_playwright() as p:
    b = p.chromium.launch()
    def run(mode, name='Asha Rao'):
        hung = []; ctx = b.new_context(); pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        def handle(route):
            if route.request.method == 'OPTIONS': return route.fulfill(status=204, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST'})
            sent.append(json.loads(route.request.post_data or '{}'))
            if mode == 'ok': return route.fulfill(status=201, headers={'Access-Control-Allow-Origin': '*'}, body='')
            if mode == '500': return route.fulfill(status=500, headers={'Access-Control-Allow-Origin': '*'}, body='{"message":"boom"}')
            if mode == 'limit': return route.fulfill(status=400, headers={'Access-Control-Allow-Origin': '*'}, body='{"message":"Too many enquiries"}')
            hung.append(route)   # 'hang': never answer
        pg.route('**/rest/v1/enquiries*', handle)
        pg.goto(f'http://127.0.0.1:{PORT}/contact/'); pg.wait_for_timeout(400)
        for _ in range(20):                      # the brief: one click per question until the details step shows
            if pg.is_visible('[name=name]'): break
            if pg.is_visible('#brief input'): pg.fill('#brief input', 'Mysuru'); pg.click('#brief .actions .btn:not(.ghost)'); continue
            pg.locator('#brief .bopt').first.click(); pg.wait_for_timeout(30)
        pg.fill('[name=name]', name); pg.fill('[name=phone]', '98450 12345'); pg.fill('[name=email]', 'asha@example.com'); pg.locator('[name=consent]').check(force=True)
        t0 = time.time(); pg.locator('button[type=submit]').click()
        pg.wait_for_function("() => !document.querySelector('.done, [data-done]')?.hidden || document.querySelector('.donemsg')?.textContent", timeout=25000)
        pg.wait_for_timeout(300); took = time.time() - t0
        msg = pg.evaluate("document.querySelector('.donemsg')?.innerHTML || ''"); btn = pg.evaluate("document.querySelector('button[type=submit]').textContent")
        execd = pg.evaluate("window.__x === 1")
        for r in hung:
            try: r.abort()
            except Exception: pass
        pg.unroute_all(behavior='ignoreErrors'); ctx.close(); return msg, btn, took, errs, execd
    msg, btn, took, errs, _ = run('ok'); check('enquiry saved: thank-you message, button back to "Send enquiry"', 'We have your enquiry' in msg and btn == 'Send enquiry' and not errs, (msg[:80], btn, errs))
    check('…the saved enquiry has consent and the typed details', sent and sent[-1].get('consent') is True and sent[-1].get('name') == 'Asha Rao')
    msg, btn, took, errs, _ = run('500'); check('server error: offers WhatsApp and email instead, button usable again', 'Send on WhatsApp' in msg and 'mailto:' in msg and btn == 'Send enquiry', (msg[:80], btn))
    msg, btn, took, errs, _ = run('limit'); check('refused by the database limits: same WhatsApp/email fallback', 'Send on WhatsApp' in msg, msg[:80])
    msg, btn, took, errs, _ = run('hang'); check('connection never answers: gives up after about 15 s and offers the fallback (never stuck on "Sending…")', 'Send on WhatsApp' in msg and btn == 'Send enquiry' and 14 <= took <= 22, (round(took, 1), btn, msg[:60]))
    msg, btn, took, errs, execd = run('500', name='<img src=x onerror="window.__x=1">Ravi')
    check('hostile name: shown as text in the WhatsApp/email links, never run', not execd and '<img' not in msg.split('href')[0] and not errs, msg[:160])
    b.close()
srv.shutdown(); print(f'{sum(R)} passed, {len(R)-sum(R)} failed'); sys.exit(0 if all(R) else 1)
