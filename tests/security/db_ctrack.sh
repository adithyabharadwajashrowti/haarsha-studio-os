#!/bin/bash
# Migration 0013 (consultant tracker): who may keep the tracker, and that acceptance is recorded by the system.
# Local copy (SBDB, default sbt7); every test in a transaction that is rolled back.
# 1 principal, 15 project lead (tm-pa), 2 junior on the team (tm-j), 8 marketing (not on the project), 13 BIM (studio reviewer of STR).
cd "$(dirname "$0")"; . ./db_roles_helper.sh; export SBDB=${SBDB:-sbt7}
ok() { if echo "$2" | grep -q -- "$3"; then echo "PASS  $1"; else echo "FAIL  $1   [$2]"; fi; }
FX="reset role; set local session_replication_role = replica;
insert into public.records(collection,id,data) values ('projects','pct','{\"id\":\"pct\",\"name\":\"Pradeep Reddy house\",\"team\":[\"tm-j\",\"tm-bim\"],\"projLead\":\"tm-pa\",\"cons\":{\"on\":true,\"disc\":[\"STR\",\"SUR\"],\"firms\":{\"STR\":{\"firm\":\"SK Structures\",\"reviewer\":\"tm-bim\"}}}}'),
  ('ctrack','ct:pct:STR-03','{\"id\":\"ct:pct:STR-03\",\"pid\":\"pct\",\"del\":\"STR-03\",\"status\":\"Accepted\",\"accBy\":\"tm-pa\",\"accAt\":\"2026-12-30\"}') on conflict do nothing;
set local session_replication_role = origin; set local role authenticated;"
row() { echo "insert into public.records(collection,id,data) values ('ctrack','${1:-ct:pct:STR-02}','{\"id\":\"${1:-ct:pct:STR-02}\",\"pid\":\"pct\",\"del\":\"${2:-STR-02}\",\"status\":\"${3:-Planned}\"${4}}') on conflict (collection,id) do update set data = excluded.data;"; }
ok 'someone on the project team adds a tracker entry' "$(as 2 "$FX $(row) select count(*) from public.records where id='ct:pct:STR-02';")" '^1'
ok 'staff not on the project cannot' "$(as 8 "$FX $(row)")" 'Only the project team'
ok 'an entry is named after its project and deliverable' "$(as 2 "$FX $(row ct:pct:other STR-02)")" 'named after its project'
ok '…and only known statuses' "$(as 2 "$FX $(row ct:pct:STR-02 STR-02 Done)")" 'Unknown status'
ok 'a junior cannot accept a submission' "$(as 2 "$FX $(row ct:pct:STR-02 STR-02 Accepted ',"accBy":"tm-j"')")" 'reviewer or the project lead'
ok 'the package reviewer named for STR can' "$(as 13 "$FX $(row ct:pct:STR-02 STR-02 Accepted ',"accBy":"tm-bim"') select data->>'accBy' from public.records where id='ct:pct:STR-02';")" 'tm-bim'
ok '…but not for another package (SUR)' "$(as 13 "$FX $(row ct:pct:SUR-01 SUR-01 Accepted ',"accBy":"tm-bim"')")" 'reviewer or the project lead'
ok 'the project lead accepts in their own name' "$(as 15 "$FX $(row ct:pct:SUR-01 SUR-01 Accepted ',"accBy":"tm-pa"') select count(*) from public.records where id='ct:pct:SUR-01';")" '^1'
ok '…never in someone else'"'"'s' "$(as 15 "$FX $(row ct:pct:SUR-01 SUR-01 Accepted ',"accBy":"tm-b"')")" 'recorded by the system'
ok 'an acceptance record cannot be rewritten' "$(as 15 "$FX update public.records set data = jsonb_set(data, '{accAt}', '\"2026-01-01\"') where id='ct:pct:STR-03';")" 'cannot be changed'
ok '…but the submission can be reopened (sent back to revise)' "$(as 15 "$FX update public.records set data = (data - 'accBy' - 'accAt') || '{\"status\":\"Revise\",\"resub\":\"2027-01-10\"}' where id='ct:pct:STR-03'; select data->>'status' from public.records where id='ct:pct:STR-03';")" 'Revise'
ok 'only the principal deletes an entry (others mark it N/A)' "$(as 15 "$FX delete from public.records where id='ct:pct:STR-03';")" 'Mark it N/A'
ok '…the principal can' "$(as 1 "$FX delete from public.records where id='ct:pct:STR-03'; select count(*) from public.records where id='ct:pct:STR-03';")" '^0'
ok 'someone with no team record at all cannot accept either' "$(as 5 "$FX $(row ct:pct:SUR-01 SUR-01 Accepted ',"accBy":null')")" 'Only the project team\|reviewer or the project lead\|recorded by the system'
ok 'an entry for a project that does not exist is refused' "$(as 1 "$FX insert into public.records(collection,id,data) values ('ctrack','ct:nope:STR-01','{\"id\":\"ct:nope:STR-01\",\"pid\":\"nope\",\"del\":\"STR-01\",\"status\":\"Planned\"}');")" 'No such project'
