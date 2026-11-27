-- ============================================================
-- COMPREHENSIVE FIX: lab_tests is missing multiple foreign keys, not
-- just doctor_id -> doctors.
--
-- Root cause: lab_tests_feature.sql defines the table with
-- `create table if not exists lab_tests (...)`. If a `lab_tests` table
-- already existed at the time (e.g. created earlier without these
-- constraints), that statement is a no-op — Postgres sees the table
-- already exists and skips the whole CREATE TABLE, including every
-- constraint defined inside it. That's why doctor_id -> doctors was
-- missing, and now hospital_id -> hospitals is too. The same is likely
-- true for prescription_id, appointment_id, patient_id, and
-- assigned_lab_tech_id — this script checks and fixes all of them in
-- one pass so they don't surface as separate errors one at a time.
--
-- Run each step below, in order, in the Supabase SQL editor.
-- ============================================================

-- STEP 1 — See which of the 6 expected foreign keys currently exist.
select
  kcu.column_name,
  tc.constraint_name
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name
where tc.table_name = 'lab_tests' and tc.constraint_type = 'FOREIGN KEY'
order by kcu.column_name;
-- Compare the column_name values returned against this expected list:
--   appointment_id, assigned_lab_tech_id, doctor_id, hospital_id,
--   patient_id, prescription_id
-- Any missing from the result is silently unenforced right now.

-- STEP 2 — Clean up orphaned references on every FK column before
-- adding constraints (adding a FK with orphaned data present fails,
-- exactly like it did for doctor_id). Harmless / a no-op wherever the
-- referenced rows already exist.
update lab_tests set prescription_id = null
  where prescription_id is not null and not exists (select 1 from prescriptions r where r.id = lab_tests.prescription_id);
update lab_tests set appointment_id = null
  where appointment_id is not null and not exists (select 1 from appointments r where r.id = lab_tests.appointment_id);
update lab_tests set patient_id = null
  where patient_id is not null and not exists (select 1 from patients r where r.id = lab_tests.patient_id);
update lab_tests set doctor_id = null
  where doctor_id is not null and not exists (select 1 from doctors r where r.id = lab_tests.doctor_id);
update lab_tests set hospital_id = null
  where hospital_id is not null and not exists (select 1 from hospitals r where r.id = lab_tests.hospital_id);
update lab_tests set assigned_lab_tech_id = null
  where assigned_lab_tech_id is not null and not exists (select 1 from lab_techs r where r.id = lab_tests.assigned_lab_tech_id);

-- STEP 2b — IMPORTANT: patient_id has "on delete cascade" in the
-- original design (a deleted patient should take their lab_tests with
-- them), not "on delete set null" like the others. Nulling it above was
-- only to unblock adding the constraint below on any pre-existing
-- orphaned rows; if STEP 1 shows patient_id already has its FK, skip
-- this concern entirely — nothing above touches it unless it was
-- already broken.

-- STEP 3 — Add whichever of the 6 constraints are missing. Each is
-- wrapped so it only runs if that specific constraint doesn't already
-- exist (safe to run the whole block regardless of what STEP 1 showed).
do $$
begin
  if not exists (select 1 from information_schema.table_constraints where table_name='lab_tests' and constraint_name='lab_tests_prescription_id_fkey') then
    alter table lab_tests add constraint lab_tests_prescription_id_fkey foreign key (prescription_id) references prescriptions(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='lab_tests' and constraint_name='lab_tests_appointment_id_fkey') then
    alter table lab_tests add constraint lab_tests_appointment_id_fkey foreign key (appointment_id) references appointments(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='lab_tests' and constraint_name='lab_tests_patient_id_fkey') then
    alter table lab_tests add constraint lab_tests_patient_id_fkey foreign key (patient_id) references patients(id) on delete cascade;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='lab_tests' and constraint_name='lab_tests_doctor_id_fkey') then
    alter table lab_tests add constraint lab_tests_doctor_id_fkey foreign key (doctor_id) references doctors(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='lab_tests' and constraint_name='lab_tests_hospital_id_fkey') then
    alter table lab_tests add constraint lab_tests_hospital_id_fkey foreign key (hospital_id) references hospitals(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='lab_tests' and constraint_name='lab_tests_assigned_lab_tech_id_fkey') then
    alter table lab_tests add constraint lab_tests_assigned_lab_tech_id_fkey foreign key (assigned_lab_tech_id) references lab_techs(id) on delete set null;
  end if;
end $$;

-- STEP 4 — Confirm all 6 are now present (re-run the STEP 1 query).
select
  kcu.column_name,
  tc.constraint_name
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name
where tc.table_name = 'lab_tests' and tc.constraint_type = 'FOREIGN KEY'
order by kcu.column_name;

-- STEP 5 — Reload PostgREST's schema cache so the API picks up every
-- newly-added relationship immediately.
notify pgrst, 'reload schema';
