-- 0011: Studio chat app for Haarsha Architects: the studio, clients, contractors, consultants and vendors.
-- Same Supabase project as Studio OS, so project chats, drawings shared, approvals and site photos reach the dashboard.
-- Apply after 0010. Additive: nothing in Studio OS is changed. NOT APPLIED to the live project yet.
--
-- Design notes
-- * Message order and sync use a per-conversation counter taken under a row lock (seq for order, change_seq for
--   "anything new or changed since"), so a client that syncs "after change_seq N" never misses a message, an edit,
--   a delete or a reaction, even with concurrent senders. Realtime only announces {id, seq, change_seq}; the app then
--   reads the rows through the API, where these rules apply.
-- * The studio's record is kept: nothing is hard-deleted by users. "Delete for everyone" hides the message from
--   members and keeps the original, readable only by the principal or admin. Edits keep their history.
-- * Outside people (clients, contractors, consultants, vendors) get accounts only through an invite from the studio
--   (an Edge Function redeems the code); public sign-ups stay off. They can message studio staff, not each other
--   directly, and see only the conversations they are in.
-- * Files in chat-media are not readable directly: the app asks an Edge Function for a short-lived link, which also
--   records who downloaded what and when (proof that a drawing reached the contractor).

-- ============================================================================== tables
create table if not exists public.chat_profiles (
  id uuid primary key,                                         -- the person's auth user id
  display_name text not null check (length(btrim(display_name)) between 1 and 60),
  about text not null default '' check (length(about) <= 140),
  avatar_path text check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9_.-]{1,80}$'),
  kind text not null default 'client' check (kind in ('studio', 'client', 'contractor', 'consultant', 'vendor')),
  company text not null default '' check (length(company) <= 80),
  team_id text,                                                -- Studio OS team id, for studio staff
  show_last_seen boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'group', 'project')),
  project_id text check (project_id is null or project_id ~ '^[A-Za-z0-9_.:=+/@-]{1,200}$'),   -- Studio OS project
  title text check (title is null or length(btrim(title)) between 1 and 80),
  avatar_path text check (avatar_path is null or length(avatar_path) <= 200),
  direct_key text unique,                                      -- "<smaller id>:<larger id>": one 1:1 chat per pair
  created_by uuid not null references public.chat_profiles (id),
  created_at timestamptz not null default now(),
  last_seq bigint not null default 0,
  change_seq bigint not null default 0,
  last_message_at timestamptz,
  check ((kind = 'direct') = (direct_key is not null)),
  check (kind <> 'project' or project_id is not null)
);

create table if not exists public.chat_members (
  conversation_id uuid not null references public.chat_conversations (id),
  user_id uuid not null references public.chat_profiles (id),
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  muted_until timestamptz,
  last_delivered_seq bigint not null default 0,
  last_read_seq bigint not null default 0,
  primary key (conversation_id, user_id)
);
create index if not exists chat_members_user on public.chat_members (user_id) where left_at is null;

create table if not exists public.chat_attachments (
  id uuid primary key,                                         -- made by the app, so it can name the file first
  conversation_id uuid not null references public.chat_conversations (id),
  uploader_id uuid not null references public.chat_profiles (id),
  path text not null unique,                                   -- conv/<conversation id>/<attachment id>.<ext> in chat-media
  mime text not null check (mime in ('image/jpeg', 'image/webp', 'image/png', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/opus',
    'application/pdf', 'application/zip', 'text/plain', 'text/csv', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'image/vnd.dwg', 'application/acad', 'image/vnd.dxf', 'video/mp4')),
  bytes integer not null check (bytes between 1 and 26214400),                      -- 25 MB, same as the bucket
  name text not null default '' check (length(name) <= 200),
  width integer check (width is null or width between 1 and 10000),
  height integer check (height is null or height between 1 and 10000),
  duration_ms integer check (duration_ms is null or duration_ms between 0 and 300000),    -- voice notes up to 5 minutes
  hidden_at timestamptz,                                       -- set when its message is deleted for everyone
  created_at timestamptz not null default now(),
  check (path = 'conv/' || conversation_id || '/' || id || coalesce(substring(path from '\.[a-z0-9]{1,5}$'), '#'))
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations (id),
  seq bigint not null,                                         -- order within the conversation, set by the database
  change_seq bigint not null,                                  -- moves forward on every insert, edit, delete or reaction
  sender_id uuid not null references public.chat_profiles (id),
  client_id uuid not null,                                     -- made by the app: a resend after a lost reply is ignored
  kind text not null default 'text' check (kind in ('text', 'image', 'file', 'voice', 'drawing', 'approval', 'checkpoint', 'system')),
  body text check (body is null or length(body) <= 4000),
  reply_to uuid references public.chat_messages (id),
  mentions uuid[] not null default '{}' check (cardinality(mentions) <= 20),
  attachment_id uuid references public.chat_attachments (id),
  meta jsonb not null default '{}' check (jsonb_typeof(meta) = 'object' and octet_length(meta::text) <= 4000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  unique (conversation_id, seq),
  unique (sender_id, client_id)
);
create index if not exists chat_messages_conv_seq on public.chat_messages (conversation_id, seq desc);
create index if not exists chat_messages_conv_change on public.chat_messages (conversation_id, change_seq);
create index if not exists chat_messages_search on public.chat_messages using gin (to_tsvector('simple', coalesce(body, '')));
create index if not exists chat_messages_mentions on public.chat_messages using gin (mentions);

create table if not exists public.chat_message_history (       -- the studio's record of edits and deletions
  id bigint generated always as identity primary key,
  message_id uuid not null references public.chat_messages (id),
  action text not null check (action in ('edit', 'delete')),
  old_body text,
  old_attachment_id uuid,
  by_user uuid not null,
  at timestamptz not null default now()
);

create table if not exists public.chat_reactions (
  message_id uuid not null references public.chat_messages (id),
  user_id uuid not null references public.chat_profiles (id),
  emoji text not null check (length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

create table if not exists public.chat_downloads (             -- who opened which file, and when
  attachment_id uuid not null references public.chat_attachments (id),
  user_id uuid not null references public.chat_profiles (id),
  conversation_id uuid not null references public.chat_conversations (id),
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  times integer not null default 1,
  primary key (attachment_id, user_id)
);

create table if not exists public.chat_tickets (               -- an @mention in a group or project chat
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages (id),
  conversation_id uuid not null references public.chat_conversations (id),
  assignee_id uuid not null references public.chat_profiles (id),
  status text not null default 'open' check (status in ('open', 'seen', 'done')),
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  done_at timestamptz,
  unique (message_id, assignee_id)
);
create index if not exists chat_tickets_open on public.chat_tickets (assignee_id) where status <> 'done';

create table if not exists public.chat_invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,                              -- sha-256 of the code; the code is shown once to the studio
  conversation_id uuid references public.chat_conversations (id),
  kind text not null check (kind in ('client', 'contractor', 'consultant', 'vendor')),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and email = lower(email)),   -- the account is made for this address only
  company text not null default '' check (length(company) <= 80),
  expires_at timestamptz not null,
  max_uses integer not null default 1 check (max_uses between 1 and 50),
  uses integer not null default 0,
  created_by uuid not null references public.chat_profiles (id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table if not exists public.chat_device_tokens (
  token text primary key check (length(token) between 10 and 4096),
  user_id uuid not null references public.chat_profiles (id),
  platform text not null check (platform in ('android', 'ios')),
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_blocks (
  blocker_id uuid not null references public.chat_profiles (id),
  blocked_id uuid not null references public.chat_profiles (id),
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.chat_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.chat_profiles (id),
  message_id uuid references public.chat_messages (id),
  user_id uuid references public.chat_profiles (id),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'reviewed')),
  created_at timestamptz not null default now(),
  check (message_id is not null or user_id is not null)
);

create table if not exists public.chat_push_queue (            -- read only by the push Edge Function (service role)
  id bigint generated always as identity primary key,
  message_id uuid not null references public.chat_messages (id),
  conversation_id uuid not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  attempts integer not null default 0,
  error text
);
create index if not exists chat_push_pending on public.chat_push_queue (created_at) where sent_at is null;

-- ============================================================================== helpers (used by the rules)
create or replace function public.chat_me() returns uuid language sql stable set search_path = public, pg_temp as $$
  select p.id from public.chat_profiles p where p.id = auth.uid() and p.deleted_at is null $$;
create or replace function public.chat_is_studio() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.chat_profiles p where p.id = auth.uid() and p.kind = 'studio' and p.deleted_at is null)
         and public.my_role() is not null $$;                    -- and still an active Studio OS member
create or replace function public.chat_is_member(c uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.chat_members m join public.chat_profiles p on p.id = m.user_id
                 where m.conversation_id = c and m.user_id = auth.uid() and m.left_at is null and p.deleted_at is null) $$;
create or replace function public.chat_is_admin(c uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.chat_members m where m.conversation_id = c and m.user_id = auth.uid() and m.left_at is null and m.role = 'admin') $$;
-- members read their conversations; the principal and admin also read every group and project chat (not 1:1 chats)
create or replace function public.chat_can_read(c uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.chat_is_member(c) or (public.is_boss() and public.chat_is_studio()
         and exists (select 1 from public.chat_conversations v where v.id = c and v.kind <> 'direct')) $$;
create or replace function public.chat_shares_with(other uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select other = auth.uid() or exists (select 1 from public.chat_members a join public.chat_members b on a.conversation_id = b.conversation_id
    where a.user_id = auth.uid() and b.user_id = other and a.left_at is null) $$;
create or replace function public.chat_blocked(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.chat_blocks x where (x.blocker_id = a and x.blocked_id = b) or (x.blocker_id = b and x.blocked_id = a)) $$;

-- ============================================================================== messages: order, guards, record
create or replace function public.chat_message_before() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.chat_conversations; a public.chat_attachments; me uuid := auth.uid(); internal boolean := current_setting('chat.internal', true) = '1';
begin
  if tg_op = 'INSERT' then
    -- the per-conversation counter: the row lock is held until commit, so seq order is commit order
    update public.chat_conversations set last_seq = last_seq + 1, change_seq = change_seq + 1, last_message_at = now()
     where id = new.conversation_id returning * into v;
    if not found then raise exception 'No such conversation' using errcode = '23503'; end if;
    new.seq := v.last_seq; new.change_seq := v.change_seq; new.created_at := now(); new.edited_at := null; new.deleted_at := null;
    if internal then return new; end if;
    if new.kind = 'system' then raise exception 'System messages are written by the studio only' using errcode = '42501'; end if;
    if v.kind = 'direct' and exists (select 1 from public.chat_members m where m.conversation_id = v.id and m.user_id <> new.sender_id and public.chat_blocked(new.sender_id, m.user_id)) then
      raise exception 'You cannot message this person' using errcode = '42501';
    end if;
    if new.reply_to is not null and not exists (select 1 from public.chat_messages r where r.id = new.reply_to and r.conversation_id = new.conversation_id) then
      raise exception 'A reply must quote a message from the same chat' using errcode = '23514';
    end if;
    new.mentions := coalesce(array(select distinct u from unnest(new.mentions) u join public.chat_members m on m.user_id = u and m.conversation_id = new.conversation_id and m.left_at is null where u <> new.sender_id), '{}');
    if new.kind in ('image', 'file', 'voice', 'drawing', 'checkpoint') then
      select * into a from public.chat_attachments where id = new.attachment_id;
      if not found or a.conversation_id <> new.conversation_id or a.uploader_id <> new.sender_id or a.hidden_at is not null then
        raise exception 'Attach a file uploaded to this chat' using errcode = '23514';
      end if;
      if new.kind = 'image' and a.mime not like 'image/%' or new.kind = 'voice' and a.mime not like 'audio/%' then raise exception 'File type does not match' using errcode = '23514'; end if;
      if exists (select 1 from public.chat_messages o where o.attachment_id = a.id) then raise exception 'That file is already sent' using errcode = '23514'; end if;
    elsif new.attachment_id is not null then
      raise exception 'Only file messages carry a file' using errcode = '23514';
    end if;
    if new.kind = 'drawing' then                              -- a drawing from the studio: number, revision, what for
      if not public.chat_is_studio() then raise exception 'Only the studio shares drawings' using errcode = '42501'; end if;
      new.meta := jsonb_strip_nulls(jsonb_build_object('drawing_id', new.meta ->> 'drawing_id', 'no', left(new.meta ->> 'no', 40), 'rev', left(new.meta ->> 'rev', 10), 'purpose', left(new.meta ->> 'purpose', 10)));
    elsif new.kind = 'approval' then                          -- "OK to proceed?": decided only by the studio member named
      if not exists (select 1 from public.chat_members m join public.chat_profiles p on p.id = m.user_id
                     where m.conversation_id = new.conversation_id and m.left_at is null and p.kind = 'studio' and m.user_id::text = new.meta ->> 'approver') then
        raise exception 'Choose someone from the studio to approve' using errcode = '23514';
      end if;
      if coalesce(btrim(new.body), '') = '' then raise exception 'Say what needs approving' using errcode = '23514'; end if;
      new.meta := jsonb_build_object('approver', new.meta ->> 'approver', 'status', 'pending');
    elsif new.kind = 'checkpoint' then                        -- a site photo against a Studio OS site checkpoint
      new.meta := jsonb_strip_nulls(jsonb_build_object('sitecheck_id', left(new.meta ->> 'sitecheck_id', 200)));
    else
      new.meta := '{}'::jsonb;
    end if;
    if new.kind = 'text' and coalesce(btrim(new.body), '') = '' then raise exception 'Empty message' using errcode = '23514'; end if;
    return new;
  end if;
  -- UPDATE
  if internal then return new; end if;
  if (new.id, new.conversation_id, new.seq, new.sender_id, new.client_id, new.kind, new.reply_to, new.mentions, new.attachment_id, new.created_at)
     is distinct from (old.id, old.conversation_id, old.seq, old.sender_id, old.client_id, old.kind, old.reply_to, old.mentions, old.attachment_id, old.created_at)
     or new.meta is distinct from old.meta or new.edited_at is distinct from old.edited_at then
    raise exception 'Only the text can be edited' using errcode = '42501';
  end if;
  if old.deleted_at is not null then raise exception 'This message was deleted' using errcode = '42501'; end if;
  if new.deleted_at is not null then                          -- delete for everyone: the sender, or an admin of a group
    if me <> old.sender_id and not public.chat_is_admin(old.conversation_id) then raise exception 'Only the sender or a group admin can delete this' using errcode = '42501'; end if;
    insert into public.chat_message_history (message_id, action, old_body, old_attachment_id, by_user) values (old.id, 'delete', old.body, old.attachment_id, me);
    update public.chat_attachments set hidden_at = now() where id = old.attachment_id;
    new.deleted_at := now(); new.body := null;
  elsif new.body is distinct from old.body then               -- edit: the sender, text messages, within 15 minutes
    if me <> old.sender_id then raise exception 'Only the sender can edit' using errcode = '42501'; end if;
    if old.kind <> 'text' then raise exception 'Only text messages can be edited' using errcode = '42501'; end if;
    if old.created_at < now() - interval '15 minutes' then raise exception 'Messages can be edited for 15 minutes' using errcode = '42501'; end if;
    if coalesce(btrim(new.body), '') = '' then raise exception 'Empty message' using errcode = '23514'; end if;
    insert into public.chat_message_history (message_id, action, old_body, by_user) values (old.id, 'edit', old.body, me);
    new.edited_at := now();
  else
    return new;
  end if;
  update public.chat_conversations set change_seq = change_seq + 1 where id = old.conversation_id returning change_seq into new.change_seq;
  return new;
end $$;
drop trigger if exists chat_message_before on public.chat_messages;
create trigger chat_message_before before insert or update on public.chat_messages for each row execute function public.chat_message_before();

-- tell the live chat screens (Realtime broadcast on a private topic), queue the push, raise tickets for @mentions
create or replace function public.chat_message_after() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_kind text;
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    execute 'select realtime.send($1, $2, $3, true)' using jsonb_build_object('id', new.id, 'seq', new.seq, 'change_seq', new.change_seq), lower(tg_op), 'conv:' || new.conversation_id;
  end if;
  if tg_op = 'INSERT' then
    insert into public.chat_push_queue (message_id, conversation_id) values (new.id, new.conversation_id);
    select kind into v_kind from public.chat_conversations where id = new.conversation_id;
    if v_kind <> 'direct' and cardinality(new.mentions) > 0 then
      insert into public.chat_tickets (message_id, conversation_id, assignee_id) select new.id, new.conversation_id, u from unnest(new.mentions) u on conflict do nothing;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists chat_message_after on public.chat_messages;
create trigger chat_message_after after insert or update on public.chat_messages for each row execute function public.chat_message_after();

-- a reaction moves the message forward in the sync, so other phones pick it up
create or replace function public.chat_reaction_after() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare m uuid := coalesce(new.message_id, old.message_id); c uuid; n bigint;
begin
  select conversation_id into c from public.chat_messages where id = m;
  update public.chat_conversations set change_seq = change_seq + 1 where id = c returning change_seq into n;
  perform set_config('chat.internal', '1', true);
  update public.chat_messages set change_seq = n where id = m;
  perform set_config('chat.internal', '', true);
  return null;
end $$;
drop trigger if exists chat_reaction_after on public.chat_reactions;
create trigger chat_reaction_after after insert or delete on public.chat_reactions for each row execute function public.chat_reaction_after();

create or replace function public.chat_reaction_before() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.chat_messages m where m.id = new.message_id and m.deleted_at is not null) then raise exception 'This message was deleted' using errcode = '42501'; end if;
  if (select count(*) from public.chat_reactions r where r.message_id = new.message_id and r.user_id = new.user_id) >= 3 then raise exception 'Up to three reactions per message' using errcode = '23514'; end if;
  new.created_at := now(); return new;
end $$;
drop trigger if exists chat_reaction_before on public.chat_reactions;
create trigger chat_reaction_before before insert on public.chat_reactions for each row execute function public.chat_reaction_before();

-- ============================================================================== actions (the app calls these; tables are read-only otherwise)
-- studio staff get their chat profile from Studio OS on first sign-in
create or replace function public.chat_ensure_profile(p_display_name text default null) returns public.chat_profiles language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.chat_profiles; m public.members;
begin
  select * into p from public.chat_profiles where id = auth.uid();
  if found then return p; end if;
  select * into m from public.members where email = public.my_email() and active;
  if not found or public.my_role() is null then raise exception 'Ask the studio for an invite' using errcode = '42501'; end if;
  insert into public.chat_profiles (id, display_name, kind, company, team_id)
  values (auth.uid(), left(coalesce(nullif(btrim(p_display_name), ''), m.name, split_part(m.email, '@', 1)), 60), 'studio', 'Haarsha Architects', m.team_id) returning * into p;
  return p;
end $$;

create or replace function public.chat_start_direct(p_other uuid) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.chat_me(); k text; c uuid; ok boolean;
begin
  if me is null or p_other is null or p_other = me then raise exception 'Choose someone else' using errcode = '23514'; end if;
  select (me_p.kind = 'studio' or o.kind = 'studio') into ok from public.chat_profiles me_p, public.chat_profiles o where me_p.id = me and o.id = p_other and o.deleted_at is null;
  if not coalesce(ok, false) then raise exception 'Direct chats are with someone from the studio' using errcode = '42501'; end if;
  if not public.chat_is_studio() and not public.chat_shares_with(p_other) then raise exception 'You can message people from your projects' using errcode = '42501'; end if;
  if public.chat_blocked(me, p_other) then raise exception 'You cannot message this person' using errcode = '42501'; end if;
  k := least(me::text, p_other::text) || ':' || greatest(me::text, p_other::text);
  select id into c from public.chat_conversations where direct_key = k;
  if c is null then
    insert into public.chat_conversations (kind, direct_key, created_by) values ('direct', k, me) on conflict (direct_key) do nothing returning id into c;
    if c is null then select id into c from public.chat_conversations where direct_key = k; end if;
    insert into public.chat_members (conversation_id, user_id, role) values (c, me, 'member'), (c, p_other, 'member') on conflict do nothing;
  end if;
  update public.chat_members set left_at = null where conversation_id = c and user_id in (me, p_other) and left_at is not null;
  return c;
end $$;

create or replace function public.chat_create_group(p_kind text, p_title text, p_project_id text, p_members uuid[]) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.chat_me(); c uuid;
begin
  if not public.chat_is_studio() then raise exception 'Groups are started by the studio' using errcode = '42501'; end if;
  if p_kind not in ('group', 'project') then raise exception 'Choose a group or a project chat' using errcode = '23514'; end if;
  if p_kind = 'project' and not exists (select 1 from public.records r where r.collection = 'projects' and r.id = p_project_id) then raise exception 'No such project' using errcode = '23503'; end if;
  if cardinality(coalesce(p_members, '{}')) > 255 then raise exception 'Up to 256 people in a group' using errcode = '23514'; end if;
  insert into public.chat_conversations (kind, title, project_id, created_by) values (p_kind, left(btrim(p_title), 80), case when p_kind = 'project' then p_project_id end, me) returning id into c;
  insert into public.chat_members (conversation_id, user_id, role) values (c, me, 'admin');
  insert into public.chat_members (conversation_id, user_id) select c, u from unnest(coalesce(p_members, '{}')) u join public.chat_profiles p on p.id = u and p.deleted_at is null where u <> me on conflict do nothing;
  return c;
end $$;

create or replace function public.chat_add_members(p_conv uuid, p_users uuid[]) returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  if not public.chat_is_admin(p_conv) then raise exception 'Only a group admin can add people' using errcode = '42501'; end if;
  if (select kind from public.chat_conversations where id = p_conv) = 'direct' then raise exception 'Start a group to add more people' using errcode = '23514'; end if;
  if (select count(*) from public.chat_members where conversation_id = p_conv and left_at is null) + cardinality(p_users) > 256 then raise exception 'Up to 256 people in a group' using errcode = '23514'; end if;
  insert into public.chat_members (conversation_id, user_id) select p_conv, u from unnest(p_users) u join public.chat_profiles p on p.id = u and p.deleted_at is null
  on conflict (conversation_id, user_id) do update set left_at = null, joined_at = now() where public.chat_members.left_at is not null;
  get diagnostics n = row_count; return n;
end $$;

create or replace function public.chat_remove_member(p_conv uuid, p_user uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_user <> auth.uid() and not public.chat_is_admin(p_conv) then raise exception 'Only a group admin can remove people' using errcode = '42501'; end if;
  if (select kind from public.chat_conversations where id = p_conv) = 'direct' and p_user <> auth.uid() then raise exception 'Not in a 1:1 chat' using errcode = '42501'; end if;
  update public.chat_members set left_at = now(), role = 'member' where conversation_id = p_conv and user_id = p_user and left_at is null;
  if not exists (select 1 from public.chat_members where conversation_id = p_conv and left_at is null and role = 'admin') then   -- never leave a group without an admin
    update public.chat_members set role = 'admin' where (conversation_id, user_id) = (select conversation_id, user_id from public.chat_members
      where conversation_id = p_conv and left_at is null order by joined_at limit 1);
  end if;
end $$;

create or replace function public.chat_set_role(p_conv uuid, p_user uuid, p_role text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.chat_is_admin(p_conv) then raise exception 'Only a group admin can change roles' using errcode = '42501'; end if;
  if p_role not in ('admin', 'member') then raise exception 'Admin or member' using errcode = '23514'; end if;
  update public.chat_members set role = p_role where conversation_id = p_conv and user_id = p_user and left_at is null;
  if not exists (select 1 from public.chat_members where conversation_id = p_conv and left_at is null and role = 'admin') then raise exception 'A group needs at least one admin' using errcode = '23514'; end if;
end $$;

create or replace function public.chat_update_group(p_conv uuid, p_title text, p_avatar_path text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.chat_is_admin(p_conv) then raise exception 'Only a group admin can change this' using errcode = '42501'; end if;
  update public.chat_conversations set title = coalesce(left(nullif(btrim(p_title), ''), 80), title), avatar_path = coalesce(p_avatar_path, avatar_path) where id = p_conv and kind <> 'direct';
end $$;

create or replace function public.chat_mark(p_conv uuid, p_read_seq bigint, p_delivered_seq bigint) returns void language sql security definer set search_path = public, pg_temp as $$
  update public.chat_members m set last_read_seq = greatest(m.last_read_seq, least(coalesce(p_read_seq, 0), v.last_seq)),
         last_delivered_seq = greatest(m.last_delivered_seq, least(greatest(coalesce(p_delivered_seq, 0), coalesce(p_read_seq, 0)), v.last_seq))
    from public.chat_conversations v where v.id = p_conv and m.conversation_id = p_conv and m.user_id = auth.uid() and m.left_at is null $$;

create or replace function public.chat_mute(p_conv uuid, p_until timestamptz) returns void language sql security definer set search_path = public, pg_temp as $$
  update public.chat_members set muted_until = case when p_until > now() then least(p_until, now() + interval '10 years') end
   where conversation_id = p_conv and user_id = auth.uid() and left_at is null $$;

create or replace function public.chat_seen(p_show boolean default null) returns void language sql security definer set search_path = public, pg_temp as $$
  update public.chat_profiles set last_seen_at = now(), show_last_seen = coalesce(p_show, show_last_seen) where id = auth.uid() and deleted_at is null $$;
-- last seen, only for someone you share a chat with, and only if both of you show it (as on WhatsApp)
create or replace function public.chat_last_seen(p_user uuid) returns timestamptz language sql stable security definer set search_path = public, pg_temp as $$
  select o.last_seen_at from public.chat_profiles o, public.chat_profiles me
   where o.id = p_user and me.id = auth.uid() and o.show_last_seen and me.show_last_seen and o.deleted_at is null and public.chat_shares_with(p_user) $$;

create or replace function public.chat_ticket_set(p_ticket uuid, p_status text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_status not in ('seen', 'done') then raise exception 'Seen or done' using errcode = '23514'; end if;
  update public.chat_tickets set status = p_status, seen_at = coalesce(seen_at, now()), done_at = case when p_status = 'done' then now() end
   where id = p_ticket and assignee_id = auth.uid() and status <> 'done';
  if not found then raise exception 'Not your open ticket' using errcode = '42501'; end if;
end $$;

create or replace function public.chat_decide(p_message uuid, p_decision text, p_note text default null) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.chat_messages;
begin
  if p_decision not in ('approved', 'declined') then raise exception 'Approve or decline' using errcode = '23514'; end if;
  select * into m from public.chat_messages where id = p_message and kind = 'approval' and deleted_at is null;
  if not found or m.meta ->> 'approver' <> auth.uid()::text or not public.chat_is_member(m.conversation_id) or not public.chat_is_studio() then
    raise exception 'Only the person asked can decide this' using errcode = '42501';
  end if;
  if m.meta ->> 'status' <> 'pending' then raise exception 'Already decided' using errcode = '23514'; end if;
  perform set_config('chat.internal', '1', true);
  update public.chat_messages set meta = meta || jsonb_build_object('status', p_decision, 'decided_at', now(), 'note', left(coalesce(p_note, ''), 300)),
         change_seq = (select change_seq + 1 from public.chat_conversations where id = m.conversation_id) where id = p_message;
  update public.chat_conversations set change_seq = change_seq + 1 where id = m.conversation_id;
  perform set_config('chat.internal', '', true);
end $$;

-- the studio invites an outside person: the plain code is returned once; only its hash is stored
create or replace function public.chat_create_invite(p_conv uuid, p_kind text, p_email text, p_company text, p_days integer default 7, p_uses integer default 1)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare code text := upper(substr(translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=0O1Il', ''), 1, 10));
begin
  if not public.chat_is_studio() then raise exception 'Invites come from the studio' using errcode = '42501'; end if;
  if p_conv is not null and not (public.chat_is_admin(p_conv) or public.is_boss()) then raise exception 'Only a group admin can invite to this chat' using errcode = '42501'; end if;
  if coalesce(btrim(p_email), '') = '' then raise exception 'Enter the person''s email: the invite works only for that address' using errcode = '23514'; end if;
  if length(code) < 10 then code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10)); end if;
  insert into public.chat_invites (code_hash, conversation_id, kind, email, company, expires_at, max_uses, created_by)
  values (encode(extensions.digest(code, 'sha256'), 'hex'), p_conv, p_kind, lower(btrim(p_email)), left(coalesce(p_company, ''), 80),
          now() + make_interval(days => least(greatest(coalesce(p_days, 7), 1), 30)), least(greatest(coalesce(p_uses, 1), 1), 50), auth.uid());
  return code;
end $$;

-- ============================================================================== rules (row level security)
alter table public.chat_profiles enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_members enable row level security;
alter table public.chat_attachments enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_message_history enable row level security;
alter table public.chat_reactions enable row level security;
alter table public.chat_downloads enable row level security;
alter table public.chat_tickets enable row level security;
alter table public.chat_invites enable row level security;
alter table public.chat_device_tokens enable row level security;
alter table public.chat_blocks enable row level security;
alter table public.chat_reports enable row level security;
alter table public.chat_push_queue enable row level security;

revoke all on public.chat_profiles, public.chat_conversations, public.chat_members, public.chat_attachments, public.chat_messages, public.chat_message_history,
  public.chat_reactions, public.chat_downloads, public.chat_tickets, public.chat_invites, public.chat_device_tokens, public.chat_blocks,
  public.chat_reports, public.chat_push_queue from anon, authenticated;

-- profiles: people you share a chat with (the studio sees all); last seen only through chat_last_seen
grant select (id, display_name, about, avatar_path, kind, company, created_at, deleted_at) on public.chat_profiles to authenticated;
grant update (display_name, about, avatar_path, show_last_seen) on public.chat_profiles to authenticated;
drop policy if exists chat_profiles_read on public.chat_profiles;
create policy chat_profiles_read on public.chat_profiles for select to authenticated using (public.chat_shares_with(id) or public.chat_is_studio());
drop policy if exists chat_profiles_edit on public.chat_profiles;
create policy chat_profiles_edit on public.chat_profiles for update to authenticated using (id = auth.uid() and deleted_at is null) with check (id = auth.uid());

grant select on public.chat_conversations, public.chat_members to authenticated;
drop policy if exists chat_conv_read on public.chat_conversations;
create policy chat_conv_read on public.chat_conversations for select to authenticated using (public.chat_can_read(id));
drop policy if exists chat_members_read on public.chat_members;
create policy chat_members_read on public.chat_members for select to authenticated using (public.chat_can_read(conversation_id));

grant select, insert (id, conversation_id, sender_id, client_id, kind, body, reply_to, mentions, attachment_id, meta), update (body, deleted_at) on public.chat_messages to authenticated;
drop policy if exists chat_msg_read on public.chat_messages;
create policy chat_msg_read on public.chat_messages for select to authenticated using (public.chat_can_read(conversation_id));
drop policy if exists chat_msg_send on public.chat_messages;
create policy chat_msg_send on public.chat_messages for insert to authenticated with check (sender_id = auth.uid() and public.chat_me() is not null and public.chat_is_member(conversation_id));
drop policy if exists chat_msg_change on public.chat_messages;
create policy chat_msg_change on public.chat_messages for update to authenticated using (public.chat_is_member(conversation_id)) with check (public.chat_is_member(conversation_id));

grant select on public.chat_message_history to authenticated;
drop policy if exists chat_hist_read on public.chat_message_history;
create policy chat_hist_read on public.chat_message_history for select to authenticated using (public.is_boss() and public.chat_is_studio());

grant select, insert, delete on public.chat_reactions to authenticated;
drop policy if exists chat_react_read on public.chat_reactions;
create policy chat_react_read on public.chat_reactions for select to authenticated using (public.chat_can_read((select m.conversation_id from public.chat_messages m where m.id = message_id)));
drop policy if exists chat_react_add on public.chat_reactions;
create policy chat_react_add on public.chat_reactions for insert to authenticated with check (user_id = auth.uid() and public.chat_is_member((select m.conversation_id from public.chat_messages m where m.id = message_id)));
drop policy if exists chat_react_remove on public.chat_reactions;
create policy chat_react_remove on public.chat_reactions for delete to authenticated using (user_id = auth.uid());

grant select, insert (id, conversation_id, uploader_id, path, mime, bytes, name, width, height, duration_ms) on public.chat_attachments to authenticated;
drop policy if exists chat_att_read on public.chat_attachments;
create policy chat_att_read on public.chat_attachments for select to authenticated using (public.chat_can_read(conversation_id) and (hidden_at is null or (public.is_boss() and public.chat_is_studio())));
drop policy if exists chat_att_add on public.chat_attachments;
create policy chat_att_add on public.chat_attachments for insert to authenticated with check (uploader_id = auth.uid() and public.chat_is_member(conversation_id));

grant select on public.chat_downloads to authenticated;                     -- written by the file-link Edge Function
drop policy if exists chat_dl_read on public.chat_downloads;
create policy chat_dl_read on public.chat_downloads for select to authenticated using (user_id = auth.uid() or (public.chat_is_studio() and public.chat_can_read(conversation_id)));

grant select on public.chat_tickets to authenticated;
drop policy if exists chat_tk_read on public.chat_tickets;
create policy chat_tk_read on public.chat_tickets for select to authenticated using (public.chat_can_read(conversation_id));

grant select on public.chat_invites to authenticated;
drop policy if exists chat_inv_read on public.chat_invites;
create policy chat_inv_read on public.chat_invites for select to authenticated using (public.chat_is_studio());

grant select, insert, update, delete on public.chat_device_tokens to authenticated;
drop policy if exists chat_tok_own on public.chat_device_tokens;
create policy chat_tok_own on public.chat_device_tokens for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, delete on public.chat_blocks to authenticated;
drop policy if exists chat_block_own on public.chat_blocks;
create policy chat_block_own on public.chat_blocks for all to authenticated using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

grant select, insert (reporter_id, message_id, user_id, reason) on public.chat_reports to authenticated;
drop policy if exists chat_rep_read on public.chat_reports;
create policy chat_rep_read on public.chat_reports for select to authenticated using (reporter_id = auth.uid() or (public.is_boss() and public.chat_is_studio()));
drop policy if exists chat_rep_add on public.chat_reports;
create policy chat_rep_add on public.chat_reports for insert to authenticated with check (reporter_id = auth.uid() and public.chat_me() is not null);
-- chat_push_queue: no policies, so only the service role (the push Edge Function) reads it

revoke execute on function public.chat_message_before(), public.chat_message_after(), public.chat_reaction_after(), public.chat_reaction_before() from public, anon, authenticated;
revoke execute on function public.chat_me(), public.chat_is_studio(), public.chat_is_member(uuid), public.chat_is_admin(uuid), public.chat_can_read(uuid),
  public.chat_shares_with(uuid), public.chat_blocked(uuid, uuid), public.chat_ensure_profile(text), public.chat_start_direct(uuid),
  public.chat_create_group(text, text, text, uuid[]), public.chat_add_members(uuid, uuid[]), public.chat_remove_member(uuid, uuid), public.chat_set_role(uuid, uuid, text),
  public.chat_update_group(uuid, text, text), public.chat_mark(uuid, bigint, bigint), public.chat_mute(uuid, timestamptz), public.chat_seen(boolean),
  public.chat_last_seen(uuid), public.chat_ticket_set(uuid, text), public.chat_decide(uuid, text, text),
  public.chat_create_invite(uuid, text, text, text, integer, integer) from public, anon;
grant execute on function public.chat_me(), public.chat_is_studio(), public.chat_is_member(uuid), public.chat_is_admin(uuid), public.chat_can_read(uuid),
  public.chat_shares_with(uuid), public.chat_blocked(uuid, uuid), public.chat_ensure_profile(text), public.chat_start_direct(uuid),
  public.chat_create_group(text, text, text, uuid[]), public.chat_add_members(uuid, uuid[]), public.chat_remove_member(uuid, uuid), public.chat_set_role(uuid, uuid, text),
  public.chat_update_group(uuid, text, text), public.chat_mark(uuid, bigint, bigint), public.chat_mute(uuid, timestamptz), public.chat_seen(boolean),
  public.chat_last_seen(uuid), public.chat_ticket_set(uuid, text), public.chat_decide(uuid, text, text),
  public.chat_create_invite(uuid, text, text, text, integer, integer) to authenticated, service_role;

-- ============================================================================== file storage
-- chat-media: private, 25 MB a file, no web page or script types. Members upload into their chat's folder after
-- registering the file (chat_attachments); nobody reads it directly: the chat-file-link Edge Function signs short links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 26214400, array['image/jpeg', 'image/webp', 'image/png', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/opus',
  'application/pdf', 'application/zip', 'text/plain', 'text/csv', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'image/vnd.dwg', 'application/acad', 'image/vnd.dxf', 'video/mp4'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- chat-avatars: private, 1 MB, images only; anyone signed in can see avatars, each person writes only their own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-avatars', 'chat-avatars', false, 1048576, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists chat_media_upload on storage.objects;
create policy chat_media_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'chat-media' and split_part(name, '/', 1) = 'conv' and split_part(name, '/', 2) ~ '^[0-9a-f-]{36}$'
  and public.chat_is_member(split_part(name, '/', 2)::uuid)
  and exists (select 1 from public.chat_attachments a where a.path = objects.name and a.uploader_id = auth.uid() and a.hidden_at is null));
drop policy if exists chat_avatar_read on storage.objects;
create policy chat_avatar_read on storage.objects for select to authenticated using (bucket_id = 'chat-avatars' and public.chat_me() is not null);
drop policy if exists chat_avatar_write on storage.objects;
create policy chat_avatar_write on storage.objects for insert to authenticated with check (bucket_id = 'chat-avatars' and split_part(name, '/', 1) = auth.uid()::text and split_part(name, '/', 3) = '');
drop policy if exists chat_avatar_replace on storage.objects;
create policy chat_avatar_replace on storage.objects for update to authenticated using (bucket_id = 'chat-avatars' and split_part(name, '/', 1) = auth.uid()::text)
  with check (bucket_id = 'chat-avatars' and split_part(name, '/', 1) = auth.uid()::text and split_part(name, '/', 3) = '');

-- ============================================================================== live updates (Realtime, private channels)
-- The database announces each change on the topic conv:<id>; only members can listen. Members may also send
-- "typing" broadcasts on their chat's topic (the app sends at most one every 3 seconds). Runs only where Realtime exists.
do $$ begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists chat_rt_listen on realtime.messages';
    execute $p$create policy chat_rt_listen on realtime.messages for select to authenticated using (
      realtime.topic() ~ '^conv:[0-9a-f-]{36}$' and public.chat_can_read(substr(realtime.topic(), 6)::uuid))$p$;
    execute 'drop policy if exists chat_rt_typing on realtime.messages';
    execute $p$create policy chat_rt_typing on realtime.messages for insert to authenticated with check (
      realtime.topic() ~ '^conv:[0-9a-f-]{36}$' and public.chat_is_member(substr(realtime.topic(), 6)::uuid) and extension = 'broadcast')$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- UNDO (removes the chat app and everything in it):
--   drop policy if exists chat_rt_listen on realtime.messages; drop policy if exists chat_rt_typing on realtime.messages;
--   drop policy if exists chat_media_upload on storage.objects; drop policy if exists chat_avatar_read on storage.objects;
--   drop policy if exists chat_avatar_write on storage.objects; drop policy if exists chat_avatar_replace on storage.objects;
--   (empty the chat-media and chat-avatars buckets in the dashboard, then) delete from storage.buckets where id in ('chat-media','chat-avatars');
--   drop table if exists public.chat_push_queue, public.chat_reports, public.chat_blocks, public.chat_device_tokens, public.chat_invites,
--     public.chat_tickets, public.chat_downloads, public.chat_reactions, public.chat_message_history, public.chat_messages,
--     public.chat_attachments, public.chat_members, public.chat_conversations, public.chat_profiles cascade;
--   drop function if exists public.chat_me, public.chat_is_studio, public.chat_is_member, public.chat_is_admin, public.chat_can_read,
--     public.chat_shares_with, public.chat_blocked, public.chat_message_before, public.chat_message_after, public.chat_reaction_after,
--     public.chat_reaction_before, public.chat_ensure_profile, public.chat_start_direct, public.chat_create_group, public.chat_add_members,
--     public.chat_remove_member, public.chat_set_role, public.chat_update_group, public.chat_mark, public.chat_mute, public.chat_seen,
--     public.chat_last_seen, public.chat_ticket_set, public.chat_decide, public.chat_create_invite;
