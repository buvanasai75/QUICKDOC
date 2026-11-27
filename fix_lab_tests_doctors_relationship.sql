-- ============================================================
-- FIX: "Could not find a relationship between 'lab_tests' and
-- 'doctors' in the schema cache"
--
-- This is a Supabase/PostgREST error, not an app bug — it means the
-- REST API layer doesn't currently see a foreign key from
-- lab_tests.doctor_id -> doctors.id, so it can't do the embedded
-- `doctors(users(name))` lookup the Lab Tests page relies on.
--
-- Run each step below, in order, in the Supabase SQL editor.
-- ============================================================

-- STEP 1 — Check what foreign keys actually exist on lab_tests right now.
-- You're looking for a row where constrained_column = 'doctor_id' and
-- foreign_table_name = 'doctors'. If that row is MISSING, the constraint
-- was never actually created (even though lab_tests_feature.sql defines
-- it) — maybe that script errored partway through, or an older version
-- of the table was created without it.
select
  tc.constraint_name,
  kcu.column_name as constrained_column,
  ccu.table_name as foreign_table_name,
  ccu.column_name as foreign_column_name
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name
join information_schema.constraint_column_usage ccu on tc.constraint_name = ccu.constraint_name
where tc.table_name = 'lab_tests' and tc.constraint_type = 'FOREIGN KEY';

-- STEP 2 — If the doctor_id -> doctors row was missing above, add it.
-- Safe to run even if you're not sure — it only adds the constraint if
-- it doesn't already exist, and will error harmlessly if it does.
do $$
begin
  if not exists (
    select 1 from information_schema.table_constraints
    where table_name = 'lab_tests' and constraint_name = 'lab_tests_doctor_id_fkey'
  ) then
    alter table lab_tests
      add constraint lab_tests_doctor_id_fkey
      foreign key (doctor_id) references doctors(id) on delete set null;
  end if;
end $$;

-- STEP 3 — Force PostgREST to reload its schema cache. This is the step
-- that's most likely to actually fix it even if STEP 1 showed the FK
-- already existed — PostgREST caches the schema and doesn't always pick
-- up new relationships immediately after they're created via SQL editor.
notify pgrst, 'reload schema';

-- If the error persists after running all 3 steps, also try the manual
-- reload button: Supabase Dashboard -> Project Settings -> API ->
-- "Reload schema cache" (or Database -> Roles -> restart PostgREST from
-- the "..." menu, depending on dashboard version).
