#!/bin/bash
# Break-in tests on a local copy with 0008 applied. Users: 1 principal, 2 junior, 3 accounts, 4 inspector (tm-i), 6 senior, 7 admin, 8 marketing, 9 drafting.
source /tmp/pgt/roles7.sh
t() { local name="$1" expect="$2"; shift 2; local out; out=$(as "$@" 2>&1); if echo "$out" | grep -qE -- "$expect"; then echo "PASS  $name"; else echo "FAIL  $name  => got: ${out:0:180}"; fi; }
own() { su postgres -c "psql -d sbt7 -Atq" <<<"$1" 2>&1 | tr '\n' ' '; }
# --- cross-role reads
t "junior cannot read invoices"        "^0" 2 "select count(*) from public.records where collection='invoices';"
t "junior cannot read expenses"        "^0" 2 "select count(*) from public.records where collection='expenses';"
t "junior cannot read PC usage"        "^0" 2 "select count(*) from public.records where collection='pcusage';"
t "accounts can read invoices"         "^[1-9]" 3 "select count(*) from public.records where collection='invoices';"
t "drafting cannot read leads"         "^0" 9 "select count(*) from public.records where collection='leads';"
t "marketing can read leads"           "^1" 8 "select count(*) from public.records where collection='leads';"
t "marketing cannot read invoices"     "^0" 8 "select count(*) from public.records where collection='invoices';"
t "inspector reads only own inspection" "^1" 4 "select count(*) from public.records where collection='siinsp';"
t "inspector cannot read documents"    "^0" 4 "select count(*) from public.records where collection='docs';"
t "junior cannot read the audit log"   "^0" 2 "select count(*) from public.audit_log;"
t "junior cannot read import batches"  "^0" 2 "select count(*) from public.import_batches;"
t "junior cannot read the backup copy" "permission denied" 2 "select count(*) from backup.snap_20261223_records;"
t "public cannot read members"         "permission denied" anon "select count(*) from public.members;"
# --- cross-role writes and deletes
t "junior cannot create an invoice"    "row-level security" 2 "insert into public.records(collection,id,data) values ('invoices','ix','{\"id\":\"ix\"}');"
t "marketing cannot change an invoice (0 rows)" "^UPDATE 0|^$|^ *$" 8 "update public.records set data='{\"id\":\"i9\",\"x\":1}' where collection='invoices' and id='i9';"
t "inspector cannot reassign another's inspection (0 rows)" "^0" 4 "update public.records set data=jsonb_set(data,'{inspector}','\"tm-i\"') where collection='siinsp' and id='si2'; select count(*) from public.records where id='si2' and data->>'inspector'='tm-i';"
t "inspector cannot hand own inspection to someone else" "row-level security" 4 "update public.records set data=jsonb_set(data,'{inspector}','\"tm-x\"') where collection='siinsp' and id='si1';"
t "junior cannot write PC usage"       "row-level security" 2 "insert into public.records(collection,id,data) values ('pcusage','pux','{\"id\":\"pux\"}');"
t "junior cannot add a member"         "row-level security|Only the principal" 2 "insert into public.members(email,role,team_id,active,name) values ('x@s.in','Principal Architect','tm-x',true,'X');"
t "junior cannot write the audit log"  "permission denied" 2 "insert into public.audit_log(at) values (now());"
t "junior cannot record an import batch" "row-level security|permission denied" 2 "insert into public.import_batches(id,status) values ('b1','loaded');"
t "junior cannot delete an expense (finance only)" "^1" 2 "delete from public.records where collection='expenses' and id='e9'; reset role; select count(*) from public.records where id='e9';"
t "unconfirmed admin email has no rights" "^0" 5 "select count(*) from public.records;"
# --- RPCs and helper functions
t "public cannot call on_project_team"   "permission denied" anon "select public.on_project_team('p1');"
t "public cannot call can_read_doc_file" "permission denied" anon "select public.can_read_doc_file('docs/x/R0-a.pdf');"
t "public cannot call members_audit"     "permission denied" anon "select public.members_audit();"
t "forged PC report with a wrong token refused" "Unknown device|invalid|token" anon "select public.pc_report('not-a-real-token','u','2026-12-28','09:00','18:00','{}'::jsonb,'agent');"
t "PC report with an empty token refused" "Unknown device|invalid|token" anon "select public.pc_report('','u','2026-12-28','09:00','18:00','{}'::jsonb,'agent');"
# --- storage
t "junior can upload a PDF document"  "^INSERT 0 1|^1" 2 "insert into storage.objects(bucket_id,name,owner_id) values ('studio-docs','docs/d1/R0-plan.pdf','00000000-0000-0000-0000-000000000002'); select count(*) from storage.objects where name='docs/d1/R0-plan.pdf';"
t "HTML upload refused by storage rule" "row-level security" 2 "insert into storage.objects(bucket_id,name,owner_id) values ('studio-docs','docs/d1/R0-page.html','00000000-0000-0000-0000-000000000002');"
t "SVG upload refused by storage rule"  "row-level security" 2 "insert into storage.objects(bucket_id,name,owner_id) values ('studio-docs','docs/d1/R0-logo.SVG','00000000-0000-0000-0000-000000000002');"
t "script upload refused"               "row-level security" 2 "insert into storage.objects(bucket_id,name,owner_id) values ('studio-docs','docs/d1/R0-x.js','00000000-0000-0000-0000-000000000002');"
t "path with .. refused"                "row-level security" 2 "insert into storage.objects(bucket_id,name,owner_id) values ('studio-docs','docs/../R0-a.pdf','00000000-0000-0000-0000-000000000002');"
t "upload outside docs/ refused"        "row-level security" 2 "insert into storage.objects(bucket_id,name,owner_id) values ('studio-docs','other/a.pdf','00000000-0000-0000-0000-000000000002');"
t "app-style renamed HTML (.html.txt) accepted" "^1" 2 "insert into storage.objects(bucket_id,name,owner_id) values ('studio-docs','docs/d1/R0-page.html.txt','00000000-0000-0000-0000-000000000002'); select count(*) from storage.objects where name='docs/d1/R0-page.html.txt';"
t "rename own upload to .html refused"  "row-level security" 2 "insert into storage.objects(bucket_id,name,owner_id) values ('studio-docs','docs/d1/R0-ok.pdf','00000000-0000-0000-0000-000000000002'); update storage.objects set name='docs/d1/R0-ok.html' where name='docs/d1/R0-ok.pdf';"
t "inspector cannot upload documents"   "row-level security" 4 "insert into storage.objects(bucket_id,name,owner_id) values ('studio-docs','docs/d1/R0-a.pdf','00000000-0000-0000-0000-000000000004');"
t "inspector evidence photo accepted"   "^1" 4 "insert into storage.objects(bucket_id,name,owner_id) values ('site-evidence','sites/p1/a.jpg','00000000-0000-0000-0000-000000000004'); select count(*) from storage.objects where name='sites/p1/a.jpg';"
t "inspector evidence HTML refused"     "row-level security" 4 "insert into storage.objects(bucket_id,name,owner_id) values ('site-evidence','sites/p1/a.html','00000000-0000-0000-0000-000000000004');"
t "junior cannot delete stored files"   "^1" 2 "reset role; insert into storage.objects(bucket_id,name,owner_id) values ('studio-docs','docs/d1/R0-keep.pdf','00000000-0000-0000-0000-000000000006'); set local role authenticated; delete from storage.objects where name='docs/d1/R0-keep.pdf'; reset role; select count(*) from storage.objects where name='docs/d1/R0-keep.pdf';"
r=$(own "select array_to_string(allowed_mime_types,',') from storage.buckets where id='studio-docs'")
echo "$r" | grep -q "application/pdf" && ! echo "$r" | grep -qE "text/html|svg|javascript" && echo "PASS  documents bucket allows PDF and refuses HTML, SVG, scripts by type" || echo "FAIL  bucket types: $r"
t "id __proto__ refused"                 "records_id_not_reserved" 2 "insert into public.records(collection,id,data) values ('projects','__proto__','{\"id\":\"__proto__\"}');"
t "id constructor refused"               "records_id_not_reserved" 2 "insert into public.records(collection,id,data) values ('tasks','constructor','{}');"
t "unknown settings key refused"         "records_meta_known" 1 "insert into public.records(collection,id,data) values ('meta','projects','{}');"
