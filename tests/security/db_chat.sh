#!/bin/bash
# Migration 0011 (chat app): who can read, send, edit, delete, decide and upload. Local copy (SBDB, default sbt7),
# every test in a transaction that is rolled back. Users: 1 principal, 15 project architect (studio),
# 40 client, 41 contractor, 42 a second contractor, 43 an outsider in no chat.
cd "$(dirname "$0")"; . ./db_roles_helper.sh; export SBDB=${SBDB:-sbt7}
ok() { if echo "$2" | grep -q -- "$3"; then echo "PASS  $1"; else echo "FAIL  $1   [$2]"; fi; }
U() { printf '00000000-0000-0000-0000-%012d' "$1"; }
C1=cccccccc-0000-0000-0000-000000000001; C2=cccccccc-0000-0000-0000-000000000002; C3=cccccccc-0000-0000-0000-000000000003
FX="reset role;
insert into public.records(collection,id,data) values ('projects','pchat','{\"id\":\"pchat\",\"name\":\"Vasant Kadur house\"}') on conflict do nothing;
insert into public.chat_profiles(id, display_name, kind, team_id) values ('$(U 1)','Harsha','studio','tm-b'), ('$(U 15)','Priya','studio','tm-pa'),
  ('$(U 40)','Mr Rao','client',null), ('$(U 41)','Ravi Interiors','contractor',null), ('$(U 42)','Sharma Electricals','contractor',null), ('$(U 43)','Outsider','contractor',null);
insert into public.chat_conversations(id, kind, project_id, title, created_by) values ('$C1','project','pchat','Vasant Kadur site','$(U 15)');
insert into public.chat_conversations(id, kind, direct_key, created_by) values ('$C2','direct','$(U 15):$(U 40)','$(U 15)');
insert into public.chat_conversations(id, kind, title, created_by) values ('$C3','group','Studio and Ravi','$(U 15)');
insert into public.chat_members(conversation_id, user_id, role) values ('$C1','$(U 15)','admin'), ('$C1','$(U 40)','member'), ('$C1','$(U 41)','member'), ('$C1','$(U 42)','member'),
  ('$C2','$(U 15)','member'), ('$C2','$(U 40)','member'), ('$C3','$(U 15)','admin'), ('$C3','$(U 41)','member');
do \$\$ begin perform set_config('chat.internal','1',true); end \$\$;
insert into public.chat_messages(id, conversation_id, sender_id, client_id, body) values ('aaaaaaaa-0000-0000-0000-000000000001','$C1','$(U 15)',gen_random_uuid(),'Panelling drawings are out');
insert into public.chat_messages(id, conversation_id, sender_id, client_id, body) values ('aaaaaaaa-0000-0000-0000-000000000002','$C2','$(U 15)',gen_random_uuid(),'Hello Mr Rao');
do \$\$ begin perform set_config('chat.internal','',true); end \$\$;
set local role authenticated;"
M1=aaaaaaaa-0000-0000-0000-000000000001
send() { echo "insert into public.chat_messages(conversation_id, sender_id, client_id, kind, body, mentions, meta, attachment_id, reply_to) values ('$1','$2',gen_random_uuid(),'${3:-text}','${4:-hi}','${5:-{\}}','${6:-{\}}',${7:-null},${8:-null});"; }

# reading
ok 'a member reads the project chat' "$(as 40 "$FX select count(*) from public.chat_messages where conversation_id='$C1';")" '^1'
ok 'an outsider in no chat sees no conversations and no messages' "$(as 43 "$FX select (select count(*) from public.chat_conversations), (select count(*) from public.chat_messages);")" '^0|0'
ok '…and no one else'"'"'s profile' "$(as 43 "$FX select count(*) from public.chat_profiles;")" '^1'
ok 'a client does not see the studio group they are not in' "$(as 40 "$FX select count(*) from public.chat_conversations where id='$C3';")" '^0'
ok 'the principal reads every group and project chat' "$(as 1 "$FX select count(*) from public.chat_conversations where id in ('$C1','$C3');")" '^2'
ok '…but not a 1:1 chat between others' "$(as 1 "$FX select count(*) from public.chat_messages where conversation_id='$C2';")" '^0'
ok 'last seen is not readable as a column' "$(as 40 "$FX select last_seen_at from public.chat_profiles;")" 'permission denied'

# sending: order, identity, idempotency
ok 'sending: the database numbers messages in order and sets the time' "$(as 40 "$FX $(send $C1 $(U 40)) $(send $C1 $(U 40)) select string_agg(seq::text, ',' order by seq), bool_and(created_at <= now()) from public.chat_messages where conversation_id='$C1';")" '^1,2,3|t'
ok '…every change moves the sync cursor forward' "$(as 40 "$FX $(send $C1 $(U 40)) select max(change_seq) = (select change_seq from public.chat_conversations where id='$C1') from public.chat_messages where conversation_id='$C1';")" '^t'
ok 'nobody can send as someone else' "$(as 40 "$FX $(send $C1 $(U 15))")" 'row-level security'
ok 'a resend of the same message (same client id) is refused, not doubled' "$(as 40 "$FX insert into public.chat_messages(conversation_id, sender_id, client_id, body) values ('$C1','$(U 40)','bbbbbbbb-0000-0000-0000-000000000001','one'); insert into public.chat_messages(conversation_id, sender_id, client_id, body) values ('$C1','$(U 40)','bbbbbbbb-0000-0000-0000-000000000001','one');")" 'duplicate key'
ok 'an outsider cannot post into a chat they are not in' "$(as 43 "$FX $(send $C1 $(U 43))")" 'row-level security'
ok 'system messages cannot be written from the app' "$(as 15 "$FX $(send $C1 $(U 15) system)")" 'System messages'
ok 'a reply must quote a message from the same chat' "$(as 40 "$FX $(send $C1 $(U 40) text hi '{}' '{}' null "'aaaaaaaa-0000-0000-0000-000000000002'")")" 'same chat'
ok 'empty messages are refused' "$(as 40 "$FX $(send $C1 $(U 40) text '  ')")" 'Empty message'

# editing and deleting keep the studio's record
ok 'the sender edits within 15 minutes; the old text is kept in the record' "$(as 15 "$FX update public.chat_messages set body='Panelling drawings are out (R01)' where id='$M1'; reset role; select m.edited_at is not null, h.old_body from public.chat_messages m join public.chat_message_history h on h.message_id = m.id where m.id='$M1';")" 't|Panelling drawings are out'
ok 'someone else cannot edit it' "$(as 40 "$FX update public.chat_messages set body='changed' where id='$M1';")" 'Only the sender can edit'
ok 'after 15 minutes it can no longer be edited' "$(as 15 "reset role; $FX reset role; select set_config('chat.internal','1',true); update public.chat_messages set created_at = now() - interval '20 minutes' where id='$M1'; select set_config('chat.internal','',true); set local role authenticated; update public.chat_messages set body='late' where id='$M1';")" 'edited for 15 minutes'
ok 'delete for everyone: members see it gone' "$(as 15 "$FX update public.chat_messages set deleted_at=now() where id='$M1'; select body is null, deleted_at is not null from public.chat_messages where id='$M1';")" '^t|t'
ok '…the original is kept for the principal' "$(as 1 "reset role; $FX reset role; select set_config('request.jwt.claim.sub','$(U 15)',true); update public.chat_messages set deleted_at=now() where id='$M1'; select set_config('request.jwt.claim.sub','$(U 1)',true); set local role authenticated; select old_body from public.chat_message_history where message_id='$M1';")" 'Panelling drawings are out'
ok '…and a client cannot read that record' "$(as 40 "$FX select count(*) from public.chat_message_history;")" '^0'
ok 'a member cannot delete someone else'"'"'s message' "$(as 41 "$FX update public.chat_messages set deleted_at=now() where id='$M1';")" 'Only the sender or a group admin'
ok 'nobody can hard-delete a message' "$(as 15 "$FX delete from public.chat_messages where id='$M1';")" 'permission denied'
ok 'other fields of a message cannot be changed' "$(as 15 "$FX update public.chat_messages set kind='system' where id='$M1';")" 'permission denied'

# who can start what
ok 'a contractor cannot start a group' "$(as 41 "$FX select public.chat_create_group('group','Our group',null,array['$(U 42)']::uuid[]);")" 'started by the studio'
ok 'the studio starts a project chat for a Studio OS project' "$(as 15 "$FX select public.chat_create_group('project','Site team','pchat',array['$(U 41)']::uuid[]) is not null;")" '^t'
ok '…only for a project that exists' "$(as 15 "$FX select public.chat_create_group('project','X','no-such-project',null);")" 'No such project'
ok 'two contractors cannot chat 1:1 (only with the studio)' "$(as 41 "$FX select public.chat_start_direct('$(U 42)');")" 'with someone from the studio'
ok 'a contractor starts a 1:1 with a studio member they work with' "$(as 41 "$FX select public.chat_start_direct('$(U 15)') is not null;")" '^t'
ok '…the same pair always gets the same chat' "$(as 41 "$FX select public.chat_start_direct('$(U 15)') = public.chat_start_direct('$(U 15)');")" '^t'
ok 'an outsider cannot start a chat with the studio unprompted' "$(as 43 "$FX select public.chat_start_direct('$(U 15)');")" 'people from your projects'
ok 'a blocked person cannot message you 1:1' "$(as 15 "reset role; $FX reset role; insert into public.chat_blocks values ('$(U 40)','$(U 15)'); set local role authenticated; $(send $C2 $(U 15))")" 'cannot message this person'
ok 'a contractor cannot add people to a group' "$(as 41 "$FX select public.chat_add_members('$C1', array['$(U 43)']::uuid[]);")" 'Only a group admin'
ok 'someone removed from a chat no longer reads it' "$(as 41 "reset role; $FX reset role; update public.chat_members set left_at=now() where conversation_id='$C1' and user_id='$(U 41)'; set local role authenticated; select count(*) from public.chat_messages where conversation_id='$C1';")" '^0'

# tickets (@mentions), approvals, drawings
ok '@mentioning a member gives them a ticket' "$(as 15 "$FX $(send $C1 $(U 15) text 'Please send the batten photos' "{$(U 41),$(U 43)}") select bool_and(assignee_id = '$(U 41)'), count(*) from public.chat_tickets;")" '^t|1'
ok '…not to people outside the chat (the mention is dropped)' "$(as 15 "$FX $(send $C1 $(U 15) text 'x' "{$(U 43)}") select count(*) from public.chat_tickets;")" '^0'
ok '…the person tagged marks it seen and done' "$(as 15 "$FX $(send $C1 $(U 15) text 'Please send' "{$(U 41)}") reset role; select set_config('request.jwt.claim.sub','$(U 41)',true); set local role authenticated; select public.chat_ticket_set((select id from public.chat_tickets), 'done'); select status from public.chat_tickets;")" 'done'
ok '…nobody else can close it' "$(as 15 "$FX $(send $C1 $(U 15) text 'Please send' "{$(U 41)}") reset role; select set_config('request.jwt.claim.sub','$(U 40)',true); set local role authenticated; select public.chat_ticket_set((select id from public.chat_tickets), 'done');")" 'Not your open ticket'
AP="$(send $C1 $(U 41) approval 'Can we start plastering the north wall?' '{}' "{\"approver\":\"$(U 15)\"}")"
ok 'a contractor asks for an OK to proceed, naming a studio member' "$(as 41 "$FX $AP select meta->>'status' from public.chat_messages where kind='approval';")" 'pending'
ok '…the approver must be from the studio' "$(as 41 "$FX $(send $C1 $(U 41) approval 'OK?' '{}' "{\"approver\":\"$(U 40)\"}")")" 'someone from the studio'
ok '…only the person asked can decide' "$(as 40 "reset role; $FX reset role; select set_config('request.jwt.claim.sub','$(U 41)',true); $AP select set_config('request.jwt.claim.sub','$(U 40)',true); set local role authenticated; select public.chat_decide((select id from public.chat_messages where kind='approval'), 'approved');")" 'Only the person asked'
ok '…they approve it, once' "$(as 15 "reset role; $FX reset role; select set_config('request.jwt.claim.sub','$(U 41)',true); $AP select set_config('request.jwt.claim.sub','$(U 15)',true); set local role authenticated; select public.chat_decide((select id from public.chat_messages where kind='approval'), 'approved', 'Go ahead'); select meta->>'status' from public.chat_messages where kind='approval'; select public.chat_decide((select id from public.chat_messages where kind='approval'), 'declined');")" 'approved.*Already decided'
ATT="insert into public.chat_attachments(id, conversation_id, uploader_id, path, mime, bytes, name) values ('dddddddd-0000-0000-0000-000000000001','$C1','\$WHO','conv/$C1/dddddddd-0000-0000-0000-000000000001.pdf','application/pdf',120000,'A-301.pdf');"
ok 'only the studio shares drawings' "$(as 41 "$FX ${ATT//\$WHO/$(U 41)} $(send $C1 $(U 41) drawing 'A-301' '{}' '{}' "'dddddddd-0000-0000-0000-000000000001'")")" 'Only the studio shares drawings'
ok 'the studio shares a drawing: number, revision and purpose kept' "$(as 15 "$FX ${ATT//\$WHO/$(U 15)} $(send $C1 $(U 15) drawing 'A-301 wall panelling' '{}' '{"no":"A-301","rev":"R01","purpose":"GFC","x":"junk"}' "'dddddddd-0000-0000-0000-000000000001'") select meta->>'no', meta->>'rev', meta->>'purpose', meta ? 'x' from public.chat_messages where kind='drawing';")" 'A-301|R01|GFC|f'
ok 'a file must be in its chat'"'"'s folder' "$(as 41 "$FX insert into public.chat_attachments(id, conversation_id, uploader_id, path, mime, bytes) values ('dddddddd-0000-0000-0000-000000000002','$C1','$(U 41)','conv/$C3/dddddddd-0000-0000-0000-000000000002.jpg','image/jpeg',1000);")" 'check constraint'
ok 'web pages and scripts cannot be attached' "$(as 41 "$FX insert into public.chat_attachments(id, conversation_id, uploader_id, path, mime, bytes) values ('dddddddd-0000-0000-0000-000000000003','$C1','$(U 41)','conv/$C1/dddddddd-0000-0000-0000-000000000003.htm','text/html',1000);")" 'check constraint'
ok 'nobody can send a file someone else uploaded' "$(as 41 "reset role; $FX reset role; ${ATT//\$WHO/$(U 15)} set local role authenticated; $(send $C1 $(U 41) file 'mine' '{}' '{}' "'dddddddd-0000-0000-0000-000000000001'")")" 'Attach a file uploaded to this chat'
ok 'upload is allowed only into a registered file path in your chat' "$(as 41 "$FX ${ATT//\$WHO/$(U 41)} insert into storage.objects(bucket_id, name) values ('chat-media','conv/$C1/dddddddd-0000-0000-0000-000000000001.pdf'); select 'stored';")" 'stored'
ok '…anything else is refused' "$(as 41 "$FX insert into storage.objects(bucket_id, name) values ('chat-media','conv/$C1/anything.pdf');")" 'row-level security'
ok 'files cannot be read directly (only through the file-link function, which records downloads)' "$(as 41 "reset role; $FX reset role; ${ATT//\$WHO/$(U 41)} insert into storage.objects(bucket_id, name) values ('chat-media','conv/$C1/dddddddd-0000-0000-0000-000000000001.pdf'); set local role authenticated; select count(*) from storage.objects where bucket_id='chat-media';")" '^0'
ok 'a deleted file message hides its file from members' "$(as 15 "$FX ${ATT//\$WHO/$(U 15)} $(send $C1 $(U 15) file 'A-301' '{}' '{}' "'dddddddd-0000-0000-0000-000000000001'") update public.chat_messages set deleted_at=now() where kind='file'; select count(*) from public.chat_attachments where hidden_at is null;")" '^0'

# reactions, read cursors, invites, privacy, push queue
ok 'a reaction moves the message forward in the sync' "$(as 40 "$FX insert into public.chat_reactions(message_id, user_id, emoji) values ('$M1','$(U 40)','👍'); select change_seq > 1 from public.chat_messages where id='$M1';")" '^t'
ok 'non-members cannot react' "$(as 43 "$FX insert into public.chat_reactions(message_id, user_id, emoji) values ('$M1','$(U 43)','👍');")" 'row-level security'
ok 'read receipts cannot run ahead of the chat or go backwards' "$(as 40 "$FX select public.chat_mark('$C1', 999, 0); select last_read_seq from public.chat_members where conversation_id='$C1' and user_id='$(U 40)'; select public.chat_mark('$C1', 0, 0); select last_read_seq from public.chat_members where conversation_id='$C1' and user_id='$(U 40)';")" '^1 1'
ok 'last seen is hidden when someone turns it off' "$(as 15 "reset role; $FX reset role; update public.chat_profiles set last_seen_at=now(), show_last_seen=false where id='$(U 40)'; set local role authenticated; select coalesce(public.chat_last_seen('$(U 40)')::text, 'hidden');")" 'hidden'
ok 'people edit their own name, not their kind' "$(as 40 "$FX update public.chat_profiles set display_name='Ramesh Rao' where id='$(U 40)'; update public.chat_profiles set kind='studio' where id='$(U 40)';")" 'permission denied'
ok 'invites come from the studio: a 10-character code, stored only as a hash' "$(as 15 "$FX select length(public.chat_create_invite('$C1','contractor','new@x.in','Tiles Co',7,1)); select count(*) from public.chat_invites where length(code_hash)=64;")" '^10 1'
ok '…a contractor cannot invite people' "$(as 41 "$FX select public.chat_create_invite('$C1','contractor',null,'',7,1);")" 'Invites come from the studio'
ok 'the push queue is not readable from the app' "$(as 15 "$FX select count(*) from public.chat_push_queue;")" 'permission denied'
ok 'sending queues a push for the other members' "$(as 40 "$FX $(send $C1 $(U 40)) reset role; select count(*) from public.chat_push_queue;")" '^3'
ok 'the website (not signed in) can reach none of it' "$(as anon "select count(*) from public.chat_messages;")" 'permission denied'
ok 'an invite must name the email it is for' "$(as 15 "$FX select public.chat_create_invite('$C1','contractor','','',7,1);")" 'Enter the person'
