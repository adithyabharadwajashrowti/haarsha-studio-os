-- PC agent reports: one valid report accepted, eight hostile ones refused. Run against a local copy with 0008 applied:
--   psql -d <copy> -v ON_ERROR_STOP=0 -f tests/security/db_pc_report.sql   (everything is rolled back)
begin;
insert into public.records(collection,id,data) values ('pcdevices','dev-t',jsonb_build_object('id','dev-t','name','PC-T','who','tm-i','users','{}'::jsonb,'active',true,'tokenHash',encode(sha256(convert_to('sos_testtokentesttokentesttoken12','UTF8')),'hex'))) on conflict do nothing;
set local role anon;
select 'good', public.pc_report('sos_testtokentesttokentesttoken12','u',(now() at time zone 'Asia/Kolkata')::date,'09:00','18:00','{"AutoCAD":120,"Chrome (other sites)":30}'::jsonb,'pc-agent 1.1.0') ->> 'ok';
savepoint a; select 'proto', public.pc_report('sos_testtokentesttokentesttoken12','u',(now() at time zone 'Asia/Kolkata')::date,'09:00','18:00','{"__proto__":10}'::jsonb,''); rollback to a;
savepoint b; select 'html', public.pc_report('sos_testtokentesttokentesttoken12','u',(now() at time zone 'Asia/Kolkata')::date,'09:00','18:00','{"<img src=x onerror=alert(1)>":10}'::jsonb,''); rollback to b;
savepoint c; select 'ctrl', public.pc_report('sos_testtokentesttokentesttoken12','u',(now() at time zone 'Asia/Kolkata')::date,'09:00','18:00', jsonb_build_object(E'Ex\ncel',10),''); rollback to c;
savepoint d; select 'badtoken', public.pc_report('sos_wrongwrongwrongwrongwrong1234','u',(now() at time zone 'Asia/Kolkata')::date,'09:00','18:00','{"Excel":10}'::jsonb,''); rollback to d;
savepoint e; select 'old day', public.pc_report('sos_testtokentesttokentesttoken12','u',(now() at time zone 'Asia/Kolkata')::date - 30,'09:00','18:00','{"Excel":10}'::jsonb,''); rollback to e;
savepoint f; select 'non-object', public.pc_report('sos_testtokentesttokentesttoken12','u',(now() at time zone 'Asia/Kolkata')::date,'09:00','18:00','[1]'::jsonb,''); rollback to f;
savepoint g; select 'hours', public.pc_report('sos_testtokentesttokentesttoken12','u',(now() at time zone 'Asia/Kolkata')::date,'09:00','18:00','{"A":1000,"B":1000}'::jsonb,''); rollback to g;
savepoint h; select 'long user', public.pc_report('sos_testtokentesttokentesttoken12',repeat('u',500),(now() at time zone 'Asia/Kolkata')::date,'09:00','18:00','{"Excel":10}'::jsonb,''); rollback to h;
rollback;
