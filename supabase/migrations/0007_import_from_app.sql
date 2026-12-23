-- 0007: the workbook import inside the app (Settings, principal or admin).
-- Adds two rules and one column to the import log. Changes no record.
alter table public.import_batches add column if not exists members_added jsonb not null default '[]'::jsonb;
alter table public.import_batches drop constraint if exists import_batches_status_check;
alter table public.import_batches add constraint import_batches_status_check check (status in ('previewed','loaded','partial','rolled back'));
drop policy if exists import_batches_write on public.import_batches;
create policy import_batches_write on public.import_batches for insert to authenticated with check (public.is_boss());
drop policy if exists import_batches_update on public.import_batches;
create policy import_batches_update on public.import_batches for update to authenticated using (public.is_boss()) with check (public.is_boss());
