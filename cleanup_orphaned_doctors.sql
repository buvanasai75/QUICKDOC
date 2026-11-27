-- ============================================================
-- CLEANUP: 2,081 doctors with hospital_id = NULL
--
-- Root cause: doctors_hospital_id_fkey uses ON DELETE SET NULL. At some
-- point, duplicate/stale hospital rows were deleted directly without
-- re-pointing their doctors first (unlike dedup_hospitals.sql, which
-- re-points before deleting). Postgres didn't error — it just nulled
-- out hospital_id on every doctor that pointed at the deleted hospital.
-- The original hospital_id is gone; there's no way to recover which
-- hospital these belonged to.
--
-- Run block 1 first and read it before running block 2 (block 2 deletes).
--
-- IMPORTANT — fixed 2026: block 1 originally checked ONLY appointments
-- before deleting. That let doctors with existing lab_tests/prescriptions
-- get deleted anyway, leaving orphaned doctor_id values behind (this is
-- exactly what broke the lab_tests_doctor_id_fkey constraint later — see
-- repair_orphaned_lab_tests_doctor_id.sql). Block 1 now also checks
-- lab_tests and prescriptions, and block 2 excludes anyone referenced by
-- any of the three.
-- ============================================================

-- 1) Last check before deleting: make sure none of these have real
--    appointments, lab tests, or prescriptions tied to them (if they do,
--    you may want to keep the doctor row and just leave hospital_id null
--    rather than delete it, so that history doesn't break).
select 'appointment' as ref_type, a.id as ref_id, a.doctor_id, a.patient_id, a.created_at
from appointments a
join doctors d on d.id = a.doctor_id
where d.hospital_id is null
union all
select 'lab_test', lt.id, lt.doctor_id, lt.patient_id, lt.created_at
from lab_tests lt
join doctors d on d.id = lt.doctor_id
where d.hospital_id is null
union all
select 'prescription', p.id, p.doctor_id, p.patient_id, p.created_at
from prescriptions p
join doctors d on d.id = p.doctor_id
where d.hospital_id is null
limit 50;

-- 2) If block 1 came back empty (nothing references these doctors), it's
--    safe to delete them along with their login accounts. Deleting the
--    user cascades to the doctor row automatically (doctors_user_id_fkey
--    is ON DELETE CASCADE), so you only need to delete from users. This
--    now excludes any doctor referenced by an appointment, lab test, OR
--    prescription — not just appointments.
delete from users
where id in (
  select d.user_id
  from doctors d
  where d.hospital_id is null
    and not exists (select 1 from appointments a where a.doctor_id = d.id)
    and not exists (select 1 from lab_tests lt where lt.doctor_id = d.id)
    and not exists (select 1 from prescriptions p where p.doctor_id = d.id)
);

-- 3) Backfill: re-run this to give every hospital that's now missing a
--    doctor (including the ones that just lost theirs) a fresh one.
--    (This is the same script as 4_classify_and_seed_doctors.sql —
--    just re-run that file directly instead of duplicating it here.)

