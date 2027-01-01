#!/bin/bash
# Migration 0014 (phone notifications): the shared password in the vault, the check the chat-push function uses,
# and the background call made when a push is queued. Local copy (SBDB, default sbt7); every test is rolled back.
# net.http_post is swapped, inside each test only, for a version that writes down what it was asked to send.
cd "$(dirname "$0")"; . ./db_roles_helper.sh; export SBDB=${SBDB:-sbt7}
ok() { if echo "$2" | grep -q -- "$3"; then echo "PASS  $1"; else echo "FAIL  $1   [$2]"; fi; }
su_sql() { su postgres -c "psql -d $SBDB -Atq" <<SQL 2>&1 | grep -v '^$' | tr '\n' ' '
begin; $*; rollback;
SQL
echo; }
U() { printf '00000000-0000-0000-0000-%012d' "$1"; }
C=cccccccc-0000-0000-0000-0000000000f1; M=eeeeeeee-0000-0000-0000-0000000000f1
SECRET="(select decrypted_secret from vault.decrypted_secrets where name='chat_push_secret')"
# a chat with one message, written without triggers so that only the queue insert below wakes anything
FX="set local session_replication_role = replica;
insert into public.chat_profiles(id, display_name, kind, team_id) values ('$(U 15)','Priya','studio','tm-pa') on conflict do nothing;
insert into public.chat_conversations(id, kind, title, created_by) values ('$C','group','Push test','$(U 15)');
insert into public.chat_messages(id, conversation_id, seq, change_seq, sender_id, client_id, kind, body) values ('$M','$C',1,1,'$(U 15)',gen_random_uuid(),'text','hello');
set local session_replication_role = origin;
create temp table sent(url text, headers jsonb);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language plpgsql as \$f\$ begin insert into sent values (url, headers); return 1; end \$f\$;"
QUEUE="insert into public.chat_push_queue(message_id, conversation_id) values ('$M','$C');"

# the password
ok 'the vault holds one push password, 64 hex characters' "$(su_sql "select count(*), bool_and(decrypted_secret ~ '^[0-9a-f]{64}\$') from vault.decrypted_secrets where name='chat_push_secret';")" '^1|t'
ok 'the push function accepts the right password' "$(su_sql "do \$\$ begin perform set_config('t.s', $SECRET, true); end \$\$; set local role service_role; select public.chat_push_secret_ok(current_setting('t.s'));")" '^t'
ok '…and refuses a wrong one of the same length' "$(su_sql "set local role service_role; select public.chat_push_secret_ok(repeat('0', 64));")" '^f'
ok '…a shortened one' "$(su_sql "do \$\$ begin perform set_config('t.s', left($SECRET, 63), true); end \$\$; set local role service_role; select public.chat_push_secret_ok(current_setting('t.s'));")" '^f'
ok '…an empty one' "$(su_sql "set local role service_role; select public.chat_push_secret_ok('');")" '^f'
ok '…and no password at all' "$(su_sql "set local role service_role; select public.chat_push_secret_ok(null);")" '^f'
ok 'with the password removed from the vault, nothing is accepted' "$(su_sql "delete from vault.secrets where name='chat_push_secret'; set local role service_role; select public.chat_push_secret_ok(repeat('0', 64));")" '^f'
ok 'a signed-in app user cannot test passwords' "$(as 15 "select public.chat_push_secret_ok(repeat('0', 64));")" 'permission denied'
ok '…nor can someone not signed in' "$(as anon "select public.chat_push_secret_ok(repeat('0', 64));")" 'permission denied'
ok 'the app cannot call the wake-up itself' "$(as 15 "select public.chat_push_wake();")" 'permission denied\|trigger functions can only be called'
# the wake-up
ok 'a queued push calls the chat-push function once' "$(su_sql "$FX $QUEUE select count(*), min(url) from sent;")" '^1|https://[a-z]*\.supabase\.co/functions/v1/chat-push'
ok '…sending the vault password in x-push-secret' "$(su_sql "$FX $QUEUE select (select headers ->> 'x-push-secret' from sent) = $SECRET;")" '^t'
ok 'several pushes queued together make one call, not one each' "$(su_sql "$FX insert into public.chat_push_queue(message_id, conversation_id) select '$M','$C' from generate_series(1, 5); select count(*) from sent;")" '^1'
ok 'with no password in the vault, no call is made and the push stays queued' "$(su_sql "$FX delete from vault.secrets where name='chat_push_secret'; $QUEUE select (select count(*) from sent), (select count(*) from public.chat_push_queue where sent_at is null);")" '^0|1'
ok 'if the call fails, the push is still queued (the message is never blocked)' "$(su_sql "$FX create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language plpgsql as \$f\$ begin raise exception 'network down'; end \$f\$; $QUEUE select count(*) from public.chat_push_queue where message_id='$M';")" '^1'
