-- Features 2-4: family profiles, emergency contact (SOS), pharmacy order tracking.
-- Run ONCE in the Supabase SQL editor, BEFORE deploying the new index.html.

-- ---------- Family members (one account, many people) ----------
create table if not exists family_members (
  id               uuid primary key default gen_random_uuid(),
  owner_patient_id uuid not null references patients(id) on delete cascade,
  name             text not null,
  relation         text not null default 'other',  -- spouse | child | parent | sibling | other
  gender           text,
  date_of_birth    date,
  blood_group      text,
  phone            text,
  allergies        text,
  created_at       timestamptz default now()
);
create index if not exists idx_family_members_owner on family_members (owner_patient_id);

-- Which family member an appointment is for (NULL = the account holder).
alter table appointments
  add column if not exists family_member_id uuid references family_members(id) on delete set null;

-- ---------- Emergency contact for the SOS button ----------
alter table patients
  add column if not exists emergency_contact_name  text,
  add column if not exists emergency_contact_phone text;

-- ---------- Pharmacy order status history (powers the tracking timeline) ----------
create table if not exists pharmacy_order_events (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references pharmacy_orders(id) on delete cascade,
  status     text not null,
  created_at timestamptz default now()
);
create index if not exists idx_po_events_order on pharmacy_order_events (order_id, created_at);

-- Backfill one event per existing order so old orders show a timeline too.
insert into pharmacy_order_events (order_id, status, created_at)
select o.id, o.status, coalesce(o.updated_at, o.created_at)
from pharmacy_orders o
where not exists (select 1 from pharmacy_order_events e where e.order_id = o.id);

-- ---------- RLS: same permissive pattern as the rest of this project ----------
-- NOTE: these policies let anyone with the public key read/write. That matches
-- the current app, but is the #1 item to tighten (see the security review).
alter table family_members enable row level security;
drop policy if exists allow_anon_full_access on family_members;
create policy allow_anon_full_access on family_members for all to anon using (true) with check (true);
drop policy if exists allow_authenticated_full_access on family_members;
create policy allow_authenticated_full_access on family_members for all to authenticated using (true) with check (true);

alter table pharmacy_order_events enable row level security;
drop policy if exists allow_anon_full_access on pharmacy_order_events;
create policy allow_anon_full_access on pharmacy_order_events for all to anon using (true) with check (true);
drop policy if exists allow_authenticated_full_access on pharmacy_order_events;
create policy allow_authenticated_full_access on pharmacy_order_events for all to authenticated using (true) with check (true);

-- ---------- Realtime (live status updates on the tracking page) ----------
do $$ begin
  begin alter publication supabase_realtime add table pharmacy_orders;       exception when others then null; end;
  begin alter publication supabase_realtime add table pharmacy_order_events; exception when others then null; end;
end $$;
