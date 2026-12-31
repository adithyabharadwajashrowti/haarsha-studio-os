-- 0013: the studio's consultant deliverables tracker (Harsha Architects, 30 Dec 2026). Apply after 0012. Additive.
-- One record per project and deliverable in records ('ctrack', id ct:<project>:<deliverable>). Who accepted a
-- submission is recorded by the system: nobody can accept in someone else's name or change an acceptance record.

alter table public.records drop constraint if exists records_collection_known;
alter table public.records add constraint records_collection_known check (collection in (
  'approvals','waits','team','contacts','leads','projects','milestones','tasks','appts','visits','invoices','expenses',
  'docs','templates','portfolio','campaigns','content','ideas','activity','drawings','changes','questions','messages',
  'groups','feestages','pcusage','pcdevices','sirooms','sitasks','siinsp','sievid','sifind','sidraw','simat','meta','projfees',
  'moms','cdecisions','consults','materials','snags','timesheets','checklist','rates','sitechecks','ctrack')) not valid;
alter table public.records validate constraint records_collection_known;

create or replace function public.ctrack_guard() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare me text := public.my_team_id(); d jsonb := coalesce(new.data, old.data); o jsonb := case when tg_op = 'UPDATE' then old.data else '{}'::jsonb end;
  p jsonb; may_accept boolean;
begin
  if coalesce(new.collection, old.collection) <> 'ctrack' or auth.uid() is null then return coalesce(new, old); end if;
  if tg_op <> 'DELETE' and (new.id is distinct from 'ct:' || (new.data ->> 'pid') || ':' || (new.data ->> 'del')
                            or coalesce(new.data ->> 'del', '') !~ '^[A-Z]{3}-[0-9]{2}$') then
    raise exception 'A tracker record is named after its project and deliverable' using errcode = '23514';
  end if;
  if tg_op <> 'DELETE' and coalesce(new.data ->> 'status', 'Planned') not in ('Planned', 'Received', 'In review', 'Revise', 'Accepted', 'N/A') then
    raise exception 'Unknown status' using errcode = '23514';
  end if;
  select r.data into p from public.records r where r.collection = 'projects' and r.id = d ->> 'pid';
  if p is null then raise exception 'No such project' using errcode = '23503'; end if;
  -- the project's team keeps its tracker (the principal, associates and senior architects for any project)
  -- every test here is coalesced: an unknown (no team id, no lead named) counts as "no", never as a pass
  if not coalesce(public.is_boss() or coalesce(public.my_title(), '') in ('Associate Architect', 'Senior Architect') or public.on_project_team(d ->> 'pid')
          or me in (p ->> 'projLead', p ->> 'deputy', p -> 'cover' ->> 'acting'), false) then
    raise exception 'Only the project team keeps its consultant tracker' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    if not public.is_boss() then raise exception 'Mark it N/A with a reason instead' using errcode = '42501'; end if;
    return old;
  end if;
  may_accept := coalesce(public.is_boss() or coalesce(public.my_title(), '') in ('Associate Architect', 'Senior Architect')
    or me in (p ->> 'projLead', p -> 'cover' ->> 'acting')
    or me = (p -> 'cons' -> 'firms' -> split_part(new.data ->> 'del', '-', 1) ->> 'reviewer'), false);   -- or the package's studio reviewer
  if new.data ->> 'status' = 'Accepted' and coalesce(o ->> 'status', '') <> 'Accepted' then
    if not may_accept then raise exception 'The package reviewer or the project lead accepts a submission' using errcode = '42501'; end if;
    if me is null or new.data ->> 'accBy' is distinct from me then raise exception 'The person accepting is recorded by the system' using errcode = '42501'; end if;
  elsif (new.data -> 'accBy') is distinct from (o -> 'accBy') or (new.data -> 'accAt') is distinct from (o -> 'accAt') then
    if not (new.data ->> 'status' is distinct from 'Accepted' and new.data -> 'accBy' is null) then   -- clearing it when reopened is allowed
      raise exception 'The acceptance record cannot be changed' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.ctrack_guard() from public, anon, authenticated;
drop trigger if exists ctrack_guard on public.records;
create trigger ctrack_guard before insert or update or delete on public.records for each row execute function public.ctrack_guard();

-- ---------------------------------------------------------------------------------------------------------------
-- UNDO: drop trigger if exists ctrack_guard on public.records; drop function if exists public.ctrack_guard();
--       delete from public.records where collection = 'ctrack'; then re-run the collection check from 0010 (section 5).
