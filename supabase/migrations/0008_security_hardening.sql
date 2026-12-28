-- 0008 Security hardening (28 Dec 2026). Server-side rules that match what the app already allows each role.
-- Nothing here changes or deletes existing data. Every statement can be undone with the block at the end of this file.

-- 1. Only the collections the app knows. An unknown or reserved name (for example "__proto__" or "me") made the app
--    crash on every device while loading the studio's data. Record ids and sizes are bounded too.
alter table public.records add constraint records_collection_known check (collection in (
  'approvals','waits','team','contacts','leads','projects','milestones','tasks','appts','visits','invoices','expenses',
  'docs','templates','portfolio','campaigns','content','ideas','activity','drawings','changes','questions','messages',
  'groups','feestages','pcusage','pcdevices','sirooms','sitasks','siinsp','sievid','sifind','sidraw','simat','meta','projfees')) not valid;
alter table public.records add constraint records_id_safe check (id ~ '^[A-Za-z0-9_.:=+/@-]{1,200}$') not valid;
alter table public.records add constraint records_size_cap check (octet_length(data::text) <= 1048576) not valid;
alter table public.records add constraint records_id_not_reserved check (id not in ('__proto__','constructor','prototype','hasOwnProperty','isPrototypeOf',
  'propertyIsEnumerable','toLocaleString','toString','valueOf','__defineGetter__','__defineSetter__','__lookupGetter__','__lookupSetter__')) not valid;
alter table public.records add constraint records_meta_known check (collection <> 'meta' or id in ('resolved','assigned','settings')) not valid;
-- "not valid" = checked on every new write; existing rows were verified separately (see the report) and can be validated with:
--   alter table public.records validate constraint records_collection_known;
--   alter table public.records validate constraint records_id_safe;
--   alter table public.records validate constraint records_size_cap;
--   alter table public.records validate constraint records_meta_known;
--   alter table public.records validate constraint records_id_not_reserved;

-- 2. Leads and marketing records: only the roles whose screens show them (CRM or Marketing), as in the app's role table.
create or replace function public.can_see_pipeline() returns boolean language sql stable set search_path to 'public' as $$
  select coalesce(public.my_role() in ('Principal Architect','Studio Administrator','Senior Architect','Project Architect',
                                         'Interior Designer','Accounts Manager','Marketing Team'), false) $$;

create or replace function public.can_read(col text) returns boolean language sql stable set search_path to 'public' as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages','projfees') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col in ('pcusage','pcdevices') then public.is_boss()
    when col in ('leads','campaigns','content','ideas') then public.can_see_pipeline()
    else true
  end $$;

create or replace function public.can_write(col text) returns boolean language sql stable set search_path to 'public' as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages','projfees') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col in ('pcusage','pcdevices','team','groups') then public.is_boss()
    when col in ('leads','campaigns','content','ideas') then public.can_see_pipeline()
    else true
  end $$;

-- 3. Deleting core records, and editing the activity history, is for the principal or admin only.
--    (Before: any member could delete every project, client and lead.)
drop policy if exists records_delete on public.records;
create policy records_delete on public.records for delete to authenticated using (
  public.can_write_row(collection, data) and public.my_role() <> 'Site Inspector'
  and (collection not in ('projects','contacts','leads','activity','meta','templates','portfolio','campaigns','team','groups') or public.is_boss()));

drop policy if exists records_update on public.records;
create policy records_update on public.records for update to authenticated
  using (public.can_write_row(collection, data) and (collection <> 'activity' or public.is_boss()))
  with check (public.can_write_row(collection, data) and (collection <> 'activity' or public.is_boss()));

-- 4. A project's team decides who sees its "Project team" documents. Changing the team is for people already on it,
--    Senior Architects, the principal and the admin. (Before: anyone could add themselves to any project.)
create or replace function public.project_team_guard() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.collection = 'projects' and old.collection = 'projects' and auth.uid() is not null
     and (new.data -> 'team') is distinct from (old.data -> 'team')
     and not public.is_boss() and coalesce(public.my_role(), '') <> 'Senior Architect'
     and not coalesce(old.data -> 'team' ? public.my_team_id(), false) then
    raise exception 'Only someone on this project''s team can change the team' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists project_team_guard on public.records;
create trigger project_team_guard before update on public.records for each row execute function public.project_team_guard();

-- 5. Sign-in list: only the principal grants, changes or removes the principal and admin roles. Nobody changes their own
--    role or switches themselves off. The admin may add the first principal while there is none (onboarding import).
create or replace function public.members_guard() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare me text := public.my_email(); r text := public.my_role(); top constant text[] := array['Principal Architect','Studio Administrator'];
begin
  if auth.uid() is null then return coalesce(new, old); end if;                       -- SQL editor / service tasks
  if tg_op in ('UPDATE','DELETE') and old.email = me then
    if tg_op = 'DELETE' or new.role is distinct from old.role or new.active is distinct from old.active or new.email is distinct from old.email then
      raise exception 'You cannot change your own role or access. Ask the principal.' using errcode = '42501';
    end if;
  end if;
  if r is distinct from 'Principal Architect' then
    if (tg_op <> 'INSERT' and old.role = any(top)) or (tg_op <> 'DELETE' and new.role = any(top)) then
      if not (tg_op = 'INSERT' and new.role = 'Principal Architect'
              and not exists (select 1 from public.members where role = 'Principal Architect' and active)) then
        raise exception 'Only the principal can grant or change the principal or admin role' using errcode = '42501';
      end if;
    end if;
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.members_guard() from public, anon, authenticated;
drop trigger if exists members_guard on public.members;
create trigger members_guard before insert or update or delete on public.members for each row execute function public.members_guard();

-- 6. Website enquiries: limits across all senders (the existing limit was per phone number only).
create or replace function public.enquiry_limits() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if (select count(*) from public.enquiries where created_at > now() - interval '10 minutes') >= 20
     or (select count(*) from public.enquiries where created_at > now() - interval '1 day') >= 200 then
    raise exception 'The studio is receiving a lot of enquiries right now. Please call or email the studio instead.' using errcode = 'P0001';
  end if;
  if coalesce(new.email, '') <> '' and (select count(*) from public.enquiries where lower(email) = lower(new.email) and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Too many enquiries from this email address. Please call the studio instead.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.enquiry_limits() from public, anon, authenticated;
drop trigger if exists enquiry_limits on public.enquiries;
create trigger enquiry_limits before insert on public.enquiries for each row execute function public.enquiry_limits();   -- runs before enquiry_to_studio (alphabetical)

-- 7. PC agent: bound the two free-text fields it reports.
create or replace function public.pc_report_limits() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.collection = 'pcdevices' and (length(coalesce(new.data ->> 'lastUser', '')) > 100 or length(coalesce(new.data ->> 'agent', '')) > 100) then
    raise exception 'PC report field too long';
  end if;
  -- app names come from the PC: printable text only, no markup, no names that mean something special in code
  if new.collection = 'pcusage' and jsonb_typeof(new.data -> 'apps') = 'object' and exists (
       select 1 from jsonb_each(new.data -> 'apps') e
        where e.key ~ '[[:cntrl:]<>"`\\]' or e.key in ('__proto__', 'constructor', 'prototype') or length(e.key) not between 1 and 60) then
    raise exception 'PC report has an app name that is not allowed';
  end if;
  return new;
end $$;
drop trigger if exists pc_report_limits on public.records;
create trigger pc_report_limits before insert or update on public.records for each row execute function public.pc_report_limits();

-- 9. File storage: nothing a browser would run as a page or script can be stored, whatever the upload tool claims.
--    The app stores such files as plain downloads under a ".txt" name; the download keeps the original file name.
update storage.buckets set allowed_mime_types = array[
  'application/octet-stream','application/pdf','image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','image/tiff',
  'text/plain','text/csv','application/zip','application/x-zip-compressed','application/vnd.rar','application/x-7z-compressed',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/vnd.dwg','image/vnd.dxf','application/acad','application/x-dwg','application/dxf','application/vnd.sketchup.skp',
  'video/mp4','video/quicktime','audio/mpeg','audio/mp4']
where id = 'studio-docs';
create or replace function public.safe_file_name(n text) returns boolean language sql immutable as $$
  select coalesce(lower(substring(n from '\.([^./]+)$')), '') <> all (array['html','htm','xhtml','shtml','svg','svgz','xml','xsl','xslt','js','mjs','cjs','php','swf','hta'])
     and n !~ '(^|/)\.\.?(/|$)' and length(n) <= 400 $$;
drop policy if exists studio_docs_insert on storage.objects;
create policy studio_docs_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'studio-docs' and split_part(name, '/', 1) = 'docs' and public.safe_file_name(name)
  and public.my_role() is not null and public.my_role() <> 'Site Inspector');
drop policy if exists studio_docs_update on storage.objects;
create policy studio_docs_update on storage.objects for update to authenticated
  using (bucket_id = 'studio-docs' and owner_id = auth.uid()::text)
  with check (bucket_id = 'studio-docs' and owner_id = auth.uid()::text and split_part(name, '/', 1) = 'docs' and public.safe_file_name(name));
drop policy if exists site_evidence_insert on storage.objects;
create policy site_evidence_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'site-evidence' and public.safe_file_name(name)
  and public.my_role() = any (array['Principal Architect','Studio Administrator','Senior Architect','Project Architect','Junior Architect','Interior Designer','Drafting Team','Site Inspector']));

-- 8. Tidy permissions that RLS already blocks.
revoke insert, update, delete on public.audit_log, public.wa_inbox, public.si_jobs from authenticated;
revoke update, delete on public.enquiries from authenticated;
-- Functions are callable by PUBLIC by default, and Supabase also grants new functions to anon, so both are revoked.
-- Permission helpers: signed-in users only (the row and storage rules call them). The PC agent's pc_report stays public.
revoke execute on function public.on_project_team(text), public.can_read_doc_file(text), public.my_role(), public.my_team_id(), public.my_email(),
  public.is_boss(), public.can_read(text), public.can_write(text), public.can_read_row(text, jsonb), public.can_write_row(text, jsonb),
  public.can_read_doc(jsonb), public.can_see_pipeline(), public.safe_file_name(text) from public, anon;
grant execute on function public.on_project_team(text), public.can_read_doc_file(text), public.my_role(), public.my_team_id(), public.my_email(),
  public.is_boss(), public.can_read(text), public.can_write(text), public.can_read_row(text, jsonb), public.can_write_row(text, jsonb),
  public.can_read_doc(jsonb), public.can_see_pipeline(), public.safe_file_name(text) to authenticated, service_role;
-- Trigger functions are never called directly.
revoke execute on function public.members_audit(), public.docs_access_guard(), public.projects_fee_split(), public.records_stamp(),
  public.project_team_guard(), public.pc_report_limits() from public, anon, authenticated;

-- 10. Every function that names a search path puts the session's temporary schema last. Postgres otherwise looks
--     there FIRST for tables, so a temporary table called "records" could stand in for the real one inside a
--     SECURITY DEFINER function. (The API gives no way to create one today; this closes it for good.)
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.prosecdef or exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
                                           or p.proname = 'safe_file_name')
  loop execute format('alter function %s set search_path = public, pg_temp', f.sig); end loop;
end $$;

-- 11. AI analysis jobs: Site Inspectors see only the jobs they started (before: every member saw every job).
drop policy if exists si_jobs_read on public.si_jobs;
create policy si_jobs_read on public.si_jobs for select to authenticated
  using (public.my_role() is not null and (public.my_role() <> 'Site Inspector' or by_email = public.my_email()));

-- ---------------------------------------------------------------------------------------------------------------
-- UNDO (run in the SQL editor to return to 0007):
-- alter table public.records drop constraint if exists records_collection_known, drop constraint if exists records_id_safe, drop constraint if exists records_size_cap, drop constraint if exists records_meta_known, drop constraint if exists records_id_not_reserved;
-- drop trigger if exists project_team_guard on public.records; drop trigger if exists members_guard on public.members;
-- drop trigger if exists enquiry_limits on public.enquiries; drop trigger if exists pc_report_limits on public.records;
-- update storage.buckets set allowed_mime_types = null where id = 'studio-docs';
-- drop policy if exists si_jobs_read on public.si_jobs; create policy si_jobs_read on public.si_jobs for select to authenticated using (public.my_role() is not null);
-- (section 10's search_path change needs no undo: it only adds pg_temp at the end)
-- then re-run the can_read / can_write definitions, the records_delete / records_update policies and the three storage policies from 0006 / 0005.
