#!/bin/bash
# Pass 4 database checks on the local copy (sbt7) with 0008 applied: AI-job isolation and pinned search paths.
# Uses tests/security/db_roles_helper.sh's "as" (user 1 = principal, 4 = Site Inspector, 2 = Junior Architect).
SBDB=sbt7; . "$(dirname "$0")/db_roles_helper.sh"
P=0; F=0; ok() { echo "PASS  $1"; P=$((P+1)); }; no() { echo "FAIL  $1   ($2)"; F=$((F+1)); }
q() { su postgres -c "psql -d sbt7 -Atq -c \"$1\""; }
q "insert into public.si_jobs (id, kind, ref, pid, status, by_email) values (900001, 'inspection', 'i9', 'p1', 'done', 'insp@s.in'), (900002, 'document', 'd1', 'p1', 'failed', 'boss@s.in') on conflict do nothing" >/dev/null
r=$(as 4 "select string_agg(id::text, ',' order by id) from public.si_jobs where id >= 900001"); [ "$(echo $r)" = "900001" ] && ok "Site Inspector sees only the AI job they started" || no "inspector jobs" "$r"
r=$(as 2 "select count(*) from public.si_jobs where id >= 900001"); [ "$(echo $r)" = "2" ] && ok "studio staff still see every AI job (the dashboard's progress check)" || no "staff jobs" "$r"
r=$(as anon "select count(*) from public.si_jobs"); echo "$r" | grep -qi "denied\|^ *0 *$" && ok "signed-out visitor sees no AI jobs" || no "anon jobs" "$r"
r=$(as 4 "insert into public.si_jobs (id, kind, ref, pid, status, by_email) values (900003, 'x', 'x', 'p1', 'done', 'insp@s.in')"); echo "$r" | grep -qi "denied\|violates" && ok "nobody signed in can create AI jobs directly" || no "insert job" "$r"
q "delete from public.si_jobs where id >= 900001" >/dev/null
r=$(q "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and not ('search_path=public, pg_temp' = any(coalesce(p.proconfig, '{}')))")
[ "$r" = "0" ] && ok "every SECURITY DEFINER function pins search_path = public, pg_temp" || no "definer search_path" "$r left"
r=$(q "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute') and p.proname <> 'pc_report'")
[ "$r" = "0" ] && ok "no SECURITY DEFINER function is callable signed out except pc_report" || no "anon definer" "$r"
r=$(q "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity")
[ "$r" = "0" ] && ok "row-level security is on for every table" || no "rls off" "$r"
r=$(q "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and (has_table_privilege('anon', c.oid, 'truncate') or has_table_privilege('authenticated', c.oid, 'truncate') or has_table_privilege('anon', c.oid, 'references,trigger'))")
[ "$r" = "0" ] && ok "no truncate, trigger or references rights for signed-in or signed-out users" || no "extra rights" "$r"
echo "$P passed, $F failed"; [ $F = 0 ]
