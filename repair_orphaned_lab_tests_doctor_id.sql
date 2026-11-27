-- ============================================================
-- REPAIR: cleanup_orphaned_doctors.sql deleted doctor accounts after
-- checking only the `appointments` table for references. It never
-- checked `lab_tests` (or `prescriptions`), so at least one doctor got
-- deleted while still having a lab_tests row pointing at them. That
-- left lab_tests.doctor_id containing a value that no longer exists in
-- doctors — which is exactly why the FK you tried to add just failed.
--
-- Run each step below, in order, in the Supabase SQL editor.
-- ============================================================

-- STEP 1 — See exactly which lab_tests rows are orphaned (doctor_id
-- points at a doctor that no longer exists). Read this before step 2 —
-- it's the data you're about to lose the doctor-attribution on.
select lt.id, lt.test_name, lt.patient_id, lt.doctor_id, lt.hospital_id, lt.status, lt.created_at
from lab_tests lt
where lt.doctor_id is not null
  and not exists (select 1 from doctors d where d.id = lt.doctor_id);

-- STEP 2 — Same check on prescriptions, since it's exposed to the exact
-- same risk (also never checked by cleanup_orphaned_doctors.sql) even
-- though it didn't come up as an error yet.
select p.id, p.diagnosis, p.patient_id, p.doctor_id, p.created_at
from prescriptions p
where p.doctor_id is not null
  and not exists (select 1 from doctors d where d.id = p.doctor_id);

-- STEP 3 — Null out the orphaned references. The original doctor
-- accounts are gone for good (their login/name can't be recovered), so
-- this just does what the ON DELETE SET NULL on the FK should have done
-- automatically if the constraint had existed at the time. The test/
-- prescription itself, and its patient/hospital/result data, is kept.
update lab_tests
set doctor_id = null
where doctor_id is not null
  and not exists (select 1 from doctors d where d.id = lab_tests.doctor_id);

update prescriptions
set doctor_id = null
where doctor_id is not null
  and not exists (select 1 from doctors d where d.id = prescriptions.doctor_id);

-- STEP 4 — Now that the data is clean, add the constraint (this is the
-- same statement from fix_lab_tests_doctors_relationship.sql — safe to
-- run again here, or skip if you already ran it).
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

-- STEP 5 — Reload PostgREST's schema cache so the API picks up the
-- (now successfully added) relationship immediately.
notify pgrst, 'reload schema';
