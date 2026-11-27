-- ============================================================
-- Adds doctor-style profile fields to lab_techs, so lab
-- technicians have the same kind of profile as doctors:
-- specialization, qualification, experience, bio, availability,
-- and an admin verification flag.
--
-- Run this AFTER lab_tests_feature.sql. Safe to run once or
-- re-run — every column uses "if not exists".
-- ============================================================

alter table lab_techs add column if not exists specialization   text;   -- e.g. "Pathology", "Radiology", "Phlebotomy"
alter table lab_techs add column if not exists qualification    text;   -- e.g. "DMLT, BSc MLT"
alter table lab_techs add column if not exists experience_years integer default 0;
alter table lab_techs add column if not exists bio               text;
alter table lab_techs add column if not exists available_days    text[] default '{}';
alter table lab_techs add column if not exists available_from    text;
alter table lab_techs add column if not exists available_to      text;
alter table lab_techs add column if not exists is_verified       boolean default false;
