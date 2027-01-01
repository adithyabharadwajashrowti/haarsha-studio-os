# Run from the repository root: python3 tests/security/edge/edge_functions.py
# Forged and malformed calls to both edge functions, run locally with Deno against the fake Supabase.
import subprocess, time, os, json, hmac, hashlib, urllib.request, urllib.error, signal
FN='/home/claude/haarsha-studio-os/supabase/functions'
res=[]
def ok(name, cond, got=''): res.append(('PASS' if cond else 'FAIL', name, '' if cond else str(got)[:200]))
def call(method, path='/', body=None, headers=None):
    data = body.encode() if isinstance(body,str) else body
    req=urllib.request.Request('http://127.0.0.1:8000'+path, data=data, method=method, headers=headers or {})
    try:
        r=urllib.request.urlopen(req, timeout=20); out=(r.status, r.read().decode(), dict(r.headers))
    except urllib.error.HTTPError as e: out=(e.code, e.read().decode(), dict(e.headers))
    BODIES.append(out[1]); return out
BODIES=[]
def start(fn, extra):
    env=dict(os.environ, SUPABASE_URL='http://127.0.0.1:54321', SUPABASE_ANON_KEY='anon', SUPABASE_SERVICE_ROLE_KEY='svc', **extra)
    env.pop('HTTPS_PROXY',None); env.pop('HTTP_PROXY',None); env['NO_PROXY']='127.0.0.1,localhost'
    p=subprocess.Popen(['deno','run','--allow-net','--allow-env','--allow-read', f'{FN}/{fn}/index.ts'], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, preexec_fn=os.setsid)
    for _ in range(120):
        try: urllib.request.urlopen('http://127.0.0.1:8000/', timeout=1)
        except urllib.error.HTTPError: return p
        except Exception: time.sleep(0.5)
    raise SystemExit('function did not start')
def stop(p): os.killpg(p.pid, signal.SIGTERM); p.wait()
def leaks(t): return any(x in t for x in ('at ', '.ts:', 'Error:', 'stack', 'postgres', 'PGRST', 'svc'))
stub=subprocess.Popen(['python3','tests/security/edge/fake_supabase.py']); time.sleep(1)
ORIGIN='https://adithyabharadwajashrowti.github.io'
try:
    # ---- site-analyze, AI key set
    p=start('site-analyze', {'ANTHROPIC_API_KEY':'test-key'})
    J={'Content-Type':'application/json'}
    s,b,h=call('GET'); ok('analyze: GET refused (405)', s==405, s)
    s,b,h=call('POST','/','{"kind":"inspection","id":"i1"}', {**J,'Origin':'https://evil.example','Authorization':'Bearer good'}); ok('analyze: call from another website refused (403), no CORS grant', s==403 and 'Access-Control-Allow-Origin' not in h, (s,h.get('Access-Control-Allow-Origin')))
    s,b,h=call('OPTIONS','/',None,{'Origin':ORIGIN}); ok('analyze: studio app origin gets CORS', h.get('Access-Control-Allow-Origin')==ORIGIN, h)
    s,b,h=call('POST','/','{"kind":"inspection","id":"i1"}', J); ok('analyze: no sign-in refused (401)', s==401, (s,b))
    s,b,h=call('POST','/','{"kind":"inspection","id":"i1"}', {**J,'Authorization':'Bearer forged.jwt.value'}); ok('analyze: forged token refused (401)', s==401, (s,b))
    s,b,h=call('POST','/','{"kind":"inspection","id":"i1"}', {**J,'Authorization':'Bearer unconf'}); ok('analyze: unconfirmed email refused (403)', s==403, (s,b))
    s,b,h=call('POST','/','{"kind":"inspection","id":"i1"}', {**J,'Authorization':'Bearer nomember'}); ok('analyze: not on the team refused (403)', s==403, (s,b))
    s,b,h=call('POST','/','{"kind":"inspection","id":"'+'x'*3000+'"}', {**J,'Authorization':'Bearer good'}); ok('analyze: oversized body refused (413)', s==413, (s,b))
    s,b,h=call('POST','/','{not json', {**J,'Authorization':'Bearer good'}); ok('analyze: bad JSON refused (400)', s==400, (s,b))
    for bad in ['{"kind":"rm -rf","id":"i1"}','{"kind":"inspection","id":"x\\"><img>"}','{"kind":"inspection","id":{"$ne":1}}','{"kind":["inspection"],"id":"i1"}','[]','null']:
        s,b,h=call('POST','/',bad, {**J,'Authorization':'Bearer good'}); ok(f'analyze: malformed payload refused (400): {bad[:30]}', s==400, (s,b))
    s,b,h=call('POST','/','{"kind":"inspection","id":"i-missing"}', {**J,'Authorization':'Bearer good'}); ok('analyze: unknown inspection 404, nothing started', s==404, (s,b))
    s,b,h=call('POST','/','{"kind":"drawing","id":"d1"}', {**J,'Authorization':'Bearer insp'}); ok('analyze: inspector cannot analyse drawings (403)', s==403, (s,b))
    bad=[x for x in BODIES if leaks(x)]
    ok(f'analyze: none of {len(BODIES)} replies leaks stack traces, file paths, database errors or keys', not bad, bad[:2])
    stop(p)
    # ---- site-analyze, AI key NOT set: fails closed before anything is recorded
    open('/tmp/edge/requests.log','w').close()
    p=start('site-analyze', {})
    s,b,h=call('POST','/','{"kind":"inspection","id":"i1"}', {**J,'Authorization':'Bearer good'})
    logged=[json.loads(l) for l in open('/tmp/edge/requests.log')]
    ok('analyze: AI not switched on -> 503, no database calls', s==503 and not logged, (s, logged[:3]))
    stop(p)
    # ---- chat-call-token: LiveKit not set up -> 503; set up -> tickets only for people on an active call in their chat
    import base64
    K1='11111111-0000-0000-0000-000000000001'; C1,C2,C3,C4=('22222222-0000-0000-0000-00000000000%d'%i for i in (1,2,3,4))
    BODIES.clear()
    p=start('chat-call-token', {})
    s,b,h=call('POST','/',json.dumps({'call_id':C1}), {**J,'Authorization':'Bearer good'}); ok('call ticket: calls not set up -> 503', s==503 and 'not set up' in b, (s,b))
    stop(p)
    SECRET='k'*40
    p=start('chat-call-token', {'LIVEKIT_URL':'wss://haarsha-test.livekit.cloud','LIVEKIT_API_KEY':'APItest','LIVEKIT_API_SECRET':SECRET})
    s,b,h=call('POST','/',json.dumps({'call_id':C1}), J); ok('call ticket: no sign-in refused (401)', s==401, (s,b))
    s,b,h=call('POST','/',json.dumps({'call_id':C1}), {**J,'Authorization':'Bearer forged.jwt.value'}); ok('call ticket: forged sign-in refused (401)', s==401, (s,b))
    for bad in ['{"call_id":"x"}','{"call_id":{"$ne":1}}','[]','{not json']:
        s,b,h=call('POST','/',bad, {**J,'Authorization':'Bearer good'}); ok(f'call ticket: malformed request refused (400): {bad[:20]}', s==400, (s,b))
    s,b,h=call('POST','/',json.dumps({'call_id':C2}), {**J,'Authorization':'Bearer good'}); ok('call ticket: an ended call gets none (410)', s==410, (s,b))
    s,b,h=call('POST','/',json.dumps({'call_id':C3}), {**J,'Authorization':'Bearer good'}); ok('call ticket: a call in a chat you are not in gets none (403)', s==403, (s,b))
    s,b,h=call('POST','/',json.dumps({'call_id':C4}), {**J,'Authorization':'Bearer good'}); ok('call ticket: not answered yet gets none (409)', s==409, (s,b))
    s,b,h=call('POST','/',json.dumps({'call_id':C1}), {**J,'Authorization':'Bearer good'})
    d=json.loads(b) if s==200 else {}
    tok=d.get('token','')
    def part(i): x=tok.split('.')[i]; return json.loads(base64.urlsafe_b64decode(x+'='*(-len(x)%4)))
    good_sig = tok.count('.')==2 and hmac.compare_digest(base64.urlsafe_b64encode(hmac.new(SECRET.encode(), '.'.join(tok.split('.')[:2]).encode(), hashlib.sha256).digest()).rstrip(b'=').decode(), tok.split('.')[2])
    ok('call ticket: someone on the call gets a ticket signed with the studio\'s LiveKit secret', s==200 and good_sig and d.get('url')=='wss://haarsha-test.livekit.cloud', (s,b[:200]))
    cl=part(1) if good_sig else {}
    ok('…for that call\'s room only, as themselves, for 2 hours', cl.get('iss')=='APItest' and cl.get('sub')=='u1' and cl.get('name')=='Priya Rao' and cl.get('video',{}).get('room')=='call-'+C1 and cl.get('video',{}).get('roomJoin') is True and 7100 < cl.get('exp',0)-cl.get('nbf',0) < 7300, cl)
    ok('…and cannot change room settings (no admin rights in the ticket)', not any(k in cl.get('video',{}) for k in ('roomAdmin','roomCreate','roomList','roomRecord')), cl)
    import re
    bad=[x for x in BODIES if re.search(r'\bat \S+:\d|\.ts:|Error:|stack|postgres|PGRST|svc', x)]   # "at <file>:<line>", not the word "chat"
    ok(f'call ticket: none of {len(BODIES)} replies leaks stack traces, paths, database errors or keys', not bad and not any(SECRET in x for x in BODIES), bad[:2])
    stop(p)
    # ---- whatsapp-webhook, secrets NOT set
    p=start('whatsapp-webhook', {})
    s,b,h=call('GET','/?hub.mode=subscribe&hub.verify_token=&hub.challenge=abc'); ok('whatsapp: empty verify token with none configured refused (403)', s==403, (s,b))
    s,b,h=call('POST','/','{"entry":[]}', J); ok('whatsapp: unsigned message refused when no app secret is set (401)', s==401, (s,b))
    stop(p)
    # ---- whatsapp-webhook, secrets set
    open('/tmp/edge/requests.log','w').close()
    SEC='app-secret-123'; p=start('whatsapp-webhook', {'WA_APP_SECRET':SEC,'WA_VERIFY_TOKEN':'vt-1'})
    sig=lambda raw: 'sha256='+hmac.new(SEC.encode(), raw.encode(), hashlib.sha256).hexdigest()
    s,b,h=call('GET','/?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc'); ok('whatsapp: wrong verify token refused (403)', s==403, (s,b))
    s,b,h=call('GET','/?hub.mode=subscribe&hub.verify_token=vt-1&hub.challenge=abc'); ok('whatsapp: right verify token echoes the challenge', s==200 and b=='abc', (s,b))
    raw='{"entry":[]}'
    s,b,h=call('POST','/',raw, J); ok('whatsapp: no signature refused (401)', s==401, (s,b))
    s,b,h=call('POST','/',raw, {**J,'x-hub-signature-256':'sha256='+'0'*64}); ok('whatsapp: wrong signature refused (401)', s==401, (s,b))
    s,b,h=call('POST','/',raw, {**J,'x-hub-signature-256':sig(raw+' ')}); ok('whatsapp: signature of a different body refused (401)', s==401, (s,b))
    for bad in ['{not json','[]','null','{"entry":"x"}','{"entry":[{"changes":"y"}]}','{"entry":[{"changes":[{"value":{"messages":[{"id":"\\"><x>","group_id":"g"},"junk",7]}}]}]}']:
        s,b,h=call('POST','/',bad, {**J,'x-hub-signature-256':sig(bad)}); ok(f'whatsapp: signed but malformed -> 4xx or ignored, never 500: {bad[:28]}', s in (200,400) and not leaks(b), (s,b))
    big='{"entry":[],"pad":"'+'a'*1_100_000+'"}'
    s,b,h=call('POST','/',big, {**J,'x-hub-signature-256':sig(big)}); ok('whatsapp: oversized body refused (413)', s==413, (s,b[:50]))
    s,b,h=call('PUT','/','{}', J); ok('whatsapp: other methods refused (405)', s==405, (s,b))
    writes=[l for l in (json.loads(x) for x in open('/tmp/edge/requests.log')) if l[0] in ('POST','PATCH','PUT','DELETE')]
    ok('whatsapp: no database writes from any refused or malformed call', not writes, writes[:3])
    stop(p)
finally:
    stub.terminate()
for r in res: print(*r)
print(sum(1 for r in res if r[0]=='PASS'),'passed,',sum(1 for r in res if r[0]=='FAIL'),'failed')
