#!/bin/bash
# Runs the Studio OS test suites and prints one line per suite. From the repository root: bash tests/run_all.sh [db|browser|edge|all]
# Needs: the local Postgres copy (sbt7, built by tests/local_db/setup.sh) for the db suites; the demo copy on :8765 and the live-mode copy on :8766
# (with the Supabase stand-in) for the browser suites; Deno for the edge suite. Nothing here touches the live project.
cd "$(dirname "$0")/.." || exit 1
what=${1:-all}; failed=0
line() { printf '%-28s %s\n' "$1" "$2"; }
run_db() {
  if ! su postgres -c "psql -d sbt7 -Atc 'select 1'" >/dev/null 2>&1; then
    echo "The local database copy is not running. Build it (or rebuild it) first:  bash tests/local_db/setup.sh"
    echo 'If it was built before and only stopped:  su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pgdata -l /tmp/pg.log start"'
    failed=1; return
  fi
  for t in db_chat db_chat_link db_calls db_push db_meeting db_practice db_breakin db_ctrack db_pass4; do
    out=$(bash tests/security/$t.sh 2>&1); p=$(grep -c '^PASS' <<<"$out"); f=$(grep -c '^FAIL' <<<"$out")
    line "$t" "$p passed, $f failed"; [ "$f" = 0 ] || failed=1
  done
}
run_browser() {
  for t in practice_flow practice2_flow practice_fuzz meeting_flow harsha_rest consultants_flow app_security app_password_reset \
           dashboard_signout session_expiry network_resilience exports_and_keys inspector_outbox website_brief website_enquiry; do
    out=$(timeout 600 python3 tests/security/$t.py 2>&1 | grep -v 'HTTP/1.1'); last=$(tail -1 <<<"$out")
    line "$t" "${last:-no result}"; grep -q ' 0 failed' <<<"$last" || failed=1
  done
}
run_edge() { out=$(timeout 600 python3 tests/security/edge/edge_functions.py 2>&1); line edge_functions "$(tail -1 <<<"$out")"; grep -q ' 0 failed' <<<"$(tail -1 <<<"$out")" || failed=1; }
case $what in db) run_db ;; browser) run_browser ;; edge) run_edge ;; *) run_db; run_browser; run_edge ;; esac
exit $failed
