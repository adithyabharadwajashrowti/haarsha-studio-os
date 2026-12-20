-- Studio OS: database schema for Supabase.
-- Run once in Supabase -> SQL Editor (or `supabase db push`).
--
-- Design: every studio record (projects, tasks, invoices, drawings, site changes...) is stored as one row in
-- `records`, keyed by (collection, id), with the record itself in `data` (jsonb). This matches the app's data
-- model one-to-one, so new fields never need a migration. Access is controlled per collection by role.

-- ---------- team members (who can sign in, and their role) ----------
create table if not exists public.members (
  email      text primary key check (email = lower(email)),
  team_id    text not null unique,           -- matches the id of this person in the `team` collection
  name       text not null,
  role       text not null check (role in (
               'Principal Architect','Studio Administrator','Senior Architect','Project Architect',
               'Junior Architect','Interior Designer','Drafting Team','Accounts Manager','Marketing Team')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- all studio records ----------
create table if not exists public.records (
  collection text not null,
  id         text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text,
  primary key (collection, id)
);
alter table public.records replica identity full;   -- realtime deletes carry the full row

-- ---------- audit trail (who changed what, when) ----------
create table if not exists public.audit_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  actor      text,
  op         text not null,
  collection text not null,
  record_id  text not null,
  before     jsonb,
  after      jsonb
);
create index if not exists audit_log_record on public.audit_log (collection, record_id, at desc);

-- ---------- raw WhatsApp messages received by the webhook ----------
create table if not exists public.wa_inbox (
  id          text primary key,                -- WhatsApp message id
  received_at timestamptz not null default now(),
  group_id    text,
  from_number text,
  payload     jsonb not null,
  processed   boolean not null default false,
  result      jsonb,
  error       text
);

-- ---------- helper functions ----------
create or replace function public.my_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where email = public.my_email() and active
$$;

create or replace function public.is_boss() returns boolean
language sql stable as $$ select coalesce(public.my_role() in ('Principal Architect','Studio Administrator'), false) $$;

-- who may read a collection
create or replace function public.can_read(col text) returns boolean
language sql stable as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col = 'pcusage' then public.is_boss()
    else true
  end
$$;

-- who may create, change or delete records in a collection
create or replace function public.can_write(col text) returns boolean
language sql stable as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col in ('pcusage','team','groups') then public.is_boss()
    else true
  end
$$;

-- ---------- triggers ----------
create or replace function public.records_stamp() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := nullif(public.my_email(), '');
  return new;
end $$;
drop trigger if exists records_stamp on public.records;
create trigger records_stamp before insert or update on public.records
  for each row execute function public.records_stamp();

create or replace function public.records_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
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
drop trigger if exists records_audit on public.records;
create trigger records_audit after insert or update or delete on public.records
  for each row execute function public.records_audit();

-- ---------- row-level security ----------
alter table public.members   enable row level security;
alter table public.records   enable row level security;
alter table public.audit_log enable row level security;
alter table public.wa_inbox  enable row level security;

drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated
  using (email = public.my_email() or public.my_role() is not null);
drop policy if exists members_admin on public.members;
create policy members_admin on public.members for all to authenticated
  using (public.is_boss()) with check (public.is_boss());

drop policy if exists records_select on public.records;
create policy records_select on public.records for select to authenticated using (public.can_read(collection));
drop policy if exists records_insert on public.records;
create policy records_insert on public.records for insert to authenticated with check (public.can_write(collection));
drop policy if exists records_update on public.records;
create policy records_update on public.records for update to authenticated using (public.can_write(collection)) with check (public.can_write(collection));
drop policy if exists records_delete on public.records;
create policy records_delete on public.records for delete to authenticated using (public.can_write(collection));

drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated using (public.is_boss());
drop policy if exists inbox_read on public.wa_inbox;
create policy inbox_read on public.wa_inbox for select to authenticated using (public.is_boss());
-- the WhatsApp webhook writes with the service role key, which bypasses RLS.

-- ---------- realtime ----------
do $$ begin
  alter publication supabase_realtime add table public.records;
exception when duplicate_object then null; when undefined_object then null;
end $$;
