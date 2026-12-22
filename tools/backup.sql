-- Studio OS: take a snapshot of every table inside the database (schema "backup", not reachable from the apps).
-- Run in the Supabase SQL editor before any import or schema change. Change the date in the names each time.
-- Nothing is changed or removed; it only adds copies.
create schema if not exists backup;
create table backup.snap_YYYYMMDD_records   as table public.records;
create table backup.snap_YYYYMMDD_members   as table public.members;
create table backup.snap_YYYYMMDD_enquiries as table public.enquiries;
create table backup.snap_YYYYMMDD_audit_log as table public.audit_log;
create table backup.snap_YYYYMMDD_import_batches as table public.import_batches;

-- Restoring one record that was deleted or changed by mistake (every change is kept in audit_log):
--   select at, actor, op, before from public.audit_log where collection = 'projects' and record_id = 'p-ha-25-011' order by at desc;
--   then, with the studio's go-ahead, write the "before" value back:
--   insert into public.records (collection, id, data) values ('projects', 'p-ha-25-011', '<before json>'::jsonb)
--   on conflict (collection, id) do update set data = excluded.data;
-- Files in storage are not deleted when a document entry is deleted, so they can be re-linked.
