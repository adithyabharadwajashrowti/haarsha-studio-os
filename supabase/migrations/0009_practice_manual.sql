-- 0009: practice manual, part 1 (roles, project lead and deputy, drawing release checks). Apply after 0008.
-- Everything here is additive: existing records keep working, and nothing is deleted or rewritten.

-- 1. Roles from the practice manual. Each new role shares an existing role's rights (its "tier"): my_role() returns
--    the tier, so every rule written for the existing roles covers the new ones unchanged. The person's real title
--    stays in members.role and is what the app shows. The app's HA.TIER (docs/records.js) is the same table.
create or replace function public.role_tier(r text) returns text language sql immutable set search_path = public, pg_temp as $$
  select case r
    when 'Associate Architect' then 'Senior Architect'
    when 'Project Coordinator' then 'Senior Architect'
    when 'Site Architect' then 'Project Architect'
    when 'BIM / CAD Team' then 'Drafting Team'
    when '3D Visualiser' then 'Drafting Team'
    else r end $$;

alter table public.members drop constraint if exists members_role_check;
alter table public.members add constraint members_role_check check (role in (
  'Principal Architect','Studio Administrator','Senior Architect','Project Architect',
  'Junior Architect','Interior Designer','Drafting Team','Accounts Manager','Marketing Team','Site Inspector',
  'Associate Architect','Project Coordinator','Site Architect','BIM / CAD Team','3D Visualiser'));

create or replace function public.my_role() returns text language sql stable security definer set search_path = public, pg_temp as $$
  select public.role_tier(m.role) from public.members m
  join auth.users u on u.id = auth.uid() and lower(u.email) = m.email and u.email_confirmed_at is not null
  where m.email = public.my_email() and m.active
$$;
-- the real title, for messages and audit (rights always come from my_role)
create or replace function public.my_title() returns text language sql stable security definer set search_path = public, pg_temp as $$
  select m.role from public.members m
  join auth.users u on u.id = auth.uid() and lower(u.email) = m.email and u.email_confirmed_at is not null
  where m.email = public.my_email() and m.active
$$;
revoke execute on function public.my_role(), public.my_title(), public.role_tier(text) from public, anon;
grant execute on function public.my_role(), public.my_title(), public.role_tier(text) to authenticated, service_role;

-- 2. Project lead, deputy and cover (manual pages 1 and 5).
--    Lead and deputy: named by the principal or admin, an Associate or a Senior Architect.
--    Cover: arranged or ended by those people or by the project's own lead; accepted only by the person asked to cover.
create or replace function public.project_lead_guard() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  mgr boolean := public.is_boss() or coalesce(public.my_title(), '') in ('Associate Architect', 'Senior Architect');
  me text := public.my_team_id();
  oc jsonb := coalesce(old.data -> 'cover', 'null'::jsonb);
  nc jsonb := coalesce(new.data -> 'cover', 'null'::jsonb);
begin
  if new.collection <> 'projects' or auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then
    if ((new.data -> 'projLead') is distinct from (old.data -> 'projLead') or (new.data -> 'deputy') is distinct from (old.data -> 'deputy')) and not mgr then
      raise exception 'Only the principal, an Associate or a Senior Architect can change the project lead or deputy' using errcode = '42501';
    end if;
    if ((case when jsonb_typeof(nc) = 'object' then nc - 'accepted' else nc end) is distinct from (case when jsonb_typeof(oc) = 'object' then oc - 'accepted' else oc end)
        or (new.data -> 'handovers') is distinct from (old.data -> 'handovers'))
       and not mgr and me is distinct from old.data ->> 'projLead' then
      raise exception 'Only the project lead, an Associate or the principal can arrange or end cover' using errcode = '42501';
    end if;
    if (nc -> 'accepted') is distinct from (oc -> 'accepted') and coalesce(nc ->> 'accepted', '') <> '' and me is distinct from nc ->> 'acting' then
      raise exception 'Only the person asked to cover can accept the cover' using errcode = '42501';
    end if;
  elsif tg_op = 'INSERT' and not mgr and (coalesce(new.data ->> 'projLead', '') <> '' or coalesce(new.data ->> 'deputy', '') <> '' or jsonb_typeof(nc) = 'object') then
    raise exception 'Only the principal, an Associate or a Senior Architect can name the project lead or deputy' using errcode = '42501';
  end if;
  if coalesce(new.data ->> 'projLead', '') <> '' and new.data ->> 'projLead' = new.data ->> 'deputy' then
    raise exception 'The deputy must be a different person from the project lead' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists project_lead_guard on public.records;
create trigger project_lead_guard before insert or update on public.records for each row execute function public.project_lead_guard();

-- 3. Drawing release (manual pages 2-3 and 11). A drawing moves In progress -> In review -> Approved -> Issued
--    (-> Superseded). Records from before this have no status: released ones count as issued, the rest as in progress.
--    * Approving a check: only the named checker, signing as themselves, and never the drawing's author.
--    * Issuing: only from Approved, by the project lead, the acting lead, an Associate, a Senior Architect or the
--      principal/admin, signing as themselves, with a purpose and at least one recipient; GFC needs consultant clearance.
--    * After issue the drawing is fixed: only receipts, "built at site", the note and the move to Superseded may change.
--      A change is a new revision. Issued drawings are deleted only by the principal or admin.
--    * New drawings start In progress (the principal or admin may also load older, already-issued ones).
create or replace function public.dw_state(d jsonb) returns text language sql immutable set search_path = public, pg_temp as $$
  select case when d ->> 'status' in ('In progress','In review','Approved','Issued','Superseded') then d ->> 'status'
              when coalesce(d ->> 'released', '') <> '' then 'Issued' else 'In progress' end $$;

create or replace function public.drawing_release_guard() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me text := public.my_team_id();
  boss boolean := public.is_boss();
  os text; ns text; p jsonb; cov jsonb; can_issue boolean;
  fixed constant text[] := array['no', 'rev', 'title', 'disc', 'author', 'pid', 'sentBy'];
  after_issue constant text[] := array['recipients', 'executed', 'note', 'status', 'supersededBy'];
  k text;
begin
  if coalesce(new.collection, old.collection) <> 'drawings' or auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if public.dw_state(old.data) in ('Issued', 'Superseded') and not boss then
      raise exception 'Issued drawings are kept. Only the principal or admin can delete one.' using errcode = '42501';
    end if;
    return old;
  end if;
  ns := public.dw_state(new.data);
  if tg_op = 'INSERT' then
    if not boss and (ns <> 'In progress' or coalesce(new.data ->> 'checkedBy', '') <> '' or coalesce(new.data ->> 'issuer', '') <> '') then
      raise exception 'A new drawing starts In progress. It is checked and issued from the drawing register.' using errcode = '42501';
    end if;
    return new;
  end if;
  os := public.dw_state(old.data);
  -- after issue: only the listed fields may change, and the status only to Superseded
  if os in ('Issued', 'Superseded') then
    if (old.data - after_issue) is distinct from (new.data - after_issue) then
      raise exception 'This revision has been issued and can no longer be changed. Start a new revision instead.' using errcode = '42501';
    end if;
    if ns <> os and not (os = 'Issued' and ns = 'Superseded') then
      raise exception 'An issued drawing can only be marked superseded' using errcode = '42501';
    end if;
    return new;
  end if;
  -- while checked or approved, the drawing itself is fixed (return it to the author to change it)
  if os in ('In review', 'Approved') and ns = os then
    foreach k in array fixed loop
      if (new.data -> k) is distinct from (old.data -> k) then
        raise exception 'This drawing is being checked. Return it to its author to change it.' using errcode = '42501';
      end if;
    end loop;
  end if;
  if ns = 'Superseded' then raise exception 'Only an issued drawing can be superseded' using errcode = '42501'; end if;
  if ns = 'In review' and os <> 'In review' then
    if coalesce(new.data ->> 'checker', '') = '' or new.data ->> 'checker' = coalesce(new.data ->> 'author', '') then
      raise exception 'Name a checker who is not the drawing''s author' using errcode = '23514';
    end if;
    -- who sent it is recorded as themselves: the author field is typed in, so this is what stops self-checking
    if me is null or new.data ->> 'sentBy' is distinct from me then raise exception 'The person sending a drawing for checking is recorded as themselves' using errcode = '42501'; end if;
    if new.data ->> 'checker' = me then raise exception 'You cannot send a drawing to yourself for checking' using errcode = '42501'; end if;
  end if;
  if ns = 'Approved' and os <> 'Approved' then
    if os <> 'In review' then raise exception 'A drawing is approved only after it has been sent for checking' using errcode = '42501'; end if;
    if me is null or new.data ->> 'checkedBy' is distinct from me or new.data ->> 'checker' is distinct from me then
      raise exception 'Only the named checker can approve the check, as themselves' using errcode = '42501';
    end if;
    if coalesce(new.data ->> 'author', '') = '' or new.data ->> 'author' = me or new.data ->> 'sentBy' = me then
      raise exception 'The author of a drawing cannot check it' using errcode = '42501';
    end if;
    foreach k in array fixed loop
      if (new.data -> k) is distinct from (old.data -> k) then raise exception 'The drawing changed while being approved' using errcode = '42501'; end if;
    end loop;
  end if;
  if ns = 'Issued' and os <> 'Issued' then
    if os <> 'Approved' then raise exception 'A drawing is issued only after its check is approved' using errcode = '42501'; end if;
    select r.data into p from public.records r where r.collection = 'projects' and r.id = new.data ->> 'pid';
    cov := case when jsonb_typeof(p -> 'cover') = 'object' and coalesce(p -> 'cover' ->> 'ended', '') = ''
                     and coalesce(p -> 'cover' ->> 'from', '') <= to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD')
                     and (coalesce(p -> 'cover' ->> 'to', '') = '' or p -> 'cover' ->> 'to' >= to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD'))
                then p -> 'cover' end;
    can_issue := boss or coalesce(public.my_title(), '') in ('Associate Architect', 'Senior Architect')
                 or (me is not null and (me = p ->> 'projLead' or me = cov ->> 'acting'));
    if not can_issue then
      raise exception 'Only the project lead, the acting lead, an Associate or the principal can issue drawings' using errcode = '42501';
    end if;
    if me is null or new.data ->> 'issuer' is distinct from me then raise exception 'The issuer is recorded as the person issuing' using errcode = '42501'; end if;
    if coalesce(new.data ->> 'checker', '') = '' or new.data ->> 'checker' = coalesce(new.data ->> 'author', '')
       or new.data ->> 'checkedBy' is distinct from new.data ->> 'checker' or (new.data -> 'checker') is distinct from (old.data -> 'checker') then
      raise exception 'This drawing needs an independent check before it can be issued' using errcode = '42501';
    end if;
    foreach k in array fixed loop
      if (new.data -> k) is distinct from (old.data -> k) then raise exception 'The drawing changed after its check' using errcode = '42501'; end if;
    end loop;
    if coalesce(new.data ->> 'purpose', '') not in ('GFC', 'APP', 'TEN', 'INF') then raise exception 'Choose what the drawing is issued for' using errcode = '23514'; end if;
    if jsonb_typeof(new.data -> 'recipients') <> 'array' or jsonb_array_length(new.data -> 'recipients') = 0 then
      raise exception 'Add at least one recipient' using errcode = '23514';
    end if;
    if new.data ->> 'purpose' = 'GFC' and coalesce((new.data ->> 'cleared')::boolean, false) is not true then
      raise exception 'A Good for construction issue needs consultant inputs cleared' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.drawing_release_guard(), public.project_lead_guard() from public, anon, authenticated;
revoke execute on function public.dw_state(jsonb) from public, anon;
grant execute on function public.dw_state(jsonb) to authenticated, service_role;
drop trigger if exists drawing_release_guard on public.records;
create trigger drawing_release_guard before insert or update or delete on public.records for each row execute function public.drawing_release_guard();

-- 4. Registers from the practice manual (pages 4, 9-16): minutes of meetings, client decisions, consultant tracker,
--    material and procurement tracker, snagging and handover, timesheets, the stage checklist, and hourly cost rates.
--    Cost rates are salary information: finance roles only, like invoices and fee schedules.
alter table public.records drop constraint if exists records_collection_known;
alter table public.records add constraint records_collection_known check (collection in (
  'approvals','waits','team','contacts','leads','projects','milestones','tasks','appts','visits','invoices','expenses',
  'docs','templates','portfolio','campaigns','content','ideas','activity','drawings','changes','questions','messages',
  'groups','feestages','pcusage','pcdevices','sirooms','sitasks','siinsp','sievid','sifind','sidraw','simat','meta','projfees',
  'moms','cdecisions','consults','materials','snags','timesheets','checklist','rates')) not valid;

create or replace function public.can_read(col text) returns boolean language sql stable set search_path = public, pg_temp as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages','projfees','rates') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col in ('pcusage','pcdevices') then public.is_boss()
    when col in ('leads','campaigns','content','ideas') then public.can_see_pipeline()
    else true
  end $$;
create or replace function public.can_write(col text) returns boolean language sql stable set search_path = public, pg_temp as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages','projfees') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col = 'rates' then public.is_boss()
    when col in ('pcusage','pcdevices','team','groups') then public.is_boss()
    when col in ('leads','campaigns','content','ideas') then public.can_see_pipeline()
    else true
  end $$;
-- a timesheet line is the person's own: only they (or the principal/admin) write it
create or replace function public.timesheet_guard() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if coalesce(new.collection, old.collection) <> 'timesheets' or auth.uid() is null or public.is_boss() then return coalesce(new, old); end if;
  if (tg_op <> 'INSERT' and old.data ->> 'who' is distinct from public.my_team_id()) or (tg_op <> 'DELETE' and new.data ->> 'who' is distinct from public.my_team_id()) then
    raise exception 'You can only record your own hours' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.timesheet_guard() from public, anon, authenticated;
drop trigger if exists timesheet_guard on public.records;
create trigger timesheet_guard before insert or update or delete on public.records for each row execute function public.timesheet_guard();

-- ---------------------------------------------------------------------------------------------------------------
-- UNDO (returns to 0008):
-- drop trigger if exists drawing_release_guard on public.records; drop trigger if exists project_lead_guard on public.records;
-- drop function if exists public.drawing_release_guard(); drop function if exists public.project_lead_guard(); drop function if exists public.dw_state(jsonb);
-- drop trigger if exists timesheet_guard on public.records; drop function if exists public.timesheet_guard();
-- re-run 0008's records_collection_known, can_read and can_write (after removing any records in the new collections).
-- then re-run my_role() from 0006 (with "set search_path = public, pg_temp") and the members_role_check from 0005.
-- Members already given one of the five new roles must be moved to an existing role first, or the old check fails.
