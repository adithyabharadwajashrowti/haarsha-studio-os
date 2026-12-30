#!/bin/bash
# Migration 0010 (meeting with Harsha, 30 Dec): enquiry brief and ad tag, locked package handovers, Intern, no SketchUp.
# Runs on the local copy (SBDB, default sbt7) in transactions that are always rolled back.
cd "$(dirname "$0")"; . ./db_roles_helper.sh; export SBDB=${SBDB:-sbt7}
ok() { if echo "$2" | grep -q "$3"; then echo "PASS  $1"; else echo "FAIL  $1   [$2]"; fi; }
uid() { su postgres -c "psql -d $SBDB -Atc \"select right(u.id::text,12)::bigint from auth.users u where u.email='$1'\""; }
PA=$(uid pa@s.in); B=$(uid boss@s.in); ADM=$(uid adm@s.in)
ENQ="insert into public.enquiries(name,phone,email,project_type,location,budget,source,brief,src_tag,consent) values ('Test Person','+91 98765 00001','t@example.com','Architecture · Residential · Independent house','South Bengaluru (within the city)','₹2 crore','Ad: ig-jp','{\"need\":\"Architecture\",\"sector\":\"Residential\",\"kind\":\"Independent house\",\"budget_min\":20000000,\"region\":\"In Bengaluru\",\"zone\":\"South\",\"src\":\"ig-jp\"}','ig-jp',true);"
ok 'website (anon) can send an enquiry with the brief' "$(as anon "$ENQ select 'sent';")" 'sent'
ok '…it becomes a lead titled by type and area, with the brief' "$(as anon "$ENQ reset role; select data->>'title', data->'brief'->>'zone' from records where collection='leads' order by updated_at desc limit 1;")" 'Residential · Independent house in South Bengaluru|South'
ok '…and a contact with the budget, category and Instagram as source' "$(as anon "$ENQ reset role; select data->>'budget', data->>'ptype', data->>'source' from records where collection='contacts' order by updated_at desc limit 1;")" '20000000|Residential|Instagram'
ok 'an unsafe ad tag is refused' "$(as anon "insert into public.enquiries(name,phone,consent,src_tag) values ('Bad','+91 98765 00002',true,'x\" onmouseover=1');")" 'src_tag_check'
ok 'a brief that is not an object is refused' "$(as anon "insert into public.enquiries(name,phone,consent,brief) values ('Bad','+91 98765 00003',true,'\"text\"');")" 'brief_check'
ok 'an oversized brief is refused' "$(as anon "insert into public.enquiries(name,phone,consent,brief) values ('Bad','+91 98765 00004',true,jsonb_build_object('x', repeat('a', 5000)));")" 'brief_check'
ok 'the website still cannot read enquiries' "$(as anon "select count(*) from public.enquiries;")" 'permission denied\|^0'
P="reset role; insert into public.records(collection,id,data) values ('projects','pz1','{\"id\":\"pz1\",\"name\":\"Z\",\"team\":[\"tm-pa\"],\"pkgs\":[{\"id\":\"pk1\",\"name\":\"Package 1\",\"handover\":{\"date\":\"2026-12-30\",\"by\":\"tm-b\",\"to\":\"Client\",\"via\":\"Email\",\"list\":[{\"no\":\"A-1\"}]}},{\"id\":\"pk2\",\"name\":\"Package 2\"}]}'); set local role authenticated;"
ok 'a package handover cannot be changed (project architect)' "$(as $PA "$P update public.records set data = jsonb_set(data, '{pkgs,0,handover,date}', '\"2027-01-05\"') where id='pz1';")" 'permanent record'
ok '…or removed, even by the principal' "$(as $B "$P update public.records set data = jsonb_set(data, '{pkgs}', '[]') where id='pz1';")" 'permanent record'
ok '…or dropped with the whole package list (admin)' "$(as $ADM "$P update public.records set data = data - 'pkgs' where id='pz1';")" 'permanent record'
ok '…while other packages and project fields still change normally' "$(as $PA "$P update public.records set data = jsonb_set(data, '{name}', '\"Z2\"') where id='pz1'; update public.records set data = jsonb_set(data, '{pkgs,1,handover}', '{\"date\":\"2026-12-31\"}') where id='pz1'; select 'edited';")" 'edited'
ok 'Intern is an allowed role, with a junior architect tier' "$(as $B "reset role; select public.role_tier('Intern'); insert into public.members(email, name, role, team_id, active) values ('intern-x@s.in','Intern X','Intern','tm-int',true); select 'added';")" 'Junior Architect.*added'
ok 'an unknown role is still refused' "$(as $B "reset role; insert into public.members(email, name, role, team_id, active) values ('x2@s.in','X Two','Chief Everything','tm-x2',true);")" 'members_role_check'
ok 'SketchUp files are refused by the storage name check' "$(as $B "reset role; select public.safe_file_name('docs/p1/model.skp'), public.safe_file_name('docs/p1/plan.pdf'), public.safe_file_name('docs/p1/model.SKB');")" 'f|t|f'
ok 'storage no longer lists the SketchUp type' "$(as $B "reset role; select count(*) from storage.buckets where id='studio-docs' and 'application/vnd.sketchup.skp' = any(allowed_mime_types);")" '^0'
ok 'new functions are not callable by the website or signed-in users' "$(as anon "select public.project_pkg_guard();")" 'permission denied'
