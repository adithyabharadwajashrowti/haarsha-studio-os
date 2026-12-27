#!/bin/bash
source /tmp/pgt/roles5.sh
t() { local name="$1" expect="$2"; shift 2; local out; out=$(as "$@" 2>&1); if echo "$out" | grep -qE -- "$expect"; then echo "PASS  $name"; else echo "FAIL  $name  => got: ${out:0:200}"; fi; }
# deletes of core records

t "junior delete leaves the project (count 1)" "1" 2 "delete from public.records where collection='projects' and id='p1'; select count(*) from public.records where collection='projects' and id='p1';"
t "principal can delete a project (count 0)"  "^0" 1 "delete from public.records where collection='projects' and id='p1'; select count(*) from public.records where collection='projects' and id='p1';"
t "senior cannot delete a client (count 1)"   "1" 6 "delete from public.records where collection='contacts' and id='c-rao'; select count(*) from public.records where collection='contacts' and id='c-rao';"
t "junior can still delete a task they edit"   "^0" 2 "insert into public.records(collection,id,data) values ('tasks','tx','{\"id\":\"tx\"}'); delete from public.records where collection='tasks' and id='tx'; select count(*) from public.records where collection='tasks' and id='tx';"
# pipeline visibility
t "junior cannot read leads (0)"               "^0" 2 "select count(*) from public.records where collection='leads';"
t "senior can read leads (1)"                  "^1" 6 "select count(*) from public.records where collection='leads';"
t "accounts can read leads (1)"                "^1" 3 "select count(*) from public.records where collection='leads';"
t "junior cannot write a lead"                 "row-level security|violates" 2 "insert into public.records(collection,id,data) values ('leads','l9','{\"id\":\"l9\"}');"
t "inspector cannot read leads (0)"            "^0" 4 "select count(*) from public.records where collection='leads';"
# activity history
t "junior can add activity"                    "^1" 2 "insert into public.records(collection,id,data) values ('activity','ac9','{\"id\":\"ac9\",\"t\":\"x\"}'); select count(*) from public.records where id='ac9';"
t "junior cannot edit activity (unchanged)"    "Created" 2 "update public.records set data='{\"id\":\"ac1\",\"t\":\"Forged\"}' where collection='activity' and id='ac1'; select data->>'t' from public.records where id='ac1';"
t "junior cannot delete activity (1)"          "^1" 2 "delete from public.records where collection='activity' and id='ac1'; select count(*) from public.records where id='ac1';"
# collection, id and size bounds
t "reserved collection refused"                "records_collection_known" 2 "insert into public.records(collection,id,data) values ('__proto__','x','{}');"
t "collection named me refused"                "records_collection_known" 2 "insert into public.records(collection,id,data) values ('me','x','{}');"
t "id with HTML refused"                       "records_id_safe" 2 "insert into public.records(collection,id,data) values ('tasks','x\"><img src=x onerror=alert(1)>','{}');"
t "record over 1 MB refused"                   "records_size_cap" 2 "insert into public.records(collection,id,data) values ('tasks','big', jsonb_build_object('id','big','desc',repeat('a',1100000)));"
# project team
t "junior cannot add self to another project"  "can change the team" 2 "update public.records set data=jsonb_set(data,'{team}','[\"tm-j\"]') where collection='projects' and id='p2';"
t "junior on the team can change it"           "^UPDATE 1|^1" 2 "update public.records set data=jsonb_set(data,'{team}','[\"tm-j\",\"tm-s\"]') where collection='projects' and id='p1'; select count(*) from public.records where id='p1' and data->'team' ? 'tm-s';"
t "senior can change any project team"         "^1" 6 "update public.records set data=jsonb_set(data,'{team}','[\"tm-s\"]') where collection='projects' and id='p2'; select count(*) from public.records where id='p2' and data->'team' ? 'tm-s';"
t "junior can still edit other project fields" "^1" 2 "update public.records set data=jsonb_set(data,'{name}','\"Two b\"') where collection='projects' and id='p2'; select count(*) from public.records where id='p2' and data->>'name'='Two b';"
# sign-in list
t "admin cannot make someone principal"        "Only the principal" 7 "update public.members set role='Principal Architect' where email='jr@s.in';"
t "admin cannot change the principal"          "Only the principal" 7 "update public.members set active=false where email='boss@s.in';"
t "admin cannot change own role"               "cannot change your own" 7 "update public.members set role='Principal Architect' where email='adm@s.in';"
t "admin can add a junior"                     "^1" 7 "insert into public.members(email,role,team_id,active,name) values ('new@s.in','Junior Architect','tm-new',true,'N'); select count(*) from public.members where email='new@s.in';"
t "principal can make an admin"                "^1" 1 "update public.members set role='Studio Administrator' where email='sr@s.in'; select count(*) from public.members where email='sr@s.in' and role='Studio Administrator';"
t "principal cannot switch self off"           "cannot change your own" 1 "update public.members set active=false where email='boss@s.in';"
t "junior cannot touch the sign-in list (0)"   "^0" 2 "update public.members set role='Principal Architect' where email='jr@s.in'; select count(*) from public.members where email='jr@s.in' and role='Principal Architect';"

# existing rules still hold
t "fees still hidden from junior (0)"          "^0" 2 "select count(*) from public.records where collection='projfees';"
t "anon still reads nothing"                   "permission denied" anon "select count(*) from public.records;"

