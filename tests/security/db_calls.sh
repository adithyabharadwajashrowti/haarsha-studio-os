#!/bin/bash
# Migration 0015 (calls, forwarded and starred messages). Local copy (SBDB, default sbt7), every test in a transaction that is rolled back.
# Studio: 1 principal (tm-b), 15 project architect and lead of the project (tm-pa), 2 junior on its team (tm-j),
# 8 marketing, not on the project (tm-mkt). Outside: 41 contractor in the project chat, 43 contractor in no chat.
cd "$(dirname "$0")"; . ./db_roles_helper.sh; export SBDB=${SBDB:-sbt7}
ok() { if echo "$2" | grep -q -- "$3"; then echo "PASS  $1"; else echo "FAIL  $1   [$2]"; fi; }
no() { if echo "$2" | grep -q -- "$3"; then echo "FAIL  $1   [$2]"; else echo "PASS  $1"; fi; }
U() { printf '00000000-0000-0000-0000-%012d' "$1"; }
CL=cccccccc-0000-0000-0000-00000000000a; DM=cccccccc-0000-0000-0000-00000000000b; A1=dddddddd-0000-0000-0000-000000000001; A2=dddddddd-0000-0000-0000-000000000002
FX="reset role; set local session_replication_role = replica;
insert into public.records(collection,id,data) values
  ('projects','plink','{\"id\":\"plink\",\"name\":\"Sandeep Reddy residence\",\"team\":[\"tm-j\"],\"projLead\":\"tm-pa\"}'),
  ('projects','pother','{\"id\":\"pother\",\"name\":\"Other project\",\"team\":[]}'),
  ('sitechecks','sc1','{\"id\":\"sc1\",\"pid\":\"plink\",\"no\":\"INT-07\",\"title\":\"Living room panelling\",\"rev\":\"R01\",\"k\":1,\"t\":\"Wall surface ready\",\"status\":\"Waiting\",\"photos\":[]}'),
  ('sitechecks','sc2','{\"id\":\"sc2\",\"pid\":\"plink\",\"no\":\"INT-07\",\"title\":\"Living room panelling\",\"rev\":\"R01\",\"k\":2,\"t\":\"Battens levelled\",\"status\":\"Approved\",\"photos\":[]}'),
  ('sitechecks','sc3','{\"id\":\"sc3\",\"pid\":\"pother\",\"no\":\"ELE-01\",\"title\":\"Points\",\"rev\":\"R00\",\"k\":1,\"t\":\"Conduits\",\"status\":\"Waiting\",\"photos\":[]}')
  on conflict do nothing;
insert into public.chat_profiles(id, display_name, kind, team_id, company) values ('$(U 1)','Harsha','studio','tm-b',''), ('$(U 15)','Priya','studio','tm-pa',''),
  ('$(U 2)','Kiran','studio','tm-j',''), ('$(U 8)','Meera','studio','tm-mkt',''), ('$(U 41)','Ravi','contractor',null,'Ravi Interiors'), ('$(U 43)','Outsider','contractor',null,'');
insert into public.chat_conversations(id, kind, project_id, title, created_by) values ('$CL','project','plink','Sandeep Reddy residence','$(U 15)');
insert into public.chat_members(conversation_id, user_id, role) values ('$CL','$(U 15)','admin'), ('$CL','$(U 41)','member');
insert into public.chat_conversations(id, kind, title, direct_key, created_by) values ('$DM','direct',null,'$(U 15):$(U 41)','$(U 15)');
insert into public.chat_members(conversation_id, user_id, role) values ('$DM','$(U 15)','member'), ('$DM','$(U 41)','member');
set local session_replication_role = origin; set local role authenticated;"
att() { echo "insert into public.chat_attachments(id, conversation_id, uploader_id, path, mime, bytes, name) values ('$1','$CL','$2','conv/$CL/$1.${3:-jpg}','${4:-image/jpeg}',1000,'${5:-photo.jpg}');"; }
cp() { local a=$2; [ "$a" = null ] || a="'$a'"; echo "insert into public.chat_messages(conversation_id, sender_id, client_id, kind, body, meta, attachment_id) values ('$CL','$(U 41)',gen_random_uuid(),'checkpoint','done','{\"sitecheck_id\":\"$1\"}',$a);"; }


SW() { printf "reset role; set local role authenticated; select set_config('request.jwt.claim.sub','%s',true); select set_config('request.jwt.claims','{\\\"sub\\\":\\\"%s\\\"}',true);" "$(U $1)" "$(U $1)"; }
START="do \$\$ begin perform public.chat_start_call('$CL', false); end \$\$;"
CALL="(select id from public.chat_calls where conversation_id='$CL' order by started_at desc limit 1)"
NOTE="(select m.meta from public.chat_messages m where m.kind='call' and m.conversation_id='$CL' order by seq desc limit 1)"
# calls
ok 'someone in the chat starts a voice call: the chat gets a ringing call line' "$(as 41 "$FX $START select $NOTE ->> 'status', $NOTE ->> 'video';")" 'ringing|false'
ok '…and the caller is on the call' "$(as 41 "$FX $START select count(*) from public.chat_call_joins where call_id=$CALL and left_at is null;")" '^1'
ok 'someone not in the chat cannot call it' "$(as 43 "$FX select public.chat_start_call('$CL', true);")" 'Only people in this chat can call'
ok '…or join a call in it' "$(as 41 "$FX $START create temp table t as select $CALL id; grant select on t to authenticated; $(SW 43) select public.chat_join_call((select id from t));")" 'Only people in this chat can join'
ok '…or see that a call is happening' "$(as 41 "$FX $START $(SW 43) select count(*) from public.chat_calls;")" '^0'
ok 'pressing call while a call is going joins that call instead of starting another' "$(as 41 "$FX $START $(SW 15) do \$\$ begin perform public.chat_start_call('$CL', true); end \$\$; select count(*) from public.chat_calls where conversation_id='$CL';")" '^1'
ok 'answering marks the call live' "$(as 41 "$FX $START $(SW 15) do \$\$ begin perform public.chat_join_call($CALL); end \$\$; select $NOTE ->> 'status';")" '^live'
ok 'when everyone hangs up the call ends, with its length' "$(as 41 "$FX $START $(SW 15) do \$\$ begin perform public.chat_join_call($CALL); perform public.chat_leave_call($CALL); end \$\$; $(SW 41) do \$\$ begin perform public.chat_leave_call($CALL); end \$\$; select $NOTE ->> 'status', $NOTE ? 'seconds', (select end_reason from public.chat_calls where id=$CALL);")" 'ended|t|ended'
ok 'the caller hanging up before anyone answers: a missed call' "$(as 41 "$FX $START do \$\$ begin perform public.chat_leave_call($CALL); end \$\$; select $NOTE ->> 'status';")" '^missed'
ok 'a 1:1 call declined by the other person ends as declined' "$(as 41 "$FX do \$\$ begin perform public.chat_start_call('$DM', true); end \$\$; $(SW 15) do \$\$ begin perform public.chat_leave_call((select id from public.chat_calls where conversation_id='$DM'), true); end \$\$; select end_reason from public.chat_calls where conversation_id='$DM';")" '^declined'
ok 'an ended call cannot be joined' "$(as 41 "$FX $START do \$\$ begin perform public.chat_leave_call($CALL); end \$\$; select public.chat_join_call($CALL);")" 'This call has ended'
ok 'a blocked person cannot call you 1:1' "$(as 41 "$FX reset role; insert into public.chat_blocks(blocker_id, blocked_id) values ('$(U 15)','$(U 41)'); set local role authenticated; select public.chat_start_call('$DM', false);")" 'cannot call this person'
ok 'nobody can write a call line by hand' "$(as 41 "$FX insert into public.chat_messages(conversation_id, sender_id, client_id, kind, meta) values ('$CL','$(U 41)',gen_random_uuid(),'call','{\"status\":\"ended\",\"seconds\":600}');")" 'Calls are started with the call button'
ok 'nobody can change a call line afterwards' "$(as 41 "$FX $START update public.chat_messages set meta='{\"status\":\"ended\"}' where kind='call';")" 'permission denied\|Only the text can be edited'
ok 'nobody can end someone else'"'"'s record of a call by writing to it' "$(as 41 "$FX $START update public.chat_calls set ended_at=now();")" 'permission denied'
# forwarded messages
ok 'a forwarded message keeps its "Forwarded" mark' "$(as 41 "$FX insert into public.chat_messages(conversation_id, sender_id, client_id, kind, body, meta) values ('$CL','$(U 41)',gen_random_uuid(),'text','see this','{\"forwarded\":true}'); select 'M:'||meta::text from public.chat_messages where body='see this';")" 'M:{"forwarded": true}'
ok '…and nothing else the app sends in meta is kept' "$(as 41 "$FX insert into public.chat_messages(conversation_id, sender_id, client_id, kind, body, meta) values ('$CL','$(U 41)',gen_random_uuid(),'text','see this','{\"forwarded\":true,\"from\":\"Harsha\"}'); select 'M:'||meta::text from public.chat_messages where body='see this';")" 'M:{"forwarded": true} *$'
ok 'an ordinary message has no mark' "$(as 41 "$FX insert into public.chat_messages(conversation_id, sender_id, client_id, kind, body, meta) values ('$CL','$(U 41)',gen_random_uuid(),'text','plain','{\"x\":1}'); select 'M:'||meta::text from public.chat_messages where body='plain';")" 'M:{} *$'
ok 'a drawing share keeps its own details (not affected)' "$(as 15 "$FX reset role; insert into public.chat_attachments(id, conversation_id, uploader_id, path, mime, bytes, name) values ('$A1','$CL','$(U 15)','conv/$CL/$A1.pdf','application/pdf',1000,'A-101.pdf'); set local role authenticated; insert into public.chat_messages(conversation_id, sender_id, client_id, kind, meta, attachment_id) values ('$CL','$(U 15)',gen_random_uuid(),'drawing','{\"no\":\"A-101\",\"rev\":\"R02\",\"forwarded\":true}','$A1'); select meta ->> 'no', meta ? 'forwarded' from public.chat_messages where kind='drawing';")" 'A-101|f'
# starred messages
M1=eeeeeeee-0000-0000-0000-000000000001
MSG="insert into public.chat_messages(id, conversation_id, sender_id, client_id, kind, body) values ('$M1','$CL','$(U 15)',gen_random_uuid(),'text','keep this');"
ok 'someone in the chat stars a message' "$(as 41 "$FX reset role; $MSG set local role authenticated; insert into public.chat_stars(message_id) select id from public.chat_messages where body='keep this'; select count(*) from public.chat_stars;")" '^1'
ok 'stars are private: another person sees none of them' "$(as 41 "$FX reset role; $MSG insert into public.chat_stars(user_id, message_id) select '$(U 15)', id from public.chat_messages where body='keep this'; set local role authenticated; select count(*) from public.chat_stars;")" '^0'
ok 'someone not in the chat cannot star its messages' "$(as 43 "$FX reset role; $MSG set local role authenticated; insert into public.chat_stars(message_id) values ('$M1');")" 'row-level security\|violates'
ok 'nobody can star in someone else'"'"'s name' "$(as 41 "$FX reset role; $MSG set local role authenticated; insert into public.chat_stars(user_id, message_id) select '$(U 15)', id from public.chat_messages where body='keep this';")" 'permission denied'
