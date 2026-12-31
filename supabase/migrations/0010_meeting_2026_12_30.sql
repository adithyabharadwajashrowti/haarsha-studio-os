-- 0010: from the meeting with Harsha on 30 Dec 2026. Apply after 0009. Additive: nothing existing is changed or removed.

-- 1. Website enquiries carry the structured brief (clicks only) and the ad tag from the link (?src=ig-jpnagar-interiors).
alter table public.enquiries add column if not exists brief jsonb;
alter table public.enquiries add column if not exists src_tag text;
alter table public.enquiries drop constraint if exists enquiries_brief_check;
alter table public.enquiries add constraint enquiries_brief_check check (brief is null or (jsonb_typeof(brief) = 'object' and octet_length(brief::text) <= 4000));
alter table public.enquiries drop constraint if exists enquiries_src_tag_check;
alter table public.enquiries add constraint enquiries_src_tag_check check (src_tag is null or src_tag ~ '^[a-z0-9_-]{1,60}$');

create or replace function public.enquiry_to_studio() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  owner text := coalesce((select team_id from public.members where role = 'Principal Architect' and active order by created_at limit 1), '');
  k     text := replace(left(new.id::text, 13), '-', '');
  digits text := right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 10);
  cid   text := 'c-web-' || k;
  lid   text := 'l-web-' || k;
  known text;
  b     jsonb := case when jsonb_typeof(new.brief) = 'object' then new.brief else '{}'::jsonb end;
  bud   numeric := case when coalesce(b ->> 'budget_min', '') ~ '^[0-9]{1,12}$' then (b ->> 'budget_min')::numeric else 0 end;
  today text := to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD');
  stamp text := to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI');
  cat   text := case
    when b ->> 'need' = 'Interiors' then 'Interior Design'
    when b ->> 'sector' in ('Residential', 'Multi-dwelling or development') then 'Residential'
    when b ->> 'sector' = 'Commercial' then 'Commercial'
    when b ->> 'sector' in ('Hospitality', 'F&B') then 'Hospitality'
    when new.project_type ilike '%interior%' then 'Interior Design'
    when new.project_type ilike any (array['%office%','%retail%','%showroom%']) then 'Commercial'
    when new.project_type ilike any (array['%clinic%','%hospital%']) then 'Healthcare'
    when new.project_type ilike any (array['%hotel%','%resort%','%café%','%cafe%']) then 'Hospitality'
    when new.project_type ilike any (array['%school%','%institution%']) then 'Institutional'
    when new.project_type ilike '%landscape%' then 'Landscape'
    when new.project_type ilike any (array['%home%','%renovation%']) then 'Residential'
    else '' end;
  src   text := case when coalesce(new.src_tag, '') like 'ig%' or new.source ilike 'instagram%' then 'Instagram'
                     when new.source ilike 'referral%' then 'Referral' when new.source ilike 'google%' then 'Website'
                     when new.source ilike 'saw%' then 'Other' else 'Website' end;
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
      'owner', owner, 'req', coalesce(nullif(new.message, ''), new.project_type, ''), 'style', '', 'loc', coalesce(new.location, ''), 'budget', bud,
      'ptype', cat, 'source', src, 'srcTag', coalesce(new.src_tag, ''), 'notes', details, 'follow', today,
      'history', jsonb_build_array(jsonb_build_object('d', today, 't', 'Website enquiry: ' || details, 'by', owner)), 'created', today))
    on conflict (collection, id) do nothing;
  end if;
  insert into public.records (collection, id, data) values ('leads', lid, jsonb_build_object(
    'id', lid, 'cid', cid, 'title', coalesce(nullif(concat_ws(' · ', nullif(b ->> 'sector', ''), nullif(b ->> 'kind', '')), ''), nullif(new.project_type, ''), 'Project')
      || coalesce(' in ' || nullif(case when b ->> 'region' = 'In Bengaluru' then (b ->> 'zone') || ' Bengaluru' else b ->> 'city' end, ''), coalesce(' in ' || nullif(new.location, ''), '')),
    'stage', 'New Inquiry', 'owner', owner, 'value', 0, 'created', today, 'source', src, 'brief', b, 'srcTag', coalesce(new.src_tag, ''), 'web', true,
    'notes', jsonb_build_array(jsonb_build_object('d', today, 't', coalesce(nullif(new.message, ''), 'No message') || ' (' || details || ')'
      || case when known is not null then ' (existing contact)' else '' end, 'by', owner))))
  on conflict (collection, id) do nothing;
  insert into public.records (collection, id, data) values ('activity', 'ac-web-' || k, jsonb_build_object(
    'id', 'ac-web-' || k, 'd', stamp, 'type', 'inquiry', 't', 'New website enquiry: ' || new.name || coalesce(', ' || nullif(new.project_type, ''), '')
      || case when known is not null then ' (already a contact)' else '' end, 'pid', '', 'by', ''))
  on conflict (collection, id) do nothing;
  return new;
end $$;
revoke execute on function public.enquiry_to_studio() from public, anon, authenticated;


-- 2. SketchUp models are not uploaded (Harsha, 30 Dec): projects keep a link to where the model is kept.
update storage.buckets set allowed_mime_types = array_remove(allowed_mime_types, 'application/vnd.sketchup.skp') where id = 'studio-docs';
create or replace function public.safe_file_name(n text) returns boolean language sql immutable set search_path = public, pg_temp as $$
  select coalesce(lower(substring(n from '\.([^./]+)$')), '') <> all (array['html','htm','xhtml','shtml','svg','svgz','xml','xsl','xslt','js','mjs','cjs','php','swf','hta','skp','skb'])
     and n !~ '(^|/)\.\.?(/|$)' and length(n) <= 400 $$;

-- 3. A package handover is the studio's proof of what was delivered, when and to whom: once recorded it cannot be
--    changed or removed by anyone, through the app or the API (a genuine mistake is corrected with a note, or by the
--    database owner deliberately switching this rule off).
create or replace function public.project_pkg_guard() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare o jsonb; np jsonb;
begin
  if new.collection <> 'projects' or old.collection <> 'projects' or jsonb_typeof(old.data -> 'pkgs') <> 'array' then return new; end if;
  np := case when jsonb_typeof(new.data -> 'pkgs') = 'array' then new.data -> 'pkgs' else '[]'::jsonb end;
  for o in select e from jsonb_array_elements(old.data -> 'pkgs') e where jsonb_typeof(e -> 'handover') = 'object' loop
    if not exists (select 1 from jsonb_array_elements(np) n where n ->> 'id' = o ->> 'id' and n -> 'handover' = o -> 'handover') then
      raise exception 'A package handover is a permanent record and cannot be changed or removed' using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.project_pkg_guard() from public, anon, authenticated;
drop trigger if exists project_pkg_guard on public.records;
create trigger project_pkg_guard before update on public.records for each row execute function public.project_pkg_guard();

-- 4. Intern: a junior architect's rights (Harsha, 30 Dec). Same table as HA.TIER in the app.
create or replace function public.role_tier(r text) returns text language sql immutable set search_path = public, pg_temp as $$
  select case r
    when 'Associate Architect' then 'Senior Architect'
    when 'Project Coordinator' then 'Senior Architect'
    when 'Site Architect' then 'Project Architect'
    when 'BIM / CAD Team' then 'Drafting Team'
    when '3D Visualiser' then 'Drafting Team'
    when 'Intern' then 'Junior Architect'
    else r end $$;
alter table public.members drop constraint if exists members_role_check;
alter table public.members add constraint members_role_check check (role in (
  'Principal Architect','Studio Administrator','Senior Architect','Project Architect',
  'Junior Architect','Interior Designer','Drafting Team','Accounts Manager','Marketing Team','Site Inspector',
  'Associate Architect','Project Coordinator','Site Architect','BIM / CAD Team','3D Visualiser','Intern'));

-- 5. Site checkpoints (Harsha, 31 Dec): set when a drawing is issued for construction; photos from site against each check.
--    Only the people who can issue the project's drawings (or its deputy) approve or send back a check.
alter table public.records drop constraint if exists records_collection_known;
alter table public.records add constraint records_collection_known check (collection in (
  'approvals','waits','team','contacts','leads','projects','milestones','tasks','appts','visits','invoices','expenses',
  'docs','templates','portfolio','campaigns','content','ideas','activity','drawings','changes','questions','messages',
  'groups','feestages','pcusage','pcdevices','sirooms','sitasks','siinsp','sievid','sifind','sidraw','simat','meta','projfees',
  'moms','cdecisions','consults','materials','snags','timesheets','checklist','rates','sitechecks')) not valid;
alter table public.records validate constraint records_collection_known;
create or replace function public.sitecheck_guard() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare p jsonb; me text := public.my_team_id(); ns text; os text;
begin
  if coalesce(new.collection, old.collection) <> 'sitechecks' or auth.uid() is null then return coalesce(new, old); end if;
  select r.data into p from public.records r where r.collection = 'projects' and r.id = coalesce(new.data, old.data) ->> 'pid';
  if public.is_boss() or coalesce(public.my_title(), '') in ('Associate Architect', 'Senior Architect')
     or (me is not null and (me = p ->> 'projLead' or me = p ->> 'deputy' or me = p -> 'cover' ->> 'acting')) then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then raise exception 'Only the project lead or the principal can remove a site checkpoint' using errcode = '42501'; end if;
  ns := coalesce(new.data ->> 'status', ''); os := case when tg_op = 'UPDATE' then coalesce(old.data ->> 'status', '') else '' end;
  if ns in ('Approved', 'Redo') and ns is distinct from os then
    raise exception 'Only the project lead or the principal can approve or send back a site checkpoint' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and os = 'Approved' and ns <> 'Approved' then
    raise exception 'Only the project lead or the principal can reopen an approved checkpoint' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.data -> 'revBy') is distinct from (old.data -> 'revBy') then
    raise exception 'The reviewer is recorded by the system' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.sitecheck_guard() from public, anon, authenticated;
drop trigger if exists sitecheck_guard on public.records;
create trigger sitecheck_guard before insert or update or delete on public.records for each row execute function public.sitecheck_guard();

-- ---------------------------------------------------------------------------------------------------------------
-- UNDO: re-run section 7 of 0006 (enquiry_to_studio) with "set search_path = public, pg_temp";
--       alter table public.enquiries drop column if exists brief, drop column if exists src_tag;
--       re-run safe_file_name from 0008 (section 9) to allow .skp again;
--       drop trigger if exists project_pkg_guard on public.records; drop function if exists public.project_pkg_guard();
--       drop trigger if exists sitecheck_guard on public.records; drop function if exists public.sitecheck_guard();
--       move any Intern members to another role, then re-run role_tier and members_role_check from 0009.
