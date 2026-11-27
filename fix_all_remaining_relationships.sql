-- ============================================================
-- COMPREHENSIVE FIX — the SAME root cause as the lab_tests and
-- lab_techs fixes, now hitting prescriptions.
--
-- Immediate error being fixed:
--   "Could not find a relationship between 'prescriptions' and
--    'doctors' in the schema cache"  (Medical Records page)
--
-- Root cause (identical to before): these tables were declared with
-- `create table if not exists (...)`. Wherever the table already
-- existed, Postgres skipped the ENTIRE create statement — including
-- every foreign key inside it. The columns exist and hold correct
-- uuids, but with no FK constraint, so PostgREST doesn't know the
-- relationship exists and every embedded select through it fails.
--
-- Rather than fix prescriptions alone and hit the next one next week,
-- this covers all four remaining tables flagged by
-- audit_missing_foreign_keys.sql: prescriptions, pharmacy_orders,
-- pharmacies, payments.
--
-- Safe to run whole, and safe to re-run: every constraint is added
-- only if missing, and orphan cleanup is a no-op when there are none.
-- ============================================================

-- STEP 1 — What exists right now across all four tables.
select tc.table_name, kcu.column_name, tc.constraint_name
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name
where tc.constraint_type = 'FOREIGN KEY'
  and tc.table_name in ('prescriptions','pharmacy_orders','pharmacies','payments')
order by tc.table_name, kcu.column_name;
-- Expected once this script finishes:
--   pharmacies       : doctor_id, user_id
--   pharmacy_orders  : patient_id, pharmacy_id, prescription_id
--   payments         : patient_id
--   prescriptions    : appointment_id, doctor_id, patient_id

-- STEP 2 — Null out orphaned references first. Adding a FK while
-- orphaned rows exist fails outright (exactly as it did for
-- lab_tests.doctor_id). No-op where the referenced rows are intact.
update prescriptions set doctor_id = null
  where doctor_id is not null and not exists (select 1 from doctors r where r.id = prescriptions.doctor_id);
update prescriptions set appointment_id = null
  where appointment_id is not null and not exists (select 1 from appointments r where r.id = prescriptions.appointment_id);
update prescriptions set patient_id = null
  where patient_id is not null and not exists (select 1 from patients r where r.id = prescriptions.patient_id);

update pharmacy_orders set prescription_id = null
  where prescription_id is not null and not exists (select 1 from prescriptions r where r.id = pharmacy_orders.prescription_id);
update pharmacy_orders set pharmacy_id = null
  where pharmacy_id is not null and not exists (select 1 from pharmacies r where r.id = pharmacy_orders.pharmacy_id);
update pharmacy_orders set patient_id = null
  where patient_id is not null and not exists (select 1 from patients r where r.id = pharmacy_orders.patient_id);

update pharmacies set user_id = null
  where user_id is not null and not exists (select 1 from users r where r.id = pharmacies.user_id);
update pharmacies set doctor_id = null
  where doctor_id is not null and not exists (select 1 from doctors r where r.id = pharmacies.doctor_id);

update payments set patient_id = null
  where patient_id is not null and not exists (select 1 from patients r where r.id = payments.patient_id);

-- STEP 3 — Add whichever constraints are missing.
--
-- NOTE on delete rules: prescriptions.patient_id and
-- pharmacy_orders.prescription_id / patient_id use `on delete cascade`
-- (a deleted patient takes their records with them), matching the
-- original design in pharmacy_feature.sql. The rest use
-- `on delete set null` so losing a doctor or pharmacy never destroys a
-- patient's history.
do $$
begin
  -- prescriptions
  if not exists (select 1 from information_schema.table_constraints where table_name='prescriptions' and constraint_name='prescriptions_doctor_id_fkey') then
    alter table prescriptions add constraint prescriptions_doctor_id_fkey foreign key (doctor_id) references doctors(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='prescriptions' and constraint_name='prescriptions_appointment_id_fkey') then
    alter table prescriptions add constraint prescriptions_appointment_id_fkey foreign key (appointment_id) references appointments(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='prescriptions' and constraint_name='prescriptions_patient_id_fkey') then
    alter table prescriptions add constraint prescriptions_patient_id_fkey foreign key (patient_id) references patients(id) on delete cascade;
  end if;

  -- pharmacy_orders
  if not exists (select 1 from information_schema.table_constraints where table_name='pharmacy_orders' and constraint_name='pharmacy_orders_prescription_id_fkey') then
    alter table pharmacy_orders add constraint pharmacy_orders_prescription_id_fkey foreign key (prescription_id) references prescriptions(id) on delete cascade;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='pharmacy_orders' and constraint_name='pharmacy_orders_pharmacy_id_fkey') then
    alter table pharmacy_orders add constraint pharmacy_orders_pharmacy_id_fkey foreign key (pharmacy_id) references pharmacies(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='pharmacy_orders' and constraint_name='pharmacy_orders_patient_id_fkey') then
    alter table pharmacy_orders add constraint pharmacy_orders_patient_id_fkey foreign key (patient_id) references patients(id) on delete cascade;
  end if;

  -- pharmacies
  if not exists (select 1 from information_schema.table_constraints where table_name='pharmacies' and constraint_name='pharmacies_user_id_fkey') then
    alter table pharmacies add constraint pharmacies_user_id_fkey foreign key (user_id) references users(id) on delete set null;
  end if;
  if not exists (select 1 from information_schema.table_constraints where table_name='pharmacies' and constraint_name='pharmacies_doctor_id_fkey') then
    alter table pharmacies add constraint pharmacies_doctor_id_fkey foreign key (doctor_id) references doctors(id) on delete set null;
  end if;

  -- payments
  if not exists (select 1 from information_schema.table_constraints where table_name='payments' and constraint_name='payments_patient_id_fkey') then
    alter table payments add constraint payments_patient_id_fkey foreign key (patient_id) references patients(id) on delete set null;
  end if;
end $$;

-- STEP 4 — Confirm everything is now in place (re-run STEP 1).
select tc.table_name, kcu.column_name, tc.constraint_name
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name
where tc.constraint_type = 'FOREIGN KEY'
  and tc.table_name in ('prescriptions','pharmacy_orders','pharmacies','payments')
order by tc.table_name, kcu.column_name;

-- STEP 5 — Reload PostgREST's schema cache so the API picks up every
-- new relationship immediately. Without this the error can persist for
-- a few minutes even after the constraints are added.
notify pgrst, 'reload schema';
