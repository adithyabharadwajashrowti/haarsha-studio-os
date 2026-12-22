-- 0006: production readiness, before the studio's real data is loaded.
-- Adds rules and tables only. Nothing is deleted, truncated or rewritten.
--
-- 1. A snapshot of every table, taken before anything else (schema "backup", not reachable from the website or apps)
-- 2. Narrower grants: the public website key can only send enquiries and PC reports, never read or empty tables
-- 3. A role only counts when the sign-in's email address is confirmed and belongs to that sign-in
-- 4. Project fees live in their own restricted collection ("projfees"), so staff without finance access
--    never receive them, even by inspecting the app
-- 5. Studio documents and drawings: a private storage bucket whose rules follow each document's "Who can see it"
-- 6. Document records follow the same rule, and only the principal or admin can change who sees a document
-- 7. Website enquiries from a phone number the studio already has are added to that client instead of a new one
-- 8. Changes to the team list are written to the audit log, like every other change
-- 9. An import log, and every imported record carries the batch it came from, so a batch can be undone
-- 10. Indexes for sync and the audit log

-- 1 ---------------------------------------------------------------------------------------------
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;
create table if not exists backup.snap_20261223_records   as table public.records;
create table if not exists backup.snap_20261223_members   as table public.members;
create table if not exists backup.snap_20261223_enquiries as table public.enquiries;
create table if not exists backup.snap_20261223_audit_log as table public.audit_log;
create table if not exists backup.snap_20261223_si_jobs   as table public.si_jobs;
create table if not exists backup.snap_20261223_wa_inbox  as table public.wa_inbox;

-- 2 ---------------------------------------------------------------------------------------------
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke all on public.records, public.members, public.audit_log, public.si_jobs, public.wa_inbox from anon;
revoke select, update, delete on public.enquiries from anon;
grant insert on public.enquiries to anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;

-- 3 ---------------------------------------------------------------------------------------------
create or replace function public.my_role() returns text language sql stable security definer set search_path to 'public' as $$
  select m.role from public.members m
  join auth.users u on u.id = auth.uid() and lower(u.email) = m.email and u.email_confirmed_at is not null
  where m.email = public.my_email() and m.active
$$;
create or replace function public.my_team_id() returns text language sql stable security definer set search_path to 'public' as $$
  select m.team_id from public.members m
  join auth.users u on u.id = auth.uid() and lower(u.email) = m.email and u.email_confirmed_at is not null
  where m.email = public.my_email() and m.active
$$;

-- 4 ---------------------------------------------------------------------------------------------
create or replace function public.can_read(col text) returns boolean language sql stable set search_path to 'public' as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages','projfees') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col in ('pcusage','pcdevices') then public.is_boss()
    else true
  end
$$;
create or replace function public.can_write(col text) returns boolean language sql stable set search_path to 'public' as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages','projfees') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col in ('pcusage','pcdevices','team','groups') then public.is_boss()
    else true
  end
$$;

-- a project row never stores its fee. Older copies of the app that still send it are handled here:
-- the fee moves to "projfees" when the sender may change fees (or the studio's own import), otherwise it is dropped
create or replace function public.projects_fee_split() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.collection = 'projects' and new.data ? 'fee' then
    if auth.uid() is null or public.can_write('projfees') then
      insert into public.records as r (collection, id, data)
      values ('projfees', new.id, jsonb_build_object('id', new.id, 'fee', new.data -> 'fee'))
      on conflict (collection, id) do update set data = r.data || excluded.data;
    end if;
    new.data := new.data - 'fee';
  end if;
  return new;
end $$;
drop trigger if exists projects_fee_split on public.records;
create trigger projects_fee_split before insert or update on public.records for each row execute function public.projects_fee_split();

-- 5 and 6 ---------------------------------------------------------------------------------------
-- the same rule the app uses: whole studio; project team (or no project), plus senior architects and accounts;
-- principal and admin only. Site inspectors never see studio documents.
create or replace function public.on_project_team(pid text) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.records p where p.collection = 'projects' and p.id = pid and p.data -> 'team' ? public.my_team_id())
$$;
create or replace function public.can_read_doc(d jsonb) returns boolean language sql stable set search_path to 'public' as $$
  select case
    when public.my_role() is null or public.my_role() = 'Site Inspector' then false
    when public.is_boss() then true
    when coalesce(d ->> 'access', 'Project team') = 'Whole studio' then true
    when coalesce(d ->> 'access', 'Project team') = 'Project team' then
      coalesce(d ->> 'pid', '') = ''
      or public.my_role() in ('Senior Architect', 'Accounts Manager')
      or public.on_project_team(d ->> 'pid')
    else false
  end
$$;
create or replace function public.can_read_row(col text, d jsonb) returns boolean language sql stable set search_path to 'public' as $$
  select case
    when public.my_role() is null then false
    when public.my_role() = 'Site Inspector' then
      case
        when col in ('sirooms','sitasks','sidraw','sifind','team') then true
        when col = 'siinsp' then d ->> 'inspector' = public.my_team_id()
        when col = 'sievid' then d ->> 'by' = public.my_team_id()
        else false
      end
    when col = 'docs' then public.can_read_doc(d)
    else public.can_read(col)
  end
$$;
create or replace function public.can_write_row(col text, d jsonb) returns boolean language sql stable set search_path to 'public' as $$
  select case
    when public.my_role() is null then false
    when public.my_role() = 'Site Inspector' then
      case
        when col = 'siinsp' then d ->> 'inspector' = public.my_team_id()
        when col = 'sievid' then d ->> 'by' = public.my_team_id()
        else false
      end
    when col in ('sirooms','sitasks','siinsp','sifind','simat','sievid') then
      public.my_role() in ('Principal Architect','Studio Administrator','Senior Architect','Project Architect')
    when col = 'sidraw' then
      public.my_role() in ('Principal Architect','Studio Administrator','Senior Architect','Project Architect','Junior Architect','Interior Designer','Drafting Team')
    when col = 'docs' then public.can_read_doc(d)
    else public.can_write(col)
  end
$$;
-- only the principal or admin may change who can see a document
create or replace function public.docs_access_guard() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.collection = 'docs' and old.collection = 'docs' and auth.uid() is not null and not public.is_boss()
     and coalesce(new.data ->> 'access', '') is distinct from coalesce(old.data ->> 'access', '') then
    raise exception 'Only the principal or admin can change who can see a document' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists docs_access_guard on public.records;
create trigger docs_access_guard before update on public.records for each row execute function public.docs_access_guard();

-- files: docs/<document id>/<revision>-<file name>. 50 MB is the most the free plan accepts per file.
insert into storage.buckets (id, name, public, file_size_limit)
values ('studio-docs', 'studio-docs', false, 52428800)
on conflict (id) do nothing;

create or replace function public.can_read_doc_file(path text) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.records r where r.collection = 'docs' and r.id = split_part(path, '/', 2) and public.can_read_doc(r.data))
$$;
drop policy if exists studio_docs_select on storage.objects;
drop policy if exists studio_docs_insert on storage.objects;
drop policy if exists studio_docs_update on storage.objects;
drop policy if exists studio_docs_delete on storage.objects;
create policy studio_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'studio-docs' and (public.can_read_doc_file(name) or (owner_id = auth.uid()::text and public.my_role() is not null)));
create policy studio_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'studio-docs' and split_part(name, '/', 1) = 'docs'
              and public.my_role() is not null and public.my_role() <> 'Site Inspector');
create policy studio_docs_update on storage.objects for update to authenticated
  using (bucket_id = 'studio-docs' and owner_id = auth.uid()::text)
  with check (bucket_id = 'studio-docs' and owner_id = auth.uid()::text);
create policy studio_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'studio-docs' and public.is_boss());

-- 7 ---------------------------------------------------------------------------------------------
create or replace function public.enquiry_to_studio() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  owner text := coalesce((select team_id from public.members where role = 'Principal Architect' and active order by created_at limit 1), '');
  k     text := replace(left(new.id::text, 13), '-', '');
  digits text := right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 10);
  cid   text := 'c-web-' || k;
  lid   text := 'l-web-' || k;
  known text;
  today text := to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD');
  stamp text := to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI');
  cat   text := case
    when new.project_type ilike '%interior%' then 'Interior Design'
    when new.project_type ilike any (array['%office%','%retail%','%showroom%']) then 'Commercial'
    when new.project_type ilike any (array['%clinic%','%hospital%']) then 'Healthcare'
    when new.project_type ilike any (array['%hotel%','%resort%','%café%','%cafe%']) then 'Hospitality'
    when new.project_type ilike any (array['%school%','%institution%']) then 'Institutional'
    when new.project_type ilike '%landscape%' then 'Landscape'
    when new.project_type ilike any (array['%home%','%renovation%']) then 'Residential'
    else '' end;
  details text := concat_ws('. ',
    nullif(new.project_type, ''), nullif(new.location, ''), case when coalesce(new.size, '') <> '' then 'Size: ' || new.size end,
    case when coalesce(new.timeline, '') <> '' then 'Start: ' || new.timeline end, case when coalesce(new.budget, '') <> '' then 'Budget: ' || new.budget end,
    case when coalesce(new.source, '') <> '' then 'Heard via: ' || new.source end);
begin
  if (select count(*) from public.enquiries where phone = new.phone and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Too many enquiries from this number. Please call the studio instead.';
  end if;
  new.lead_id := lid;
  if length(digits) >= 8 then
    select id into known from public.records
     where collection = 'contacts' and right(regexp_replace(coalesce(data ->> 'phone', ''), '\D', '', 'g'), 10) = digits
     order by updated_at limit 1;
  end if;
  if known is not null then
    cid := known;
    update public.records set data = jsonb_set(data, '{history}',
      coalesce(data -> 'history', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('d', today, 't', 'Website enquiry again: ' || details, 'by', owner)))
     where collection = 'contacts' and id = known;
  else
    insert into public.records (collection, id, data) values ('contacts', cid, jsonb_build_object(
      'id', cid, 'name', new.name, 'cat', 'Prospective Client', 'email', coalesce(new.email, ''), 'phone', new.phone, 'addr', '',
      'owner', owner, 'req', coalesce(nullif(new.message, ''), new.project_type, ''), 'style', '', 'loc', coalesce(new.location, ''), 'budget', 0,
      'ptype', cat, 'source', 'Website', 'notes', details, 'follow', today,
      'history', jsonb_build_array(jsonb_build_object('d', today, 't', 'Website enquiry: ' || details, 'by', owner)), 'created', today))
    on conflict (collection, id) do nothing;
  end if;
  insert into public.records (collection, id, data) values ('leads', lid, jsonb_build_object(
    'id', lid, 'cid', cid, 'title', coalesce(nullif(new.project_type, ''), 'Project') || coalesce(' in ' || nullif(new.location, ''), ''),
    'stage', 'New Inquiry', 'owner', owner, 'value', 0, 'created', today, 'source', 'Website',
    'notes', jsonb_build_array(jsonb_build_object('d', today, 't', coalesce(nullif(new.message, ''), 'No message') || ' (' || details || ')'
      || case when known is not null then ' (existing contact)' else '' end, 'by', owner))))
  on conflict (collection, id) do nothing;
  insert into public.records (collection, id, data) values ('activity', 'ac-web-' || k, jsonb_build_object(
    'id', 'ac-web-' || k, 'd', stamp, 'type', 'inquiry', 't', 'New website enquiry: ' || new.name || coalesce(', ' || nullif(new.project_type, ''), '')
      || case when known is not null then ' (already a contact)' else '' end, 'pid', '', 'by', ''))
  on conflict (collection, id) do nothing;
  return new;
end $$;

-- 8 ---------------------------------------------------------------------------------------------
create or replace function public.members_audit() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.audit_log (actor, op, collection, record_id, before, after)
  values (nullif(public.my_email(), ''), tg_op, 'members', coalesce(new.email, old.email),
          case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
drop trigger if exists members_audit on public.members;
create trigger members_audit after insert or update or delete on public.members for each row execute function public.members_audit();

-- 9 ---------------------------------------------------------------------------------------------
create table if not exists public.import_batches (
  id          text primary key,
  created_at  timestamptz not null default now(),
  source_file text not null,
  run_by      text,
  counts      jsonb not null default '{}'::jsonb,
  skipped     jsonb not null default '[]'::jsonb,
  warnings    jsonb not null default '[]'::jsonb,
  status      text not null default 'loaded' check (status in ('previewed','loaded','rolled back')),
  note        text
);
alter table public.import_batches enable row level security;
revoke all on public.import_batches from anon;
drop policy if exists import_batches_read on public.import_batches;
create policy import_batches_read on public.import_batches for select to authenticated using (public.is_boss());

-- 10 --------------------------------------------------------------------------------------------
create index if not exists records_updated_at on public.records (updated_at);
create index if not exists records_import on public.records ((data ->> '_import')) where data ? '_import';
create index if not exists audit_log_at on public.audit_log (at);
