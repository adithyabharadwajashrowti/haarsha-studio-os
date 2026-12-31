-- 0012: joins the dashboard to the chat app, and the rest of what Harsha asked for on 30 Dec. Apply after 0011.
-- Additive: nothing existing is changed or removed.
--   1. studio staff find each other's chat profiles, and join or start a project's chat from the dashboard
--   2. contractors see the open site checkpoints of their project in the app and send a photo against one;
--      the photo marks the checkpoint "received" in Studio OS by itself
--   3. proof of drawing release: which drawings went to the project chat, and who opened each one, when
--   4. storage used, per project (the principal plans for 4-5 GB a project)
--   5. a log of email sent from the studio's address

-- 1 -------------------------------------------------------------------------------------------------------------
-- studio staff: the chat profile of each team member (only people who have opened the dashboard or the app have one)
create or replace function public.chat_team_profiles() returns table (team_id text, id uuid, name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.team_id, p.id, p.display_name from public.chat_profiles p
   where public.chat_is_studio() and p.kind = 'studio' and p.team_id is not null and p.deleted_at is null $$;

-- may this studio member open the project's chat: the principal, or someone on the project's team or leading it
create or replace function public.chat_on_project(p_pid text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.chat_is_studio() and (public.is_boss() or public.on_project_team(p_pid) or exists (
    select 1 from public.records r where r.collection = 'projects' and r.id = p_pid
       and public.my_team_id() in (r.data ->> 'projLead', r.data ->> 'deputy', r.data ->> 'principal', r.data -> 'cover' ->> 'acting'))) $$;

create or replace function public.chat_project_conv(p_pid text) returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select c.id from public.chat_conversations c where c.kind = 'project' and c.project_id = p_pid and public.chat_on_project(p_pid)
   order by c.created_at limit 1 $$;

-- join the project's chat (made on first use, named after the project). The principal and the project's lead, deputy
-- or acting cover join as admins, so they can add and invite people; the rest of the team as members.
create or replace function public.chat_join_project(p_pid text) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.chat_me(); c uuid; p jsonb; lead boolean;
begin
  if me is null then raise exception 'Open the chat once so your profile is made' using errcode = '42501'; end if;
  if not public.chat_on_project(p_pid) then raise exception 'You are not on this project' using errcode = '42501'; end if;
  select r.data into p from public.records r where r.collection = 'projects' and r.id = p_pid;
  if p is null then raise exception 'No such project' using errcode = '23503'; end if;
  lead := public.is_boss() or public.my_team_id() in (p ->> 'projLead', p ->> 'deputy', p -> 'cover' ->> 'acting');
  perform pg_advisory_xact_lock(hashtext('chat_project:' || p_pid));                 -- two people opening it at once get one chat
  select id into c from public.chat_conversations where kind = 'project' and project_id = p_pid order by created_at limit 1;
  if c is null then
    insert into public.chat_conversations (kind, title, project_id, created_by)
    values ('project', left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Project chat'), 80), p_pid, me) returning id into c;
  end if;
  insert into public.chat_members (conversation_id, user_id, role) values (c, me, case when lead then 'admin' else 'member' end)
  on conflict (conversation_id, user_id) do update set left_at = null,
     role = case when lead then 'admin' else public.chat_members.role end
   where public.chat_members.left_at is not null or (lead and public.chat_members.role <> 'admin');
  return c;
end $$;

-- 2 -------------------------------------------------------------------------------------------------------------
-- the checkpoints still open on the project of a chat, for everyone in that chat (the contractor sends photos against them)
create or replace function public.chat_site_checks(p_conv uuid) returns setof jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', r.id, 'no', r.data ->> 'no', 'title', r.data ->> 'title', 'rev', r.data ->> 'rev', 'k', r.data -> 'k',
                            't', r.data ->> 't', 'status', r.data ->> 'status', 'note', coalesce(r.data ->> 'note', ''), 'kind', r.data ->> 'kind')
    from public.records r join public.chat_conversations c on c.id = p_conv and c.kind = 'project'
   where public.chat_is_member(p_conv) and r.collection = 'sitechecks' and r.data ->> 'pid' = c.project_id
     and coalesce(r.data ->> 'status', 'Waiting') in ('Waiting', 'Redo', 'Received')
   order by r.data ->> 'no', (r.data ->> 'k')::numeric nulls last $$;

-- a site photo must name a checkpoint of this chat's own project
create or replace function public.chat_checkpoint_before() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.kind <> 'checkpoint' or current_setting('chat.internal', true) = '1' then return new; end if;
  if not exists (select 1 from public.records r join public.chat_conversations c on c.id = new.conversation_id and c.kind = 'project'
                  where r.collection = 'sitechecks' and r.id = new.meta ->> 'sitecheck_id' and r.data ->> 'pid' = c.project_id
                    and coalesce(r.data ->> 'status', 'Waiting') <> 'Approved') then
    raise exception 'Choose an open checkpoint of this project' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists chat_checkpoint_before on public.chat_messages;
create trigger chat_checkpoint_before before insert on public.chat_messages for each row execute function public.chat_checkpoint_before();

-- and it marks the checkpoint "received" in Studio OS, with the photo listed for review
create or replace function public.chat_checkpoint_after() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare who text;
begin
  if new.kind <> 'checkpoint' then return null; end if;
  select coalesce(nullif(company, ''), display_name) || case when company <> '' then ' (' || display_name || ')' else '' end into who
    from public.chat_profiles where id = new.sender_id;
  update public.records set data = data
      || jsonb_build_object('status', case when data ->> 'status' = 'Approved' then 'Approved' else 'Received' end,
                            'sentAt', to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI'), 'sentByName', coalesce(who, 'App'))
      || jsonb_build_object('appPhotos', coalesce(data -> 'appPhotos', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
           'msg', new.id, 'att', new.attachment_id, 'by', coalesce(who, 'App'), 'at', to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI'),
           'note', left(coalesce(new.body, ''), 300))))
   where collection = 'sitechecks' and id = new.meta ->> 'sitecheck_id';
  return null;
end $$;
drop trigger if exists chat_checkpoint_after on public.chat_messages;
create trigger chat_checkpoint_after after insert on public.chat_messages for each row execute function public.chat_checkpoint_after();

-- 3 -------------------------------------------------------------------------------------------------------------
-- every drawing sent to the project's chat, and who in the chat opened it (first and last time, how often)
create or replace function public.chat_drawing_receipts(p_pid text) returns setof jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('msg', m.id, 'drawing_id', m.meta ->> 'drawing_id', 'no', m.meta ->> 'no', 'rev', m.meta ->> 'rev', 'purpose', m.meta ->> 'purpose',
           'sent', m.created_at, 'by', s.display_name, 'deleted', m.deleted_at is not null,
           'opened', coalesce((select jsonb_agg(jsonb_build_object('name', p.display_name, 'kind', p.kind, 'company', p.company, 'first', d.first_at, 'last', d.last_at, 'times', d.times) order by d.first_at)
                                 from public.chat_downloads d join public.chat_profiles p on p.id = d.user_id
                                where d.attachment_id = m.attachment_id and d.user_id <> m.sender_id), '[]'::jsonb))
    from public.chat_messages m join public.chat_conversations c on c.id = m.conversation_id and c.kind = 'project' and c.project_id = p_pid
    join public.chat_profiles s on s.id = m.sender_id
   where public.chat_on_project(p_pid) and m.kind = 'drawing'
   order by m.created_at desc limit 500 $$;

-- 4 -------------------------------------------------------------------------------------------------------------
-- storage used: by space, and studio documents by project (the principal only)
create or replace function public.studio_storage_usage() returns jsonb language plpgsql stable security definer set search_path = public, storage, pg_temp as $$
declare out jsonb;
begin
  if not public.is_boss() then raise exception 'Only the principal can see this' using errcode = '42501'; end if;
  select jsonb_build_object(
    'buckets', coalesce((select jsonb_agg(jsonb_build_object('bucket', bucket_id, 'files', n, 'bytes', b) order by b desc)
                           from (select bucket_id, count(*) n, coalesce(sum((metadata ->> 'size')::bigint), 0) b from storage.objects group by bucket_id) x), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('pid', pid, 'files', n, 'bytes', b) order by b desc)
                            from (select coalesce(d.data ->> 'pid', '') pid, count(*) n, coalesce(sum((o.metadata ->> 'size')::bigint), 0) b
                                    from storage.objects o left join public.records d on d.collection = 'docs' and d.id = split_part(o.name, '/', 2)
                                   where o.bucket_id = 'studio-docs' group by 1) y), '[]'::jsonb),
    'chats', coalesce((select jsonb_agg(jsonb_build_object('pid', pid, 'files', n, 'bytes', b) order by b desc)
                         from (select coalesce(c.project_id, '') pid, count(*) n, coalesce(sum((o.metadata ->> 'size')::bigint), 0) b
                                 from storage.objects o left join public.chat_conversations c on c.id::text = split_part(o.name, '/', 2)
                                where o.bucket_id = 'chat-media' group by 1) z), '[]'::jsonb)) into out;
  return out;
end $$;

-- 5 -------------------------------------------------------------------------------------------------------------
-- email sent from the studio's address (the send-mail Edge Function writes here; the principal reads it)
create table if not exists public.mail_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  by_email text not null,
  to_email text not null,
  subject text not null default '',
  pid text,
  status text not null check (status in ('sent', 'failed')),
  provider_id text,
  error text
);
create index if not exists mail_log_by_at on public.mail_log (by_email, at desc);
alter table public.mail_log enable row level security;
revoke all on public.mail_log from anon, authenticated;
grant select on public.mail_log to authenticated;
drop policy if exists mail_log_read on public.mail_log;
create policy mail_log_read on public.mail_log for select to authenticated using (public.is_boss());

revoke execute on function public.chat_team_profiles(), public.chat_on_project(text), public.chat_project_conv(text), public.chat_join_project(text),
  public.chat_site_checks(uuid), public.chat_drawing_receipts(text), public.studio_storage_usage() from public, anon;
grant execute on function public.chat_team_profiles(), public.chat_on_project(text), public.chat_project_conv(text), public.chat_join_project(text),
  public.chat_site_checks(uuid), public.chat_drawing_receipts(text), public.studio_storage_usage() to authenticated, service_role;
revoke execute on function public.chat_checkpoint_before(), public.chat_checkpoint_after() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- UNDO:
--   drop trigger if exists chat_checkpoint_before on public.chat_messages; drop trigger if exists chat_checkpoint_after on public.chat_messages;
--   drop function if exists public.chat_checkpoint_before(), public.chat_checkpoint_after(), public.chat_team_profiles(),
--     public.chat_project_conv(text), public.chat_join_project(text), public.chat_site_checks(uuid), public.chat_drawing_receipts(text),
--     public.studio_storage_usage(), public.chat_on_project(text);
--   drop table if exists public.mail_log;
