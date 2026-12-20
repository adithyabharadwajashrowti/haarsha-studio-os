-- Add the people who can sign in. Run in Supabase -> SQL Editor after the migration.
-- team_id must match the person's id in the team list you import (Team sheet, column "ID").
-- Then create each person's login in Supabase -> Authentication -> Users -> "Invite user" (same email).
insert into public.members (email, team_id, name, role) values
  ('harsha@REPLACE-ME.com',  'tm-harsha',  'Harsha Ravindra Prasad',      'Principal Architect'),
  ('adithyabharadwajashrowti@gmail.com', 'tm-adithya', 'Adithya Bharadwaja Shrowti', 'Studio Administrator')
on conflict (email) do update set team_id = excluded.team_id, name = excluded.name, role = excluded.role, active = true;
