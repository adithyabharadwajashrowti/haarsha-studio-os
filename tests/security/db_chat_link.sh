#!/bin/bash
# Migration 0012 (dashboard ↔ chat app). Local copy (SBDB, default sbt7), every test in a transaction that is rolled back.
# Studio: 1 principal (tm-b), 15 project architect and lead of the project (tm-pa), 2 junior on its team (tm-j),
# 8 marketing, not on the project (tm-mkt). Outside: 41 contractor in the project chat, 43 contractor in no chat.
cd "$(dirname "$0")"; . ./db_roles_helper.sh; export SBDB=${SBDB:-sbt7}
ok() { if echo "$2" | grep -q -- "$3"; then echo "PASS  $1"; else echo "FAIL  $1   [$2]"; fi; }
no() { if echo "$2" | grep -q -- "$3"; then echo "FAIL  $1   [$2]"; else echo "PASS  $1"; fi; }
U() { printf '00000000-0000-0000-0000-%012d' "$1"; }
CL=cccccccc-0000-0000-0000-00000000000a; A1=dddddddd-0000-0000-0000-000000000001; A2=dddddddd-0000-0000-0000-000000000002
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
set local session_replication_role = origin; set local role authenticated;"
att() { echo "insert into public.chat_attachments(id, conversation_id, uploader_id, path, mime, bytes, name) values ('$1','$CL','$2','conv/$CL/$1.${3:-jpg}','${4:-image/jpeg}',1000,'${5:-photo.jpg}');"; }
cp() { local a=$2; [ "$a" = null ] || a="'$a'"; echo "insert into public.chat_messages(conversation_id, sender_id, client_id, kind, body, meta, attachment_id) values ('$CL','$(U 41)',gen_random_uuid(),'checkpoint','done','{\"sitecheck_id\":\"$1\"}',$a);"; }

# joining the project chat from the dashboard
ok 'someone on the project team joins its chat (made on first use, named after the project)' "$(as 2 "$FX reset role; delete from public.chat_members where conversation_id='$CL'; delete from public.chat_conversations where id='$CL'; set local role authenticated; do \$\$ begin perform public.chat_join_project('plink'); end \$\$; select title from public.chat_conversations where project_id='plink';")" 'Sandeep Reddy residence'
ok '…as a member' "$(as 2 "$FX do \$\$ begin perform public.chat_join_project('plink'); end \$\$; select role from public.chat_members where conversation_id = public.chat_project_conv('plink') and user_id = auth.uid();")" '^member'
ok 'the project lead joins as an admin (can add and invite people)' "$(as 15 "$FX reset role; update public.chat_members set role='member' where user_id='$(U 15)'; set local role authenticated; do \$\$ begin perform public.chat_join_project('plink'); end \$\$; select role from public.chat_members where conversation_id = public.chat_project_conv('plink') and user_id = auth.uid();")" '^admin'
ok 'the principal joins any project chat as an admin' "$(as 1 "$FX do \$\$ begin perform public.chat_join_project('pother'); end \$\$; select role from public.chat_members where conversation_id = public.chat_project_conv('pother') and user_id = auth.uid();")" '^admin'
ok 'joining twice gives the same chat, not a second one' "$(as 2 "$FX do \$\$ begin perform public.chat_join_project('plink'); end \$\$; do \$\$ begin perform public.chat_join_project('plink'); end \$\$; select count(*) from public.chat_conversations where project_id='plink';")" '^1'
ok 'studio staff not on the project cannot join its chat' "$(as 8 "$FX select public.chat_join_project('plink');")" 'not on this project'
ok '…or even find it' "$(as 8 "$FX select coalesce(public.chat_project_conv('plink')::text, 'none');")" '^none'
ok 'the lead finds it' "$(as 15 "$FX select public.chat_project_conv('plink') = '$CL';")" '^t'
ok 'a contractor cannot join a project chat by itself' "$(as 41 "$FX select public.chat_join_project('pother');")" 'not on this project'
ok 'studio staff see the team'"'"'s chat profiles' "$(as 2 "$FX select count(*) from public.chat_team_profiles();")" '^4'
ok 'a contractor sees none of them this way' "$(as 41 "$FX select count(*) from public.chat_team_profiles();")" '^0'

# site checkpoints from the app
ok 'the contractor in the project chat sees its open checkpoints (not approved ones, not other projects)' "$(as 41 "$FX select string_agg(x ->> 'id', ',') from public.chat_site_checks('$CL') x;")" '^sc1 *$'
ok 'someone not in the chat sees none' "$(as 43 "$FX select count(*) from public.chat_site_checks('$CL');")" '^0'
ok 'a site photo against a checkpoint marks it received in Studio OS, with the photo listed' "$(as 41 "$FX $(att $A1 $(U 41)) $(cp sc1 $A1) reset role; select data ->> 'status', jsonb_array_length(data -> 'appPhotos'), data ->> 'sentByName' from public.records where id='sc1';")" 'Received|1|Ravi Interiors (Ravi)'
ok '…and the principal'"'"'s approval stays the studio'"'"'s to give' "$(as 41 "$FX $(att $A1 $(U 41)) $(cp sc1 $A1) reset role; select coalesce(data ->> 'revBy', 'none') from public.records where id='sc1';")" '^none'
ok 'a photo cannot be sent against a checkpoint of another project' "$(as 41 "$FX $(att $A1 $(U 41)) $(cp sc3 $A1)")" 'open checkpoint of this project'
ok '…or one already approved' "$(as 41 "$FX $(att $A1 $(U 41)) $(cp sc2 $A1)")" 'open checkpoint of this project'
ok '…or a made-up one' "$(as 41 "$FX $(att $A1 $(U 41)) $(cp nope $A1)")" 'open checkpoint of this project'
ok 'a checkpoint photo still needs the photo' "$(as 41 "$FX $(cp sc1 null)")" 'Attach a file'

# proof of drawing release
DW="reset role; $(att $A2 $(U 15) pdf application/pdf INT-07.pdf) insert into public.chat_messages(conversation_id, sender_id, client_id, kind, meta, attachment_id) values ('$CL','$(U 15)',gen_random_uuid(),'drawing','{\"drawing_id\":\"dw7\",\"no\":\"INT-07\",\"rev\":\"R01\",\"purpose\":\"GFC\"}','$A2');
 reset role; insert into public.chat_downloads(attachment_id, user_id, conversation_id, times) values ('$A2','$(U 41)','$CL',2); set local role authenticated;"
ok 'the lead sees each drawing sent to the chat and who opened it' "$(as 15 "$FX $DW select x ->> 'no', x ->> 'drawing_id', x -> 'opened' -> 0 ->> 'company', x -> 'opened' -> 0 ->> 'times' from public.chat_drawing_receipts('plink') x;")" 'INT-07|dw7|Ravi Interiors|2'
ok 'staff not on the project see nothing' "$(as 8 "$FX $DW select count(*) from public.chat_drawing_receipts('plink');")" '^0'
ok 'a contractor cannot call it' "$(as 41 "$FX select count(*) from public.chat_drawing_receipts('plink');")" '^0'
ok 'a drawing can only be sent by the studio' "$(as 41 "$FX $(att $A2 $(U 41) pdf application/pdf x.pdf) insert into public.chat_messages(conversation_id, sender_id, client_id, kind, meta, attachment_id) values ('$CL','$(U 41)',gen_random_uuid(),'drawing','{}','$A2');")" 'Only the studio shares drawings'

# storage meter
ok 'the principal sees storage used, by space and by project' "$(as 1 "$FX select public.studio_storage_usage() ?& array['buckets','projects','chats'];")" '^t'
ok 'nobody else does' "$(as 2 "$FX select public.studio_storage_usage();")" 'Only the principal'
ok 'the trigger functions cannot be called directly' "$(as 41 "$FX select public.chat_checkpoint_after();")" 'permission denied\|trigger functions can only be called'
