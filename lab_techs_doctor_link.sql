-- ============================================================
-- Links each lab technician to one primary doctor (their
-- "dedicated" doctor), in addition to their hospital.
--
-- Run this AFTER lab_tests_feature.sql and
-- lab_techs_profile_fields.sql. Safe to re-run.
-- ============================================================

alter table lab_techs add column if not exists doctor_id uuid references doctors(id) on delete set null;
create index if not exists idx_lab_techs_doctor_id on lab_techs (doctor_id);
