# Stand-in for Supabase's /rest/v1/rpc/pc_report. Mode is read from a file before each request:
# ok | 500 | hang | refuse-day | garbage. Every request body is appended to requests.jsonl.
import http.server, json, sys, time, os
D = sys.argv[1]; PORT = int(sys.argv[2])
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0); body = self.rfile.read(n)
        with open(os.path.join(D, 'requests.jsonl'), 'ab') as f: f.write(body + b'\n')
        mode = open(os.path.join(D, 'mode')).read().strip()
        if mode == 'hang': time.sleep(40); return
        if mode == '500': self.send_response(500); self.end_headers(); self.wfile.write(b'{"message":"boom"}'); return
        if mode == 'refuse-day': self.send_response(400); self.end_headers(); self.wfile.write(b'{"message":"day out of range"}'); return
        if mode == 'garbage': self.send_response(200); self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(b'\x00\xff{not json'); return
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(b'{"ok":true}')
http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
