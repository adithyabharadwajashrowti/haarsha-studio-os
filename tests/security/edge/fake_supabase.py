# Fake Supabase for edge-function tests: auth users by token, members, records, si_jobs counts. Logs every request.
import json, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
USERS={'Bearer good':{'id':'u1','email':'pa@s.in','email_confirmed_at':'2026-01-01T00:00:00Z'},
       'Bearer insp':{'id':'u2','email':'in@s.in','email_confirmed_at':'2026-01-01T00:00:00Z'},
       'Bearer unconf':{'id':'u3','email':'un@s.in','email_confirmed_at':None},
       'Bearer nomember':{'id':'u4','email':'no@s.in','email_confirmed_at':'2026-01-01T00:00:00Z'}}
MEMBERS={'pa@s.in':{'email':'pa@s.in','role':'Principal Architect','team_id':'tm-p','active':True},'in@s.in':{'email':'in@s.in','role':'Site Inspector','team_id':'tm-i','active':True}}
# chat calls: u1 is in chat K1 and on call C1 (going); C2 has ended; C3 is in a chat u1 is not in; C4: u1 in the chat, not on the call
K1,K2='11111111-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000002'
C1,C2,C3,C4=('22222222-0000-0000-0000-00000000000%d'%i for i in (1,2,3,4))
CALLS={C1:{'id':C1,'conversation_id':K1,'video':True,'ended_at':None},C2:{'id':C2,'conversation_id':K1,'video':False,'ended_at':'2027-01-01T00:00:00Z'},
       C3:{'id':C3,'conversation_id':K2,'video':False,'ended_at':None},C4:{'id':C4,'conversation_id':K1,'video':False,'ended_at':None}}
CHAT_MEMBERS={(K1,'u1')}; CALL_JOINS={(C1,'u1')}
LOG=open('/tmp/edge/requests.log','a')
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def reply(self, code, body=None, headers=None):
        b=b'' if body is None else json.dumps(body).encode()
        self.send_response(code); self.send_header('Content-Type','application/json')
        for k,v in (headers or {}).items(): self.send_header(k,v)
        self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b)
    def handle_any(self):
        n=int(self.headers.get('Content-Length') or 0); body=self.rfile.read(n).decode() if n else ''
        LOG.write(json.dumps([self.command, self.path, body[:200]])+'\n'); LOG.flush()
        p=self.path; auth=self.headers.get('Authorization','')
        if p.startswith('/auth/v1/user'):
            u=USERS.get(auth); return self.reply(200,u) if u else self.reply(401,{'msg':'invalid JWT'})
        if p.startswith('/rest/v1/members'):
            import urllib.parse as up; q=up.parse_qs(up.urlparse(p).query); e=(q.get('email',['eq.'])[0])[3:]
            m=MEMBERS.get(e); obj='vnd.pgrst.object' in (self.headers.get('Accept') or '')
            if obj: return self.reply(200,m) if m else self.reply(406,{'code':'PGRST116','message':'no rows'})
            return self.reply(200,[m] if m else [])
        if p.startswith('/rest/v1/chat_'):
            import urllib.parse as up; q={k:v[0][3:] for k,v in up.parse_qs(up.urlparse(p).query).items() if v[0].startswith('eq.')}
            obj='vnd.pgrst.object' in (self.headers.get('Accept') or '')
            row=None
            if p.startswith('/rest/v1/chat_calls'): row=CALLS.get(q.get('id'))
            elif p.startswith('/rest/v1/chat_members'): row={'user_id':q.get('user_id')} if (q.get('conversation_id'),q.get('user_id')) in CHAT_MEMBERS else None
            elif p.startswith('/rest/v1/chat_call_joins'): row={'user_id':q.get('user_id')} if (q.get('call_id'),q.get('user_id')) in CALL_JOINS else None
            elif p.startswith('/rest/v1/chat_profiles'): row={'display_name':'Priya Rao','deleted_at':None} if q.get('id')=='u1' else None
            if obj: return self.reply(200,row) if row else self.reply(406,{'code':'PGRST116','message':'no rows'})
            return self.reply(200,[row] if row else [])
        if p.startswith('/rest/v1/si_jobs') and self.command=='HEAD': return self.reply(200,None,{'Content-Range':'*/0'})
        if p.startswith('/rest/v1/records'):
            obj='vnd.pgrst.object' in (self.headers.get('Accept') or '')
            return self.reply(406,{'code':'PGRST116','message':'no rows'}) if obj else self.reply(200,[])
        return self.reply(200,[])
    do_GET=do_POST=do_HEAD=do_PATCH=do_PUT=do_DELETE=handle_any
HTTPServer(('127.0.0.1',54321),H).serve_forever()
