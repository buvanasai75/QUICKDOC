-- Features 2-4: Emergency/SOS contact, pharmacy order tracking, family profiles.
-- Run once in the Supabase SQL editor. Safe to re-run.

-- ---------- Emergency contact (SOS button) ----------
alter table patients
  add column if not exists emergency_contact_name  text,
  add column if not exists emergency_contact_phone text;

-- ---------- Pharmacy order tracking ----------
alter table pharmacy_orders
  add column if not exists delivery_person_name  text,
  add column if not exists delivery_person_phone text,
  add column if not exists estimated_delivery_at timestamptz,
  add column if not exists delivered_at          timestamptz;

create table if not exists pharmacy_order_events (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references pharmacy_orders(id) on delete cascade,
  status      text not null,
  note        text,
  created_at  timestamptz default now()
);
create index if not exists idx_pharmacy_order_events_order on pharmacy_order_events (order_id, created_at);

alter table pharmacy_order_events enable row level security;
drop policy if exists allow_anon_full_access on pharmacy_order_events;
create policy allow_anon_full_access on pharmacy_order_events for all to anon using (true) with check (true);
drop policy if exists allow_authenticated_full_access on pharmacy_order_events;
create policy allow_authenticated_full_access on pharmacy_order_events for all to authenticated using (true) with check (true);

-- ---------- Family members under one patient account ----------
create table if not exists family_members (
  id           uuid primary key default gen_random_uuid(),
  patient_id   uuid not null references patients(id) on delete cascade,
  name         text not null,
  relation     text not null,          -- Spouse, Son, Daughter, Father, Mother, Other...
  date_of_birth date,
  gender       text,
  blood_group  text,
  allergies    text,
  notes        text,
  created_at   timestamptz default now()
);
create index if not exists idx_family_members_patient on family_members (patient_id);

alter table family_members enable row level security;
drop policy if exists allow_anon_full_access on family_members;
create policy allow_anon_full_access on family_members for all to anon using (true) with check (true);
drop policy if exists allow_authenticated_full_access on family_members;
create policy allow_authenticated_full_access on family_members for all to authenticated using (true) with check (true);

-- Which family member an appointment is for (NULL = the account holder).
alter table appointments
  add column if not exists family_member_id uuid references family_members(id) on delete set null;
