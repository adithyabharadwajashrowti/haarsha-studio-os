-- The people the database suites sign in as (db_roles_helper.sh: user n = 00000000-0000-0000-0000-00000000000n).
-- 1 principal (tm-b), 2 junior (tm-j), 3 accounts, 4 site inspector (tm-i), 5 admin whose email is not confirmed,
-- 6 senior (tm-s), 7 admin, 8 marketing (tm-mkt), 9 drafting (tm-drf), 10 associate, 11 project coordinator,
-- 12 site architect (tm-sitea), 13 BIM / CAD (tm-bim), 14 3D visualiser, 15 project architect (tm-pa).
-- 40-43 have logins but no studio membership: the chat suites give them chat profiles (client, contractors, outsider).
insert into auth.users(id, email, email_confirmed_at)
select format('00000000-0000-0000-0000-%s', lpad(n::text, 12, '0'))::uuid, e, case when n = 5 then null else now() end from (values
 (1,'boss@s.in'),(2,'jr@s.in'),(3,'acc@s.in'),(4,'insp@s.in'),(5,'adm2@s.in'),(6,'sr@s.in'),(7,'adm@s.in'),(8,'mkt@s.in'),
 (9,'drf@s.in'),(10,'assoc@s.in'),(11,'coord@s.in'),(12,'sitea@s.in'),(13,'bim@s.in'),(14,'viz@s.in'),(15,'pa@s.in'),
 (40,'client@ex.com'),(41,'ravi@ex.com'),(42,'second@ex.com'),(43,'outsider@ex.com')) v(n, e);
insert into public.members(email, team_id, name, role) values
 ('boss@s.in','tm-b','Boss','Principal Architect'), ('jr@s.in','tm-j','Junior','Junior Architect'),
 ('acc@s.in','tm-acc','Accounts','Accounts Manager'), ('insp@s.in','tm-i','Inspector','Site Inspector'),
 ('adm2@s.in','tm-adm2','Second admin','Studio Administrator'), ('sr@s.in','tm-s','Senior','Senior Architect'),
 ('adm@s.in','tm-adm','Admin','Studio Administrator'), ('mkt@s.in','tm-mkt','Marketing','Marketing Team'),
 ('drf@s.in','tm-drf','Drafting','Drafting Team'), ('assoc@s.in','tm-assoc','Associate','Associate Architect'),
 ('coord@s.in','tm-coord','Coordinator','Project Coordinator'), ('sitea@s.in','tm-sitea','Site Architect','Site Architect'),
 ('bim@s.in','tm-bim','BIM','BIM / CAD Team'), ('viz@s.in','tm-viz','Visualiser','3D Visualiser'),
 ('pa@s.in','tm-pa','Project Architect','Project Architect');
-- a few records the access tests count: one each of invoice, expense, lead, and two inspections (one the inspector's own)
insert into public.records(collection, id, data) values
 ('invoices','i9','{"id":"i9","pid":"p1","amount":100000,"status":"Sent"}'),
 ('expenses','e9','{"id":"e9","pid":"p1","amount":2500,"what":"Site visit"}'),
 ('leads','l1','{"id":"l1","title":"Residence enquiry","source":"Referral","stage":"New"}'),
 ('siinsp','si1','{"id":"si1","pid":"p1","inspector":"tm-i","status":"Scheduled"}'),
 ('siinsp','si2','{"id":"si2","pid":"p1","inspector":"tm-s","status":"Scheduled"}');
