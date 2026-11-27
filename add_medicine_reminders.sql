-- Feature: medicine reminders + refill alerts.
-- Run ONCE in the Supabase SQL editor (after add_family_sos_tracking.sql). Safe to re-run.

create table if not exists medicine_reminders (
  id                 uuid primary key default gen_random_uuid(),
  patient_id         uuid not null references patients(id) on delete cascade,
  family_member_id   uuid references family_members(id) on delete set null,   -- NULL = the account holder
  prescription_id    uuid references prescriptions(id) on delete set null,    -- NULL = added manually
  medicine_name      text not null,
  dosage             text,
  instructions       text,
  times              text[] not null default '{"08:00"}',   -- 'HH:MM' (India time); empty = as-needed
  start_date         date not null default current_date,
  end_date           date,                                   -- NULL = ongoing
  stock_left         int,                                    -- doses/tablets in hand; NULL = not tracked
  stock_alert_days   int not null default 3,                 -- warn when this many days of stock remain
  email_enabled      boolean not null default true,
  active             boolean not null default true,
  refill_notified_at timestamptz,                            -- in-app alert sent for the current low-stock spell
  refill_emailed_at  timestamptz,                            -- email alert sent for the current low-stock spell
  created_at         timestamptz default now()
);
create index if not exists idx_med_rem_patient on medicine_reminders (patient_id, active);

create table if not exists medicine_dose_logs (
  id          uuid primary key default gen_random_uuid(),
  reminder_id uuid not null references medicine_reminders(id) on delete cascade,
  dose_date   date not null,
  dose_time   text not null,
  status      text not null default 'reminded',   -- reminded (emailed) | taken | skipped
  emailed_at  timestamptz,
  acted_at    timestamptz,
  unique (reminder_id, dose_date, dose_time)        -- also stops duplicate emails
);
create index if not exists idx_dose_logs_date on medicine_dose_logs (reminder_id, dose_date);

-- RLS: same open pattern as the rest of this project (tighten with the security fixes).
alter table medicine_reminders enable row level security;
drop policy if exists allow_anon_full_access on medicine_reminders;
create policy allow_anon_full_access on medicine_reminders for all to anon using (true) with check (true);
drop policy if exists allow_authenticated_full_access on medicine_reminders;
create policy allow_authenticated_full_access on medicine_reminders for all to authenticated using (true) with check (true);

alter table medicine_dose_logs enable row level security;
drop policy if exists allow_anon_full_access on medicine_dose_logs;
create policy allow_anon_full_access on medicine_dose_logs for all to anon using (true) with check (true);
drop policy if exists allow_authenticated_full_access on medicine_dose_logs;
create policy allow_authenticated_full_access on medicine_dose_logs for all to authenticated using (true) with check (true);
