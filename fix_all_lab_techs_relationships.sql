-- ============================================================
-- COMPREHENSIVE FIX #2: lab_techs is missing FKs too, for the exact
-- same reason as lab_tests (see fix_all_lab_tests_relationships.sql).
--
-- lab_tests_feature.sql creates BOTH lab_techs and lab_tests via
-- `create table if not exists`. If either table already existed when
-- that script ran, its entire CREATE TABLE — including every
-- constraint defined inside — was skipped as a no-op. This script
-- covers all 3 foreign keys on lab_techs (user_id, hospital_id,
-- doctor_id), so you don't hit them one at a time the way lab_tests
-- surfaced doctor_id, then hospital_id.
--
-- Run each step below, in order, in the Supabase SQL editor.
-- ============================================================

-- STEP 1 — See which of the 3 expected foreign keys on lab_techs
-- currently exist.
select
  kcu.column_name,
  tc.constraint_name
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name
where tc.table_name = 'lab_techs' and tc.constraint_type = 'FOREIGN KEY'
order by kcu.column_name;
-- Expected: doctor_id, hospital_id, user_id

-- STEP 2 — Clean up any orphaned references before adding constraints
-- (same reasoning as the lab_tests fix — a FK add fails if orphaned
-- data already exists on that column).
update lab_techs set user_id = null
  where user_id is not null and not exists (select 1 from users r where r.id = lab_techs.user_id);
update lab_techs set hospital_id = null
  where hospital_id is not null and not exists (select 1 from hospitals r where r.id = lab_techs.hospital_id);
update lab_techs set doctor_id = null
  where doctor_id is not null and not exists (select 1 from doctors r where r.id = lab_techs.doctor_id);

-- STEP 2b — user_id is "on delete cascade" in the original design (a
-- deleted login should take their lab_techs row with it), not "on
-- delete set null" like the others. If STEP 1 already showed user_id
-- has its FK, the update above was a no-op and there's nothing to
-- worry about here.

-- STEP 3 — Add whichever of the 3 constraints are missing.
do $$
begin
  if not exists (select 1 from information_schema.table_constraints where table_name='lab_techs' and constraint_name='lab_techs_user_id_fkey') then
    alter table lab_techs add constraint lab_techs_user_id_fkey foreign key (user_id) references users(id) on delete cascade;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='lab_techs' and constraint_name='lab_techs_hospital_id_fkey') then
    alter table lab_techs add constraint lab_techs_hospital_id_fkey foreign key (hospital_id) references hospitals(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='lab_techs' and constraint_name='lab_techs_doctor_id_fkey') then
    alter table lab_techs add constraint lab_techs_doctor_id_fkey foreign key (doctor_id) references doctors(id) on delete set null;
  end if;
end $$;

-- STEP 4 — Confirm all 3 are now present.
select
  kcu.column_name,
  tc.constraint_name
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name
where tc.table_name = 'lab_techs' and tc.constraint_type = 'FOREIGN KEY'
order by kcu.column_name;

-- STEP 5 — Reload PostgREST's schema cache.
notify pgrst, 'reload schema';

-- ============================================================
-- After this, lab_techs and lab_tests (fixed previously) both have
-- every FK from lab_tests_feature.sql in place. If a "could not find a
-- relationship" error shows up on a DIFFERENT table next (e.g.
-- pharmacy_orders, payments, doctor_reviews), it's the same root cause:
-- that table was also declared with `create table if not exists` on
-- top of a pre-existing table. Run the same 5-step pattern against
-- that table's own creation script.
-- ============================================================
