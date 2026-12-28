#!/bin/bash
# PC agent resilience tests (pwsh, -Simulate). Run from the repository root.
# The agent only sends to https://<ref>.supabase.co; for these tests a copy is made that may also send to the local
# stand-in at http://127.0.0.1:8977. The shipped agent.ps1 is not changed.
set -u; export POWERSHELL_TELEMETRY_OPTOUT=1
ROOT=$(pwd); W=$(mktemp -d); PASS=0; FAIL=0
ok() { echo "PASS  $1"; PASS=$((PASS+1)); }; no() { echo "FAIL  $1"; FAIL=$((FAIL+1)); }
sed "s#'^https://\[a-z0-9-\]+\\\\.supabase\\\\.co/?\$'#'^(https://[a-z0-9-]+\\\\.supabase\\\\.co|http://127\\\\.0\\\\.0\\\\.1:8977)/?\$'#" pc-agent/agent.ps1 > $W/agent.ps1
grep -q '127\\.0\\.0\\.1:8977' $W/agent.ps1 || { echo "could not make the test copy"; exit 1; }
echo ok > $W/mode; python3 tests/security/agent/fake_pc_report.py $W 8977 & SRV=$!; trap "kill $SRV 2>/dev/null; rm -rf $W" EXIT; sleep 1
TOK=sos_abcdefghijklmnopqrstuvwxyz012345
cfg() { printf '%s' "$1" > $W/cfg.json; }
GOOD='{"supabaseUrl":"http://127.0.0.1:8977","supabaseAnonKey":"eyJhbGciOiJIUzI1NiJ9.test.key","deviceToken":"'$TOK'","intervalSeconds":10}'
run() { rm -rf $W/data; mkdir -p $W/data; : > $W/requests.jsonl; timeout ${2:-120} pwsh -NoProfile -File $W/agent.ps1 -ConfigPath $W/cfg.json -DataDir $W/data -Simulate -Ticks ${1:-8} >$W/out.txt 2>&1; echo $?; }
log() { cat $W/data/agent.log 2>/dev/null; }

cfg "$GOOD"; echo ok > $W/mode; rc=$(run 8)
[ "$rc" = 0 ] && grep -q '"p_token":"'$TOK'"' $W/requests.jsonl && ok "normal run sends the day ($(wc -l < $W/requests.jsonl) uploads)" || no "normal run (rc $rc)"

rm -f $W/cfg.json; rc=$(run 4); [ "$rc" = 2 ] && ok "missing settings file: stops cleanly with code 2, no crash dialog" || no "missing settings rc=$rc"
cfg '{not json'; rc=$(run 4); [ "$rc" = 2 ] && ok "corrupt settings file: stops cleanly with code 2" || no "corrupt settings rc=$rc"
cfg '[1,2,3]'; rc=$(run 4); [ "$rc" = 2 ] && ok "settings file that is a list: stops cleanly" || no "list settings rc=$rc"

cfg '{"supabaseUrl":"http://evil.example.com","supabaseAnonKey":"eyJhbGciOiJIUzI1NiJ9.test.key","deviceToken":"'$TOK'"}'; rc=$(run 8)
[ "$rc" = 0 ] && [ ! -s $W/requests.jsonl ] && log | grep -q 'Not sending' && ok "non-HTTPS / non-Supabase address: nothing sent, keeps recording" || no "bad url rc=$rc"
cfg '{"supabaseUrl":"http://127.0.0.1:8977","supabaseAnonKey":"eyJhbGciOiJIUzI1NiJ9.test.key","deviceToken":"x\" ; rm -rf / ; \""}'; rc=$(run 8)
[ "$rc" = 0 ] && [ ! -s $W/requests.jsonl ] && ok "malformed device token: never sent" || no "bad token rc=$rc"
cfg '{"supabaseUrl":"http://127.0.0.1:8977","supabaseAnonKey":"k.k.k.kkkkkkkkkkkkkkkkkkkk","deviceToken":"'$TOK'","intervalSeconds":"abc","idleMinutes":-5,"uploadMinutes":99999,"extraSites":[{"match":"(a+)+$","label":"Evil"},{"match":"[unclosed","label":"Bad"},{"match":null}],"extraApps":[{"process":null},"junk"]}'
rc=$(run 8); [ "$rc" = 0 ] && log | grep -q "Ignoring site pattern '\[unclosed'" && ok "junk numbers, bad and slow site patterns, junk app entries: ignored, agent runs" || no "junk settings rc=$rc $(tail -3 $W/out.txt)"

cfg "$GOOD"; echo 500 > $W/mode; rc=$(run 12)
[ "$rc" = 0 ] && log | grep -q 'failed (will retry)' && [ -f $W/data/day-$(date +%F).json ] && ok "server error 500: logged, data kept on the PC, agent keeps running" || no "500 rc=$rc"
echo garbage > $W/mode; rc=$(run 8); [ "$rc" = 0 ] && ok "unreadable reply from the server: agent keeps running" || no "garbage rc=$rc"
echo hang > $W/mode; t0=$(date +%s); rc=$(run 4 150); t=$(( $(date +%s) - t0 ))
[ "$rc" = 0 ] && log | grep -qi 'timed out\|timeout\|canceled' && ok "server never answers: request gives up (20 s limit), agent continues (${t}s)" || no "hang rc=$rc t=$t $(log | tail -2)"

# corrupt and hostile local files
cfg "$GOOD"; echo ok > $W/mode; rm -rf $W/data; mkdir -p $W/data; D=$(date +%F); Y=$(date -d yesterday +%F); O=$(date -d '20 days ago' +%F)
printf '{garbage' > $W/data/day-$D.json
printf '{"first":"08:30","last":"99:99<script>","sent":false,"seconds":{"__proto__":600,"constructor":600,"Revit":"lots","AutoCAD":999999999,"<img src=x>":600}}' > $W/data/day-$Y.json
printf '{"first":"09:00","last":"18:00","sent":false,"seconds":{"Excel":600}}' > $W/data/day-$O.json
printf '{}' > "$W/data/day-..-evil.json"
: > $W/requests.jsonl
timeout 120 pwsh -NoProfile -File $W/agent.ps1 -ConfigPath $W/cfg.json -DataDir $W/data -Simulate -Ticks 8 >$W/out.txt 2>&1; rc=$?
python3 - "$W" "$Y" "$O" <<'PY' && ok "corrupt today file, hostile yesterday file, 20-day-old unsent file, odd file name: handled" || no "local files rc=$rc"
import json, sys
W, Y, O = sys.argv[1:]
reqs = [json.loads(l) for l in open(W + '/requests.jsonl') if l.strip()]
y = [r for r in reqs if r['p_day'] == Y]; assert y, 'yesterday not sent'
apps = y[-1]['p_apps']; first = y[-1]['p_first']
assert '__proto__' not in apps and 'constructor' not in apps, apps
assert not any('<' in k for k in apps), apps
assert all(isinstance(v, int) and 0 < v <= 1440 for v in apps.values()) and sum(apps.values()) <= 1440, apps
assert first == "08:30" and y[-1]["p_last"] == "08:30", (first, y[-1]["p_last"])
assert not [r for r in reqs if r['p_day'] == O], 'too-old day was sent'
assert all(len(r['p_day']) == 10 for r in reqs)
PY
grep -q "too old to report" $W/data/agent.log && ok "a day too old for the database is marked once, not retried for ever" || no "old day message"
[ ! -f $W/data/day-$D.json.tmp ] && ok "day files are saved via a temporary file (none left behind)" || no "tmp left"

echo refuse-day > $W/mode; printf '{"first":"09:00","last":"18:00","sent":false,"seconds":{"Excel":600}}' > $W/data/day-$Y.json
timeout 120 pwsh -NoProfile -File $W/agent.ps1 -ConfigPath $W/cfg.json -DataDir $W/data -Simulate -Ticks 8 >$W/out.txt 2>&1
grep -q '"sentAt": *"refused"' $W/data/day-$Y.json && ok "a day the database refuses is not retried for ever" || no "refused day $(cat $W/data/day-$Y.json)"

# pass 4: no token in the config-error note, old outbox.log removed, test switches refused in the installed folder
NOTE=$(pwsh -NoProfile -Command '[IO.Path]::GetTempPath()')/StudioOS-pc-agent-config-error.txt
printf '{"deviceToken":"%s", broken' "$TOK" > $W/cfg.json; rm -f "$NOTE"; rc=$(run 4)
[ "$rc" = 2 ] && [ -f "$NOTE" ] && ! grep -q "$TOK" "$NOTE" && ok "corrupt settings: the error note never quotes the device token" || no "token in note rc=$rc $(cat "$NOTE" 2>/dev/null)"
cfg "$GOOD"; rm -rf $W/data; mkdir -p $W/data; echo '{"p_token":"'$TOK'"}' > $W/data/outbox.log
timeout 120 pwsh -NoProfile -File $W/agent.ps1 -ConfigPath $W/cfg.json -DataDir $W/data -Simulate -Ticks 2 >/dev/null 2>&1
[ ! -f $W/data/outbox.log ] && ok "a leftover outbox.log from version 1.0 (which could hold the token) is deleted" || no "outbox.log kept"
INST=$(pwsh -NoProfile -Command "[Environment]::GetFolderPath('CommonApplicationData')")/StudioOS/pc-agent
mkdir -p "$INST" && cp $W/agent.ps1 "$INST/agent.ps1"
timeout 60 pwsh -NoProfile -File "$INST/agent.ps1" -Simulate -Ticks 2 >/dev/null 2>&1; rc=$?
rm -rf "$(dirname "$INST")"
[ "$rc" = 3 ] && ok "the installed copy refuses the test switches (-Simulate, -Ticks)" || no "installed copy rc=$rc"
grep -q -- '-File `"$dest\\agent.ps1`"' pc-agent/install.ps1 && ! grep -qiE 'Argument .*(Simulate|Ticks|DataDir|ConfigPath)' pc-agent/install.ps1 && ok "the startup task the installer creates passes no test switches" || no "task arguments"
! grep -qE "^param\(\[string\]\\\$Token" pc-agent/install.ps1 && ! grep -q -- '-Token' pc-agent/install.ps1 && ok "the installer takes no token on its command line" || no "installer token param"
grep -q 'GetFolderPath(.CommonApplicationData.)' pc-agent/install.ps1 && ! grep -q 'env:ProgramData' pc-agent/install.ps1 pc-agent/uninstall.ps1 pc-agent/check.ps1 && ok "install, check and uninstall use Windows' own ProgramData path, not the environment variable" || no "ProgramData path"
grep -qE '^"%SystemRoot%\\System32\\WindowsPowerShell' pc-agent/install.cmd pc-agent/check.cmd pc-agent/uninstall.cmd && [ $(cat pc-agent/*.cmd | grep -c '^powershell ') = 0 ] && ok "the .cmd launchers name PowerShell by full path (no copy in the folder can be picked up)" || no "cmd paths"

echo "$PASS passed, $FAIL failed"; [ $FAIL = 0 ]
