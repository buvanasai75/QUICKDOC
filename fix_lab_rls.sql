-- ============================================================
-- FIX: RLS is still enabled on lab_techs / lab_tests, which
-- blocks every insert (including "Add Lab Technician" from the
-- admin panel). This app doesn't use Supabase Auth — it does its
-- own login with the users table — so RLS must be OFF on every
-- table, same as the rest of the schema.
-- ============================================================

alter table lab_techs disable row level security;
alter table lab_tests disable row level security;

-- Run this to confirm both now show rowsecurity = false:
-- select tablename, rowsecurity from pg_tables where tablename in ('lab_techs','lab_tests');
