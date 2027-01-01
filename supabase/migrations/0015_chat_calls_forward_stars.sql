-- 0015: WhatsApp-style basics for the chat app: voice and video calls (LiveKit), forwarded messages, starred messages.
-- Apply after 0014. Additive. Calls: the database decides who may start, join and end a call and writes the call's
-- line in the chat; the chat-call-token Edge Function then signs a LiveKit ticket for people on an active call only.

-- ---------------------------------------------------------------------------------------------- a 'call' line in the chat
alter table public.chat_messages drop constraint if exists chat_messages_kind_check;
alter table public.chat_messages add constraint chat_messages_kind_check
  check (kind in ('text', 'image', 'file', 'voice', 'drawing', 'approval', 'checkpoint', 'system', 'call'));

create table if not exists public.chat_calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations (id),
  started_by uuid not null references public.chat_profiles (id),
  video boolean not null default false,
  message_id uuid references public.chat_messages (id),
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  end_reason text check (end_reason is null or end_reason in ('ended', 'missed', 'declined'))
);
create index if not exists chat_calls_active on public.chat_calls (conversation_id) where ended_at is null;
create table if not exists public.chat_call_joins (
  call_id uuid not null references public.chat_calls (id),
  user_id uuid not null references public.chat_profiles (id),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (call_id, user_id)
);

alter table public.chat_calls enable row level security;
alter table public.chat_call_joins enable row level security;
revoke all on public.chat_calls, public.chat_call_joins from anon, authenticated;
grant select on public.chat_calls, public.chat_call_joins to authenticated;
drop policy if exists chat_calls_read on public.chat_calls;
create policy chat_calls_read on public.chat_calls for select to authenticated using (public.chat_can_read(conversation_id));
drop policy if exists chat_call_joins_read on public.chat_call_joins;
create policy chat_call_joins_read on public.chat_call_joins for select to authenticated
  using (public.chat_can_read((select c.conversation_id from public.chat_calls c where c.id = call_id)));

-- tell one person's phone (while the app is open) about a call: private topic user:<their id>
create or replace function public.chat_ring(p_user uuid, p_event text, p_payload jsonb) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    execute 'select realtime.send($1, $2, $3, true)' using p_payload, p_event, 'user:' || p_user;
  end if;
end $$;
revoke execute on function public.chat_ring(uuid, text, jsonb) from public, anon, authenticated;

-- the call's line in the chat: status and length, updated as the call goes (moves the message forward in the sync)
create or replace function public.chat_call_note(p_call uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.chat_calls; n bigint; st text;
begin
  select * into c from public.chat_calls where id = p_call;
  if c.message_id is null then return; end if;
  st := case when c.ended_at is null then (case when c.answered_at is null then 'ringing' else 'live' end) else coalesce(c.end_reason, 'ended') end;
  update public.chat_conversations set change_seq = change_seq + 1 where id = c.conversation_id returning change_seq into n;
  perform set_config('chat.internal', '1', true);
  update public.chat_messages set change_seq = n, meta = jsonb_strip_nulls(jsonb_build_object('call_id', c.id, 'video', c.video, 'status', st,
      'seconds', case when c.ended_at is not null and c.answered_at is not null then greatest(0, extract(epoch from c.ended_at - c.answered_at))::int end))
   where id = c.message_id;
  perform set_config('chat.internal', '', true);
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    execute 'select realtime.send($1, $2, $3, true)' using jsonb_build_object('id', c.message_id, 'change_seq', n), 'update', 'conv:' || c.conversation_id;
  end if;
end $$;
revoke execute on function public.chat_call_note(uuid) from public, anon, authenticated;

-- start a call in a chat you are in (or join the one already going); rings everyone else in the chat
create or replace function public.chat_start_call(p_conv uuid, p_video boolean) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.chat_me(); v public.chat_conversations; c uuid; mid uuid; u uuid; who text;
begin
  if me is null or not public.chat_is_member(p_conv) then raise exception 'Only people in this chat can call' using errcode = '42501'; end if;
  select * into v from public.chat_conversations where id = p_conv;
  if v.kind = 'direct' and exists (select 1 from public.chat_members m where m.conversation_id = p_conv and m.user_id <> me and public.chat_blocked(me, m.user_id)) then
    raise exception 'You cannot call this person' using errcode = '42501';
  end if;
  -- a call left ringing or running for over two hours is closed first
  update public.chat_calls set ended_at = now(), end_reason = case when answered_at is null then 'missed' else 'ended' end
   where conversation_id = p_conv and ended_at is null and started_at < now() - interval '2 hours';
  select id into c from public.chat_calls where conversation_id = p_conv and ended_at is null order by started_at desc limit 1;
  if c is not null then return c; end if;   -- someone already started one: join it instead
  insert into public.chat_calls (conversation_id, started_by, video) values (p_conv, me, coalesce(p_video, false)) returning id into c;
  perform set_config('chat.internal', '1', true);
  insert into public.chat_messages (conversation_id, sender_id, client_id, kind, meta)
  values (p_conv, me, gen_random_uuid(), 'call', jsonb_build_object('call_id', c, 'video', coalesce(p_video, false), 'status', 'ringing')) returning id into mid;
  perform set_config('chat.internal', '', true);
  update public.chat_calls set message_id = mid where id = c;
  insert into public.chat_call_joins (call_id, user_id) values (c, me);
  select display_name into who from public.chat_profiles where id = me;
  for u in select m.user_id from public.chat_members m where m.conversation_id = p_conv and m.left_at is null and m.user_id <> me
           and (m.muted_until is null or m.muted_until < now() or v.kind = 'direct') and not public.chat_blocked(me, m.user_id) loop
    perform public.chat_ring(u, 'ring', jsonb_build_object('call_id', c, 'conversation_id', p_conv, 'video', coalesce(p_video, false), 'from', who,
      'title', case when v.kind = 'direct' then who else v.title end));
  end loop;
  return c;
end $$;

-- answer or join a call that is still going
create or replace function public.chat_join_call(p_call uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.chat_me(); c public.chat_calls;
begin
  select * into c from public.chat_calls where id = p_call;
  if not found or me is null or not public.chat_is_member(c.conversation_id) then raise exception 'Only people in this chat can join' using errcode = '42501'; end if;
  if c.ended_at is not null then raise exception 'This call has ended' using errcode = '23514'; end if;
  insert into public.chat_call_joins (call_id, user_id) values (p_call, me)
  on conflict (call_id, user_id) do update set left_at = null, joined_at = case when chat_call_joins.left_at is null then chat_call_joins.joined_at else now() end;
  if c.answered_at is null and me <> c.started_by then
    update public.chat_calls set answered_at = now() where id = p_call;
    perform public.chat_call_note(p_call);
  end if;
  perform public.chat_ring(c.started_by, 'answered', jsonb_build_object('call_id', p_call));
end $$;

-- hang up (or stop ringing). When nobody is left, the call ends: "missed" if nobody answered.
-- p_decline: the person being rung says no; in a 1:1 call that ends it for the caller too.
create or replace function public.chat_leave_call(p_call uuid, p_decline boolean default false) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.chat_me(); c public.chat_calls; v text; u uuid;
begin
  select * into c from public.chat_calls where id = p_call;
  if not found or me is null or not public.chat_is_member(c.conversation_id) then raise exception 'Only people in this chat can do this' using errcode = '42501'; end if;
  if c.ended_at is not null then return; end if;
  update public.chat_call_joins set left_at = now() where call_id = p_call and user_id = me and left_at is null;
  select kind into v from public.chat_conversations where id = c.conversation_id;
  if (p_decline and v = 'direct' and c.answered_at is null)
     or not exists (select 1 from public.chat_call_joins j where j.call_id = p_call and j.left_at is null) then
    update public.chat_calls set ended_at = now(),
      end_reason = case when p_decline and v = 'direct' and answered_at is null then 'declined' when answered_at is null then 'missed' else 'ended' end
     where id = p_call;
    update public.chat_call_joins set left_at = now() where call_id = p_call and left_at is null;
    perform public.chat_call_note(p_call);
    for u in select m.user_id from public.chat_members m where m.conversation_id = c.conversation_id and m.left_at is null loop
      perform public.chat_ring(u, 'ended', jsonb_build_object('call_id', p_call));
    end loop;
  end if;
end $$;
revoke execute on function public.chat_start_call(uuid, boolean), public.chat_join_call(uuid), public.chat_leave_call(uuid, boolean) from public, anon;
grant execute on function public.chat_start_call(uuid, boolean), public.chat_join_call(uuid), public.chat_leave_call(uuid, boolean) to authenticated;

-- each person listens only to their own call topic
do $$ begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists chat_rt_user on realtime.messages';
    execute $p$create policy chat_rt_user on realtime.messages for select to authenticated using (realtime.topic() = 'user:' || auth.uid()::text)$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------- forwarded messages
-- the app sends meta {forwarded: true} on a text, photo, document or voice note it forwards; everything else stays cleared
-- runs after chat_message_before (trigger names sort alphabetically): that one clears meta, this one puts the mark back
-- only when the app asked for it (chat_forward_keep notes the app's request before it is cleared).
create or replace function public.chat_forward_keep() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then perform set_config('chat.fwd', case when (new.meta ->> 'forwarded') = 'true' then '1' else '' end, true); end if;
  return new;
end $$;
create or replace function public.chat_forward_put() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' and current_setting('chat.internal', true) is distinct from '1' then
    if new.kind = 'call' then raise exception 'Calls are started with the call button' using errcode = '42501'; end if;
    if new.kind in ('text', 'image', 'file', 'voice') and current_setting('chat.fwd', true) = '1' then new.meta := '{"forwarded": true}'::jsonb; end if;
    perform set_config('chat.fwd', '', true);
  end if;
  return new;
end $$;
drop trigger if exists chat_a_forward_keep on public.chat_messages;
create trigger chat_a_forward_keep before insert on public.chat_messages for each row execute function public.chat_forward_keep();
drop trigger if exists chat_z_forward_put on public.chat_messages;
create trigger chat_z_forward_put before insert on public.chat_messages for each row execute function public.chat_forward_put();
revoke execute on function public.chat_forward_keep(), public.chat_forward_put() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------- starred messages
create table if not exists public.chat_stars (
  user_id uuid not null references public.chat_profiles (id) default auth.uid(),
  message_id uuid not null references public.chat_messages (id),
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);
alter table public.chat_stars enable row level security;
revoke all on public.chat_stars from anon, authenticated;
grant select, insert (message_id), delete on public.chat_stars to authenticated;
drop policy if exists chat_stars_mine on public.chat_stars;
create policy chat_stars_mine on public.chat_stars for select to authenticated using (user_id = auth.uid());
drop policy if exists chat_stars_add on public.chat_stars;
create policy chat_stars_add on public.chat_stars for insert to authenticated with check (user_id = auth.uid()
  and public.chat_can_read((select m.conversation_id from public.chat_messages m where m.id = message_id)));
drop policy if exists chat_stars_remove on public.chat_stars;
create policy chat_stars_remove on public.chat_stars for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------------------------- UNDO
-- drop trigger if exists chat_a_forward_keep on public.chat_messages; drop trigger if exists chat_z_forward_put on public.chat_messages;
-- drop function if exists public.chat_forward_keep(); drop function if exists public.chat_forward_put();
-- drop function if exists public.chat_start_call(uuid, boolean), public.chat_join_call(uuid), public.chat_leave_call(uuid, boolean),
--   public.chat_call_note(uuid), public.chat_ring(uuid, text, jsonb);
-- drop policy if exists chat_rt_user on realtime.messages;
-- drop table if exists public.chat_stars, public.chat_call_joins; delete from public.chat_messages where kind = 'call' (after chat_calls);
-- drop table if exists public.chat_calls; then re-add the kind check without 'call'.
