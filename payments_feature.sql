-- Unified payments table covering appointment consultation fees, lab test
-- fees, and pharmacy order totals — one Razorpay integration point instead
-- of three separate ones.

create table if not exists payments (
  id                  uuid primary key default gen_random_uuid(),
  purpose             text not null,        -- 'appointment' | 'lab_test' | 'pharmacy_order'
  reference_id        uuid not null,        -- the row id in appointments / lab_tests / pharmacy_orders
  patient_id          uuid references patients(id) on delete set null,
  amount              numeric not null,     -- in INR (rupees, not paise)
  currency            text not null default 'INR',
  status              text not null default 'created', -- created | paid | failed | refunded
  razorpay_order_id   text,
  razorpay_payment_id text,
  razorpay_signature  text,
  created_at          timestamptz default now(),
  updated_at          timestamptz default now()
);

create index if not exists idx_payments_reference on payments (purpose, reference_id);
create index if not exists idx_payments_patient on payments (patient_id);
create index if not exists idx_payments_status on payments (status);

-- New fee-related columns needed on the 3 tables:
alter table lab_tests add column if not exists fee numeric;
alter table pharmacy_orders add column if not exists total_amount numeric;
-- appointments already has doctors.consultation_fee to use as the amount —
-- no new column needed there, we just snapshot it into payments.amount.

-- RLS: matches the permanent-policy approach used elsewhere in this project.
alter table payments enable row level security;
drop policy if exists allow_anon_full_access on payments;
create policy allow_anon_full_access on payments for all to anon using (true) with check (true);
drop policy if exists allow_authenticated_full_access on payments;
create policy allow_authenticated_full_access on payments for all to authenticated using (true) with check (true);
