-- Features 5-7: appointment cancel/reschedule + slot protection, payment receipts, health tracker.
-- Run ONCE in the Supabase SQL editor, BEFORE deploying the new index.html. Safe to re-run.

-- ---------- Cancel / reschedule ----------
alter table appointments
  add column if not exists reschedule_count     int default 0,
  add column if not exists refund_requested_at  timestamptz,
  -- also used by the reminder job (feature 1); harmless if already present
  add column if not exists reminder_24h_sent_at timestamptz,
  add column if not exists reminder_1h_sent_at  timestamptz;

-- ---------- Double-booking backstop ----------
-- The app checks for a nearby slot first; this index guarantees that two active
-- appointments can never share the exact same doctor + date + time, even if two
-- patients click at the same moment. Skipped (with a notice) if old data already
-- contains duplicates - clean those up, then re-run.
do $$ begin
  create unique index if not exists uniq_doctor_slot
    on appointments (doctor_id, appointment_date, appointment_time)
    where appointment_time is not null and status not in ('cancelled','declined','rejected');
exception when others then
  raise notice 'Skipped uniq_doctor_slot: %', sqlerrm;
end $$;

-- ---------- Health tracker ----------
create table if not exists health_vitals (
  id               uuid primary key default gen_random_uuid(),
  patient_id       uuid not null references patients(id) on delete cascade,
  family_member_id uuid references family_members(id) on delete cascade,  -- NULL = the account holder
  type             text not null,        -- bp | sugar | weight | heart_rate | temperature | spo2
  value1           numeric not null,     -- systolic for bp, otherwise the reading
  value2           numeric,              -- diastolic for bp
  context          text,                 -- sugar: fasting | after_meal | random
  notes            text,
  measured_at      timestamptz not null default now(),
  created_at       timestamptz default now()
);
create index if not exists idx_vitals_patient_type on health_vitals (patient_id, type, measured_at desc);

alter table health_vitals enable row level security;
drop policy if exists allow_anon_full_access on health_vitals;
create policy allow_anon_full_access on health_vitals for all to anon using (true) with check (true);
drop policy if exists allow_authenticated_full_access on health_vitals;
create policy allow_authenticated_full_access on health_vitals for all to authenticated using (true) with check (true);
