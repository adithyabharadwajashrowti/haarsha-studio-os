-- Studio OS: read-only integrity check. Lists records that point at something that does not exist.
-- Safe to run at any time; it changes nothing. An empty result means every link is intact.
with p as (select id from public.records where collection = 'projects'),
     c as (select id from public.records where collection = 'contacts'),
     t as (select id from public.records where collection = 'team'),
     i as (select id from public.records where collection = 'invoices'),
     links(collection, field, target) as (values
       ('tasks','pid','projects'), ('milestones','pid','projects'), ('invoices','pid','projects'), ('expenses','pid','projects'),
       ('appts','pid','projects'), ('visits','pid','projects'), ('docs','pid','projects'), ('drawings','pid','projects'),
       ('changes','pid','projects'), ('feestages','pid','projects'), ('groups','pid','projects'), ('projfees','id','projects'),
       ('sirooms','pid','projects'), ('sitasks','pid','projects'), ('siinsp','pid','projects'), ('sievid','pid','projects'),
       ('sifind','pid','projects'), ('sidraw','pid','projects'), ('simat','pid','projects'),
       ('projects','client','contacts'), ('leads','cid','contacts'), ('docs','cid','contacts'),
       ('tasks','who','team'), ('siinsp','inspector','team'), ('contacts','owner','team'), ('leads','owner','team'))
select r.collection, r.id, l.field, r.data ->> l.field as points_to, l.target as missing_in
from public.records r join links l on l.collection = r.collection
where coalesce(r.data ->> l.field, '') <> ''
  and not exists (select 1 from public.records x where x.collection = l.target and x.id = r.data ->> l.field)
union all
-- team records whose sign-in is missing, and sign-ins with no team record
select 'members', m.email, 'team_id', m.team_id, 'team' from public.members m
where not exists (select 1 from public.records x where x.collection = 'team' and x.id = m.team_id)
union all
-- a project whose team lists someone who is not on the team
select 'projects', r.id, 'team', tm, 'team' from public.records r, jsonb_array_elements_text(coalesce(r.data -> 'team', '[]')) tm
where r.collection = 'projects' and not exists (select 1 from public.records x where x.collection = 'team' and x.id = tm)
order by 1, 2;
