-- Site Intelligence: guided site inspections, evidence, AI findings, drawings and materials.
-- Run after 0001-0004. Every Site Intelligence record lives in `records` (like the rest of Studio OS) and
-- carries the existing project id (`pid`), so no project or client is ever duplicated.
--
-- New collections:
--   sirooms  rooms and zones of a project          sitasks  execution workflow tasks per room
--   siinsp   scheduled inspections + checkpoints   sievid   captured photos and videos (files in storage)
--   sifind   AI findings and their human review    sidraw   uploaded drawings and their extracted contents
--   simat    material deliveries, usage and stock
--
-- Who can do what (enforced here, not only in the app):
--   Principal, Studio Administrator, Senior and Project Architects  -> run Site Intelligence (workflows, scheduling, review)
--   Junior Architect, Interior Designer, Drafting Team                -> read, and upload drawings
--   Site Inspector (new role)                                          -> only their own inspections and evidence
--   Accounts and Marketing                                             -> read only

-- 1. new role
alter table public.members drop constraint if exists members_role_check;
alter table public.members add constraint members_role_check check (role in (
  'Principal Architect','Studio Administrator','Senior Architect','Project Architect',
  'Junior Architect','Interior Designer','Drafting Team','Accounts Manager','Marketing Team','Site Inspector'));

create or replace function public.my_team_id() returns text
language sql stable security definer set search_path = public as $$
  select team_id from public.members where email = public.my_email() and active
$$;
revoke execute on function public.my_team_id() from public, anon;
grant execute on function public.my_team_id() to authenticated;

-- 2. row-level read and write rules (replace the per-collection ones)
create or replace function public.can_read_row(col text, d jsonb) returns boolean
language sql stable set search_path = public as $$
  select case
    when public.my_role() is null then false
    when public.my_role() = 'Site Inspector' then
      case
        when col in ('sirooms','sitasks','sidraw','sifind','team') then true
        when col = 'siinsp' then d ->> 'inspector' = public.my_team_id()
        when col = 'sievid' then d ->> 'by' = public.my_team_id()
        else false
      end
    else public.can_read(col)
  end
$$;

create or replace function public.can_write_row(col text, d jsonb) returns boolean
language sql stable set search_path = public as $$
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
    else public.can_write(col)
  end
$$;

drop policy if exists records_select on public.records;
create policy records_select on public.records for select to authenticated using (public.can_read_row(collection, data));
drop policy if exists records_insert on public.records;
create policy records_insert on public.records for insert to authenticated with check (public.can_write_row(collection, data));
drop policy if exists records_update on public.records;
create policy records_update on public.records for update to authenticated
  using (public.can_write_row(collection, data)) with check (public.can_write_row(collection, data));
drop policy if exists records_delete on public.records;
create policy records_delete on public.records for delete to authenticated
  using (public.can_write_row(collection, data) and public.my_role() <> 'Site Inspector');

-- inspectors may read the team list, but members (emails, roles) stay private to them
drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated
  using (email = public.my_email() or (public.my_role() is not null and public.my_role() <> 'Site Inspector'));

-- 3. private storage for site evidence and drawings
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-evidence', 'site-evidence', false, 262144000,
        array['image/jpeg','image/png','image/webp','video/webm','video/mp4','video/quicktime','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists site_evidence_insert on storage.objects;
create policy site_evidence_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'site-evidence' and public.my_role() in (
    'Principal Architect','Studio Administrator','Senior Architect','Project Architect',
    'Junior Architect','Interior Designer','Drafting Team','Site Inspector'));

-- everyone on the team can view evidence through short-lived signed links; inspectors only their own uploads
drop policy if exists site_evidence_select on storage.objects;
create policy site_evidence_select on storage.objects for select to authenticated
  using (bucket_id = 'site-evidence' and public.my_role() is not null
         and (public.my_role() <> 'Site Inspector' or owner_id = auth.uid()::text));

drop policy if exists site_evidence_delete on storage.objects;
create policy site_evidence_delete on storage.objects for delete to authenticated
  using (bucket_id = 'site-evidence' and public.is_boss());

-- 4. AI analysis runs: one row per request, so the app can show progress and retry
create table if not exists public.si_jobs (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  kind       text not null check (kind in ('inspection','drawing','document')),
  ref        text not null,
  pid        text,
  status     text not null default 'queued' check (status in ('queued','running','done','failed')),
  error      text,
  by_email   text default public.my_email(),
  finished_at timestamptz
);
alter table public.si_jobs enable row level security;
drop policy if exists si_jobs_read on public.si_jobs;
create policy si_jobs_read on public.si_jobs for select to authenticated using (public.my_role() is not null);
-- jobs are created and updated by the site-analyze edge function (service role)
