-- Website enquiries: the public site's "Start a project" form writes here (with the public anon key),
-- and each enquiry instantly becomes a contact and a new lead in Studio OS, assigned to the principal,
-- with a follow-up due today so it shows in the Action Centre. Run after 0001_studio_os.sql.

create table if not exists public.enquiries (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  name         text not null check (char_length(name) between 2 and 120),
  phone        text not null check (char_length(phone) between 8 and 30),
  email        text check (email is null or char_length(email) <= 200),
  project_type text check (project_type is null or char_length(project_type) <= 80),
  location     text check (location is null or char_length(location) <= 200),
  size         text check (size is null or char_length(size) <= 120),
  timeline     text check (timeline is null or char_length(timeline) <= 80),
  budget       text check (budget is null or char_length(budget) <= 80),
  message      text check (message is null or char_length(message) <= 3000),
  source       text check (source is null or char_length(source) <= 120),
  page         text check (page is null or char_length(page) <= 300),
  consent      boolean not null default false,
  lead_id      text
);

alter table public.enquiries enable row level security;
grant insert on public.enquiries to anon, authenticated;
grant select on public.enquiries to authenticated;

drop policy if exists enquiries_insert on public.enquiries;
create policy enquiries_insert on public.enquiries for insert to anon, authenticated with check (consent);
drop policy if exists enquiries_read on public.enquiries;
create policy enquiries_read on public.enquiries for select to authenticated
  using (public.my_role() in ('Principal Architect','Studio Administrator','Senior Architect','Accounts Manager','Marketing Team'));

create or replace function public.enquiry_to_studio() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  owner text := coalesce((select team_id from public.members where role = 'Principal Architect' and active order by created_at limit 1), '');
  k     text := replace(left(new.id::text, 13), '-', '');
  cid   text := 'c-web-' || k;
  lid   text := 'l-web-' || k;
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
  -- simple flood guard: at most 3 enquiries from one phone number per hour
  if (select count(*) from public.enquiries where phone = new.phone and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Too many enquiries from this number. Please call the studio instead.';
  end if;
  new.lead_id := lid;

  insert into public.records (collection, id, data) values ('contacts', cid, jsonb_build_object(
    'id', cid, 'name', new.name, 'cat', 'Prospective Client', 'email', coalesce(new.email, ''), 'phone', new.phone, 'addr', '',
    'owner', owner, 'req', coalesce(nullif(new.message, ''), new.project_type, ''), 'style', '', 'loc', coalesce(new.location, ''), 'budget', 0,
    'ptype', cat, 'source', 'Website', 'notes', details, 'follow', today,
    'history', jsonb_build_array(jsonb_build_object('d', today, 't', 'Website enquiry: ' || details, 'by', owner)), 'created', today))
  on conflict (collection, id) do nothing;

  insert into public.records (collection, id, data) values ('leads', lid, jsonb_build_object(
    'id', lid, 'cid', cid, 'title', coalesce(nullif(new.project_type, ''), 'Project') || coalesce(' in ' || nullif(new.location, ''), ''),
    'stage', 'New Inquiry', 'owner', owner, 'value', 0, 'created', today, 'source', 'Website',
    'notes', jsonb_build_array(jsonb_build_object('d', today, 't', coalesce(nullif(new.message, ''), 'No message') || ' (' || details || ')', 'by', owner))))
  on conflict (collection, id) do nothing;

  insert into public.records (collection, id, data) values ('activity', 'ac-web-' || k, jsonb_build_object(
    'id', 'ac-web-' || k, 'd', stamp, 'type', 'inquiry', 't', 'New website enquiry: ' || new.name || coalesce(', ' || nullif(new.project_type, ''), ''), 'pid', '', 'by', ''))
  on conflict (collection, id) do nothing;
  return new;
end $$;

drop trigger if exists enquiry_to_studio on public.enquiries;
create trigger enquiry_to_studio before insert on public.enquiries for each row execute function public.enquiry_to_studio();
