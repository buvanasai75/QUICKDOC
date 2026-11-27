-- This app uses its own custom login (users table + Express sessions),
-- not Supabase Auth — so RLS policies tied to auth.uid() don't apply here.
-- Access control already happens in server.js (role checks on routes/session).
-- Disabling RLS lets the browser's anon key read/write normally, matching
-- how this app is actually built.
--
-- Uses "IF EXISTS" on every line so that if ANY one table is missing from
-- your project, that single line is skipped instead of failing the whole
-- script and silently rolling back every disable before it (this is what
-- caused RLS to look "still on" even after running this file previously).

alter table if exists users        disable row level security;
alter table if exists hospitals    disable row level security;
alter table if exists doctors      disable row level security;
alter table if exists patients     disable row level security;
alter table if exists appointments disable row level security;
alter table if exists messages     disable row level security;
alter table if exists specialities disable row level security;
alter table if exists places       disable row level security;
alter table if exists lab_techs    disable row level security;

-- Confirm every table that actually exists is now off:
select tablename, rowsecurity from pg_tables
where schemaname = 'public'
  and tablename in ('users','hospitals','doctors','patients','appointments','messages','specialities','places','lab_techs');

