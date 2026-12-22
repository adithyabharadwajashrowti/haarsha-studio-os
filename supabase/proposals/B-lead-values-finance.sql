-- PROPOSAL B (not applied): the estimated value of each lead becomes finance-only, like project fees.
-- Needs the matching app change (lead value split out the same way as fees) published at the same time.
-- Principal, admin and accounts keep seeing values; marketing and senior architects see the pipeline without amounts.
create or replace function public.leads_value_split() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.collection = 'leads' and new.data ? 'value' then
    if auth.uid() is null or public.can_write('leadvalues') then
      insert into public.records as r (collection, id, data)
      values ('leadvalues', new.id, jsonb_build_object('id', new.id, 'value', new.data -> 'value'))
      on conflict (collection, id) do update set data = r.data || excluded.data;
    end if;
    new.data := new.data - 'value';
  end if;
  return new;
end $$;
create trigger leads_value_split before insert or update on public.records for each row execute function public.leads_value_split();
create or replace function public.can_read(col text) returns boolean language sql stable set search_path to 'public' as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages','projfees','leadvalues') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col in ('pcusage','pcdevices') then public.is_boss()
    else true
  end
$$;
create or replace function public.can_write(col text) returns boolean language sql stable set search_path to 'public' as $$
  select case
    when public.my_role() is null then false
    when col in ('invoices','expenses','feestages','projfees','leadvalues') then public.my_role() in ('Principal Architect','Studio Administrator','Accounts Manager')
    when col in ('pcusage','pcdevices','team','groups') then public.is_boss()
    else true
  end
$$;
