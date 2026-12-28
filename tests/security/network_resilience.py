# Network failure tests: the real vendored supabase-js 2.119.2, wired through HA.netFetch (docs/net.js) exactly as the
# apps wire it, against a local stand-in server that can hang, fail, drop connections or reject the token.
# Run from the repository root: python3 tests/security/network_resilience.py
import http.server, json, threading, time, os, sys, socketserver, functools
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'docs')
PAGE_PORT, API_PORT = 8981, 8982
state = {'mode': 'ok', 'hits': [], 'fail_left': 0}

class Api(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def cors(self):
        self.send_header('Access-Control-Allow-Origin', '*'); self.send_header('Access-Control-Allow-Headers', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,HEAD,OPTIONS'); self.send_header('Access-Control-Expose-Headers', '*')
    def do_OPTIONS(self): self.send_response(204); self.cors(); self.end_headers()
    def reply(self, code, body, extra=None):
        b = json.dumps(body).encode(); self.send_response(code); self.cors(); self.send_header('Content-Type', 'application/json')
        for k, v in (extra or {}).items(): self.send_header(k, v)
        self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def handle_any(self):
        n = int(self.headers.get('Content-Length') or 0); body = self.rfile.read(n) if n else b''
        state['hits'].append((self.command, self.path.split('?')[0])); m = state['mode']
        if m == 'hang': time.sleep(8); return
        if m == 'drop': self.connection.close(); return
        if m == 'flaky' and state['fail_left'] > 0: state['fail_left'] -= 1; return self.reply(503, {'message': 'busy'}, {'Retry-After': '0'})
        if m == 'expired': return self.reply(401, {'code': 'PGRST301', 'message': 'JWT expired'})
        if m == 'junk': self.send_response(200); self.cors(); self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(b'{"oops'); return
        return self.reply(200, [{'collection': 'projects', 'id': 'p1', 'data': {'name': 'A'}}] if self.command == 'GET' else [])
    do_GET = do_POST = do_PATCH = do_DELETE = do_HEAD = handle_any

class TS(socketserver.ThreadingMixIn, http.server.HTTPServer): daemon_threads = True; allow_reuse_address = True
api = TS(('127.0.0.1', API_PORT), Api); threading.Thread(target=api.serve_forever, daemon=True).start()
pages = TS(('127.0.0.1', PAGE_PORT), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
threading.Thread(target=pages.serve_forever, daemon=True).start()

R = []
def check(name, cond, info=''):
    R.append(cond); print(('PASS  ' if cond else 'FAIL  ') + name + ('' if cond else f'   {info}'))

HARNESS = f'''<!doctype html><meta charset=utf-8><script src="/vendor/supabase-2.119.2.js"></script><script src="/net.js"></script>
<script>HA.netLimits.read = 1500; HA.netLimits.write = 1500; HA.netLimits.fn = 1500;
window.sb = supabase.createClient('http://127.0.0.1:{API_PORT}', 'anon-key-for-tests', {{ auth: {{ persistSession: false, autoRefreshToken: false }}, global: {{ fetch: (a, b) => HA.netFetch(a, b) }}, db: {{ retry: false }} }});
window.unhandled = 0; addEventListener('unhandledrejection', () => window.unhandled++);</script>'''
open(os.path.join(ROOT, '_net_test.html'), 'w').write(HARNESS)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(); pg = ctx.new_page(); pg.goto(f'http://127.0.0.1:{PAGE_PORT}/_net_test.html')
        q = "async () => { const t = performance.now(); const r = await sb.from('records').select('collection,id,data'); return { ms: performance.now() - t, data: r.data, err: r.error && (r.error.message || String(r.error)) } }"
        w = "async () => { const t = performance.now(); const r = await sb.from('records').upsert({ collection: 'projects', id: 'p1', data: {} }); return { ms: performance.now() - t, err: r.error && (r.error.message || String(r.error)) } }"
        def go(mode, js, fail=0):
            state.update(mode=mode, hits=[], fail_left=fail); return pg.evaluate(js)

        r = go('ok', q); check('normal read works through the network layer', r['data'] and r['data'][0]['id'] == 'p1', r)
        r = go('hang', q); gets = [h for h in state['hits'] if h[0] == 'GET']
        check('server never answers a read: gives up with an error, not a hang', r['err'] and r['ms'] < 1500 * 3 + 3000, r)
        check('…a stalled read is retried (3 tries) before giving up', len(gets) == 3, gets)
        r = go('hang', w); posts = [h for h in state['hits'] if h[0] == 'POST']
        check('server never answers a write: error after the time limit', r['err'] and r['ms'] < 4000, r)
        check('…a write that timed out is NOT repeated (no double saves)', len(posts) == 1, posts)
        r = go('flaky', q, fail=2); check('server busy (503) twice, then fine: read succeeds after backoff', r['data'] and not r['err'] and len(state['hits']) == 3, (r, state['hits']))
        r = go('flaky', w, fail=1); check('server busy on a write: error returned, write not repeated', r['err'] is not None and len(state['hits']) == 1, (r, state['hits']))
        r = go('drop', q); check('connection dropped mid-request: clean error', bool(r['err']), r)
        r = go('junk', q); check('reply that is not valid JSON: clean error, no crash', bool(r['err']) or r['data'] is None, r)
        r = go('expired', q); check('expired token (401 JWT expired): error passed to the app, not retried', r['err'] and 'JWT expired' in r['err'] and len(state['hits']) == 1, (r, state['hits']))
        ctx.set_offline(True); state.update(mode='ok', hits=[])
        r = pg.evaluate(q); check('device offline: fails at once without waiting for a timeout', r['err'] and r['ms'] < 500 and not state['hits'], r)
        ctx.set_offline(False)
        r = go('ok', q); check('back online: works again', r['data'] and not r['err'], r)
        r = go('hang', "async () => { const c = new AbortController(); setTimeout(() => c.abort(), 200); const t = performance.now(); try { await HA.netFetch('http://127.0.0.1:%d/x', { signal: c.signal }); return { ms: 0 } } catch (e) { return { ms: performance.now() - t, name: e.name } } }" % API_PORT)
        check("the caller's own cancel still works (not turned into retries)", r['name'] == 'AbortError' and r['ms'] < 1000, r)
        r = go('hang', "async () => { const { error } = await sb.storage.from('studio-docs').upload('docs/x/1-a.pdf', new Blob(['x']), { upsert: false }); return { net: HA.isNetErr(error), msg: error && error.message } }")
        check('a storage upload that timed out is recognised as "no connection" (kept and retried, not marked failed)', r['net'] is True, r)
        r = go('limit', "async () => ({ refusal: HA.isNetErr({ message: 'new row violates row-level security policy' }), mime: HA.isNetErr({ message: 'mime type text/html is not supported' }) })")
        check('…while a real refusal from the server is not mistaken for one', r['refusal'] is False and r['mime'] is False, r)
        check('no unhandled promise rejections in any case', pg.evaluate('window.unhandled') == 0)
        b.close()
finally:
    os.remove(os.path.join(ROOT, '_net_test.html')); api.shutdown(); pages.shutdown()
print(f'{sum(R)} passed, {len(R) - sum(R)} failed'); sys.exit(0 if all(R) else 1)
