-- ============================================================
-- LAB TESTS FEATURE
-- Adds the tables needed for: doctor orders a test on a
-- prescription -> hospital lab is notified -> a lab technician
-- accepts it, visits the patient, records the result -> patient
-- and doctor are notified of the result.
--
-- Safe to run once in the Supabase SQL editor. Uses "if not exists"
-- everywhere so it's also safe to re-run.
-- ============================================================

-- ---------- lab_techs ----------
-- One row per lab-technician login, same shape as "doctors".
create table if not exists lab_techs (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid references users(id) on delete cascade,
  hospital_id        uuid references hospitals(id) on delete set null,
  doctor_id          uuid references doctors(id) on delete set null,   -- the doctor this tech is dedicated to
  specialization     text,                          -- e.g. "Pathology", "Radiology", "Phlebotomy"
  qualification      text,                          -- e.g. "DMLT, BSc MLT"
  experience_years   integer default 0,
  bio                text,
  available_days     text[] default '{}',
  available_from     text,
  available_to       text,
  is_verified        boolean default false,
  created_at         timestamptz default now()
);

create unique index if not exists idx_lab_techs_user_id on lab_techs (user_id);
create index if not exists idx_lab_techs_hospital_id on lab_techs (hospital_id);
create index if not exists idx_lab_techs_doctor_id on lab_techs (doctor_id);

-- ---------- lab_tests ----------
-- One row per individual test a doctor orders on a prescription.
create table if not exists lab_tests (
  id                    uuid primary key default gen_random_uuid(),
  prescription_id       uuid references prescriptions(id) on delete set null,
  appointment_id        uuid references appointments(id) on delete set null,
  patient_id            uuid references patients(id) on delete cascade,
  doctor_id             uuid references doctors(id) on delete set null,
  hospital_id           uuid references hospitals(id) on delete set null,
  test_name             text not null,
  instructions          text,                          -- doctor's notes to the lab (e.g. "fasting sample")
  status                text default 'ordered',         -- ordered | assigned | sample_collected | completed | cancelled
  assigned_lab_tech_id  uuid references lab_techs(id) on delete set null,
  visit_address         text,                            -- where the lab tech should go (patient can set/edit this)
  result_summary        text,                            -- short result e.g. "Hemoglobin: 13.2 g/dL - Normal"
  result_notes          text,                            -- longer notes from the lab
  completed_at          timestamptz,
  created_at            timestamptz default now(),
  updated_at            timestamptz default now()
);

create index if not exists idx_lab_tests_patient on lab_tests (patient_id);
create index if not exists idx_lab_tests_doctor on lab_tests (doctor_id);
create index if not exists idx_lab_tests_hospital on lab_tests (hospital_id);
create index if not exists idx_lab_tests_status on lab_tests (status);
create index if not exists idx_lab_tests_assigned on lab_tests (assigned_lab_tech_id);
create index if not exists idx_lab_tests_appointment on lab_tests (appointment_id);

-- This app uses its own custom login (users table + Express sessions),
-- not Supabase Auth, so RLS is disabled to match every other table.
alter table lab_techs disable row level security;
alter table lab_tests disable row level security;
