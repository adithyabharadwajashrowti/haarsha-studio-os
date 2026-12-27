#!/bin/bash
q() { su postgres -c "psql -d sbt5 -Atq" 2>&1 | grep -v '^$' | grep -v '^0000\|^{' | tr '\n' ' '; }
claims() { echo "select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000$1',true); select set_config('request.jwt.claims','{\"email\":\"$2\",\"sub\":\"00000000-0000-0000-0000-00000000000$1\"}',true);"; }
r=$(q <<SQL
begin; set local role authenticated; $(claims 2 jr@s.in) delete from public.records where collection='projects' and id='p1'; reset role; select 'left:'||count(*) from public.records where collection='projects' and id='p1'; rollback;
SQL
); echo "$r" | grep -q "left:1" && echo "PASS  junior delete of a project removes nothing (owner sees it)" || echo "FAIL  junior delete: $r"
r=$(q <<SQL
begin; set local role authenticated; $(claims 4 insp@s.in) delete from public.records where collection='projects' and id='p2'; reset role; select 'left:'||count(*) from public.records where collection='projects' and id='p2'; rollback;
SQL
); echo "$r" | grep -q "left:1" && echo "PASS  inspector delete of a project removes nothing (owner sees it)" || echo "FAIL  inspector delete: $r"
r=$(q <<SQL
begin; update public.members set active=false where role='Principal Architect';
set local role authenticated; $(claims 7 adm@s.in)
insert into public.members(email,role,team_id,active,name) values ('p2@s.in','Principal Architect','tm-p2',true,'P');
reset role; select 'added:'||count(*) from public.members where email='p2@s.in';
set local role authenticated; $(claims 7 adm@s.in)
insert into public.members(email,role,team_id,active,name) values ('p3@s.in','Principal Architect','tm-p3',true,'P3');
rollback;
SQL
); echo "$r" | grep -q "added:1" && echo "PASS  admin may add the first principal when none is active" || echo "FAIL  bootstrap: $r"
echo "$r" | grep -q "Only the principal" && echo "PASS  ...but not a second one once a principal exists" || echo "FAIL  second principal: $r"
# enquiry limits as the public website
r=$(q <<SQL
begin; set local role anon;
do \$\$ declare i int; begin for i in 1..20 loop insert into public.enquiries(name,phone,email,consent) values ('Spam '||i, '+91 90000 '||lpad(i::text,5,'0'), 'x'||i||'@ex.com', true); end loop; end \$\$;
insert into public.enquiries(name,phone,consent) values ('One too many','+91 98888 77777', true);
rollback;
SQL
); echo "$r" | grep -q "receiving a lot of enquiries" && echo "PASS  21st enquiry in 10 minutes refused (website flood)" || echo "FAIL  flood: $r"
r=$(q <<SQL
begin; set local role anon;
insert into public.enquiries(name,phone,email,consent) values ('Aa','+91 91111 00001','same@ex.com', true);
insert into public.enquiries(name,phone,email,consent) values ('Bb','+91 91111 00002','same@ex.com', true);
insert into public.enquiries(name,phone,email,consent) values ('Cc','+91 91111 00003','same@ex.com', true);
insert into public.enquiries(name,phone,email,consent) values ('Dd','+91 91111 00004','SAME@ex.com', true);
rollback;
SQL
); echo "$r" | grep -q "this email address" && echo "PASS  4th enquiry from one email in an hour refused" || echo "FAIL  email limit: $r"
r=$(q <<SQL
begin; set local role anon; insert into public.enquiries(name,phone,email,consent,message) values ('Priya <b>R</b>','+91 92222 33333','p@ex.com', true,'<img src=x onerror=alert(1)>'); reset role;
select 'lead:'||count(*) from public.records where collection='leads' and data->>'source'='Website'; rollback;
SQL
); echo "$r" | grep -q "lead:1" && echo "PASS  a normal enquiry still creates its lead (HTML kept as text)" || echo "FAIL  normal enquiry: $r"
r=$(q <<SQL
begin; set local role anon; insert into public.enquiries(name,phone,consent) values ('No consent','+91 93333 44444', false); rollback;
SQL
); echo "$r" | grep -q "row-level security" && echo "PASS  enquiry without consent refused" || echo "FAIL  consent: $r"
r=$(q <<SQL
begin; set local role anon; select count(*) from public.enquiries; rollback;
SQL
); echo "$r" | grep -q "permission denied" && echo "PASS  public cannot read enquiries" || echo "FAIL  anon read: $r"
