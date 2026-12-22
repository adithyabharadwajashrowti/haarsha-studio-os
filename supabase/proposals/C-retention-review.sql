-- PROPOSAL C (read-only; deletes nothing): files that a retention rule would cover.
-- Lists site evidence and superseded document revisions for projects completed more than :months months ago.
-- The studio decides the rule; any removal is a separate, approved step through the Storage API.
with done as (
  select id, data ->> 'name' as name, coalesce(nullif(data ->> 'end', ''), '1900-01-01')::date as ended
  from public.records where collection = 'projects' and data ->> 'stage' = 'Completed'
)
select d.name as project, d.ended, 'site evidence' as kind, count(*) as files
from done d join public.records e on e.collection = 'sievid' and e.data ->> 'pid' = d.id
where d.ended < current_date - interval '24 months'          -- change 24 to the agreed number of months
group by 1, 2
union all
select d.name, d.ended, 'older document revisions', sum(greatest(jsonb_array_length(x.data -> 'revs') - 1, 0))
from done d join public.records x on x.collection = 'docs' and x.data ->> 'pid' = d.id
where d.ended < current_date - interval '24 months'
group by 1, 2
order by 2;
