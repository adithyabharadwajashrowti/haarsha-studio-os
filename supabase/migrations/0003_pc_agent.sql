-- Office PC usage: the Studio OS PC agent on each office computer reports the day's app usage here.
-- Run after 0001 and 0002.
--
-- How it stays safe:
-- * Each PC has its own device token, created in the dashboard (Office PCs -> Add a PC). Only a SHA-256
--   hash of the token is stored, in a "pcdevices" record. The PC never holds the service key.
-- * The agent can do exactly one thing: call pc_report() for its own device. It cannot read anything.
-- * Device records and usage reports can only be seen by the principal and the studio administrator.

-- 1. device records and usage are principal/administrator only
create or replace function public.can_read(col text) returns boolean
language sql stable as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col in ('pcusage','pcdevices') then public.is_boss()
    else true
  end
$$;

create or replace function public.can_write(col text) returns boolean
language sql stable as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col in ('pcusage','pcdevices','team','groups') then public.is_boss()
    else true
  end
$$;

-- 2. the one function the PC agent calls
-- p_apps: {"AutoCAD": 212, "WhatsApp Web": 34, ...}  minutes so far today on this PC (cumulative, so re-sending is safe)
create or replace function public.pc_report(p_token text, p_user text, p_day date, p_first text, p_last text, p_apps jsonb, p_agent text default '')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  dev    jsonb;
  devid  text;
  who    text;
  pc     text;
  rid    text;
  cur    jsonb;
  bypc   jsonb;
  times  jsonb;
  apps   jsonb;
  total  int;
  today  date := (now() at time zone 'Asia/Kolkata')::date;
  stamp  text := to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI');
begin
  if p_token is null or length(p_token) < 20 then raise exception 'missing device token' using errcode = '28000'; end if;
  select id, data into devid, dev from public.records
   where collection = 'pcdevices' and data ->> 'tokenHash' = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and coalesce((data ->> 'active')::boolean, true)
   limit 1;
  if dev is null then raise exception 'unknown or removed device' using errcode = '28000'; end if;

  -- sanity checks, so a tampered agent can't write nonsense
  if p_day is null or p_day < today - 7 or p_day > today + 1 then raise exception 'day out of range'; end if;
  if jsonb_typeof(p_apps) <> 'object' then raise exception 'apps must be an object'; end if;
  if (select count(*) from jsonb_object_keys(p_apps)) > 150 then raise exception 'too many apps'; end if;
  if exists (select 1 from jsonb_each(p_apps) e where length(e.key) > 60 or jsonb_typeof(e.value) <> 'number' or (e.value)::numeric < 0 or (e.value)::numeric > 1440) then
    raise exception 'bad app entry';
  end if;
  select coalesce(sum((value)::numeric), 0)::int into total from jsonb_each(p_apps);
  if total > 1440 then raise exception 'more than 24 hours in a day'; end if;
  if coalesce(p_first, '') !~ '^([01]\d|2[0-3]):[0-5]\d$' or coalesce(p_last, '') !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'bad time'; end if;

  -- who is using it: a per-Windows-user mapping for shared PCs, otherwise the person the PC is assigned to
  who := coalesce(nullif(dev -> 'users' ->> lower(coalesce(p_user, '')), ''), nullif(dev ->> 'who', ''));
  if who is null then raise exception 'PC is not assigned to anyone yet'; end if;
  pc := coalesce(nullif(dev ->> 'name', ''), devid);

  -- merge into that person's record for the day (one person can use more than one PC)
  rid := 'pc-' || who || '-' || p_day::text;
  select data into cur from public.records where collection = 'pcusage' and id = rid;
  bypc  := coalesce(cur -> 'byPc', '{}'::jsonb) || jsonb_build_object(pc, p_apps);
  times := coalesce(cur -> 'times', '{}'::jsonb) || jsonb_build_object(pc, jsonb_build_object('first', p_first, 'last', p_last));
  select coalesce(jsonb_object_agg(k, s), '{}'::jsonb) into apps from (
    select a.key as k, sum((a.value)::numeric)::int as s
    from jsonb_each(bypc) p, jsonb_each(p.value) a group by a.key) x;

  insert into public.records (collection, id, data) values ('pcusage', rid, jsonb_build_object(
    'id', rid, 'date', p_day::text, 'who', who,
    'pc', (select string_agg(k, ', ' order by k) from jsonb_object_keys(bypc) k),
    'first', (select min(t.value ->> 'first') from jsonb_each(times) t),
    'last',  (select max(t.value ->> 'last')  from jsonb_each(times) t),
    'apps', apps, 'byPc', bypc, 'times', times))
  on conflict (collection, id) do update set data = excluded.data;

  update public.records set data = data || jsonb_build_object('lastSeen', stamp, 'lastUser', coalesce(p_user, ''), 'agent', coalesce(p_agent, ''))
   where collection = 'pcdevices' and id = devid;
  return jsonb_build_object('ok', true, 'who', who, 'pc', pc, 'day', p_day);
end $$;

revoke all on function public.pc_report(text, text, date, text, text, jsonb, text) from public;
grant execute on function public.pc_report(text, text, date, text, text, jsonb, text) to anon, authenticated;

-- 3. keep the audit log useful: don't log every 5-minute usage report or "last seen" stamp
create or replace function public.records_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.collection, old.collection) = 'pcusage' then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and new.collection = 'pcdevices'
     and (old.data - 'lastSeen' - 'lastUser' - 'agent') = (new.data - 'lastSeen' - 'lastUser' - 'agent') then return new; end if;
  if tg_op = 'DELETE' then
    insert into public.audit_log (actor, op, collection, record_id, before) values (nullif(public.my_email(), ''), tg_op, old.collection, old.id, old.data);
    return old;
  elsif tg_op = 'UPDATE' then
    if new.data is distinct from old.data then
      insert into public.audit_log (actor, op, collection, record_id, before, after) values (nullif(public.my_email(), ''), tg_op, new.collection, new.id, old.data, new.data);
    end if;
    return new;
  else
    insert into public.audit_log (actor, op, collection, record_id, after) values (nullif(public.my_email(), ''), tg_op, new.collection, new.id, new.data);
    return new;
  end if;
end $$;
