-- Pharmacy feature: pharmacies (locations + login), and pharmacy_orders
-- (a prescription sent to a chosen pharmacy, pickup or delivery).
-- Mirrors the existing hospitals/lab_techs patterns in this schema.

-- ---------- pharmacies ----------
create table if not exists pharmacies (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid unique references users(id) on delete set null, -- login for this pharmacy's staff
  name                text not null,
  phone               text,
  address             text,
  city                text not null,
  state               text,
  pincode             text,
  latitude            numeric,
  longitude           numeric,
  delivery_available  boolean default false,
  opens_at            text,
  closes_at           text,
  is_verified         boolean default true,
  created_at          timestamptz default now()
);

create index if not exists idx_pharmacies_city on pharmacies (city);
create index if not exists idx_pharmacies_user_id on pharmacies (user_id);

-- ---------- pharmacy_orders ----------
-- One row per "patient sent this prescription to this pharmacy" action.
create table if not exists pharmacy_orders (
  id                uuid primary key default gen_random_uuid(),
  prescription_id   uuid references prescriptions(id) on delete cascade,
  pharmacy_id       uuid references pharmacies(id) on delete set null,
  patient_id        uuid references patients(id) on delete cascade,
  delivery_type     text not null default 'pickup',   -- 'pickup' | 'delivery'
  delivery_address  text,                              -- required only when delivery_type = 'delivery'
  status            text not null default 'pending',   -- pending -> accepted -> preparing -> ready_for_pickup / out_for_delivery -> completed (or cancelled)
  pharmacy_notes    text,                               -- e.g. "2 items out of stock, substituted with generic"
  created_at        timestamptz default now(),
  updated_at        timestamptz default now()
);

create index if not exists idx_pharmacy_orders_pharmacy_id on pharmacy_orders (pharmacy_id);
create index if not exists idx_pharmacy_orders_patient_id on pharmacy_orders (patient_id);
create index if not exists idx_pharmacy_orders_prescription_id on pharmacy_orders (prescription_id);
create index if not exists idx_pharmacy_orders_status on pharmacy_orders (status);

-- RLS: matches the permanent-policy approach used elsewhere in this
-- project (enable RLS + a permissive policy, rather than disabling RLS —
-- Supabase's Security Advisor tends to silently re-enable RLS on tables
-- where it's disabled, which caused a lot of grief earlier in this
-- project's setup).
alter table pharmacies enable row level security;
drop policy if exists allow_anon_full_access on pharmacies;
create policy allow_anon_full_access on pharmacies for all to anon using (true) with check (true);
drop policy if exists allow_authenticated_full_access on pharmacies;
create policy allow_authenticated_full_access on pharmacies for all to authenticated using (true) with check (true);

alter table pharmacy_orders enable row level security;
drop policy if exists allow_anon_full_access on pharmacy_orders;
create policy allow_anon_full_access on pharmacy_orders for all to anon using (true) with check (true);
drop policy if exists allow_authenticated_full_access on pharmacy_orders;
create policy allow_authenticated_full_access on pharmacy_orders for all to authenticated using (true) with check (true);