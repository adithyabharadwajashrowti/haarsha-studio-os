-- PROPOSAL A (not applied): staff in the roles below see only the projects they are on,
-- and only the tasks, milestones, meetings, site visits, documents, drawings and site records of those projects.
-- Principal, admin, senior architects, project architects and accounts keep seeing every project.
-- Their own tasks stay visible even on other projects. Undo: run 0006's can_read_row again.
create or replace function public.limited_to_own_projects() returns boolean language sql stable set search_path to 'public' as $$
  select public.my_role() in ('Junior Architect', 'Drafting Team', 'Interior Designer')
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
    when public.limited_to_own_projects() and col = 'projects' then public.on_project_team(d ->> 'id')
    when public.limited_to_own_projects() and col in ('tasks','milestones','appts','visits','drawings','changes','questions','messages','groups','activity',
                                                       'sirooms','sitasks','siinsp','sievid','sifind','sidraw','simat') then
      coalesce(d ->> 'pid', '') = '' or public.on_project_team(d ->> 'pid') or d ->> 'who' = public.my_team_id()
    when public.limited_to_own_projects() and col in ('contacts','leads') then
      exists (select 1 from public.records p where p.collection = 'projects' and p.data ->> 'client' = coalesce(d ->> 'cid', d ->> 'id')
              and p.data -> 'team' ? public.my_team_id())
    when col = 'docs' then public.can_read_doc(d)
    else public.can_read(col)
  end
$$;
