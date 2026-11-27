-- ============================================================
-- FULL RESET — drops and recreates every table in the QuickDoc
-- schema, matching exactly what was confirmed live in your database.
-- Run this as ONE script in the Supabase SQL Editor.
-- Everything currently in these tables will be permanently deleted.
-- ============================================================

-- Drop in dependency order (children before parents)
drop table if exists appointments cascade;
drop table if exists patients cascade;
drop table if exists doctors cascade;
drop table if exists messages cascade;
drop table if exists hospitals cascade;
drop table if exists specialities cascade;
drop table if exists places cascade;
drop table if exists users cascade;

-- ---------- users ----------
create table users (
  id          uuid primary key default gen_random_uuid(),
  login_id    text not null unique,
  password    text,
  role        text not null,
  name        text not null,
  email       text not null,
  phone       text,
  reset_token text,
  reset_token_expires timestamptz,
  created_at  timestamptz default now()
);

-- ---------- hospitals ----------
create table hospitals (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  phone        text,
  address      text,
  city         text not null,
  pincode      text,
  state        text,
  latitude     numeric,
  longitude    numeric,
  beds         integer default 0,
  rating       numeric,
  specialties  text[] default '{}',
  emergency    boolean default false,
  created_at   timestamptz default now()
);

create index idx_hospitals_city on hospitals (city);

-- ---------- doctors ----------
create table doctors (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid references users(id) on delete cascade,
  hospital_id        uuid references hospitals(id) on delete set null,
  specialization     text,
  qualification      text,
  experience_years   integer default 0,
  consultation_fee   integer default 0,
  bio                text,
  available_days     text[] default '{}',
  available_from     text,
  available_to       text,
  created_at         timestamptz default now()
);

create unique index idx_doctors_user_id on doctors (user_id);
create index idx_doctors_hospital_id on doctors (hospital_id);

-- ---------- patients ----------
create table patients (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid references users(id) on delete cascade,
  assigned_doctor_id  uuid references doctors(id) on delete set null,
  blood_group         text,
  gender              text,
  city                text,
  created_at          timestamptz default now()
);

create unique index idx_patients_user_id on patients (user_id);

-- ---------- appointments ----------
create table appointments (
  id                uuid primary key default gen_random_uuid(),
  patient_id        uuid references patients(id) on delete cascade,
  doctor_id         uuid references doctors(id) on delete set null,
  hospital_id       uuid references hospitals(id) on delete set null,
  appointment_date  date not null,
  appointment_time  time not null,
  notes             text,
  status            text default 'pending',
  consult_type      text default 'in-person',
  created_at        timestamptz default now()
);

create index idx_appointments_patient on appointments (patient_id);
create index idx_appointments_doctor on appointments (doctor_id);

-- ---------- messages ----------
create table messages (
  id                 uuid primary key default gen_random_uuid(),
  sender_login_id    text not null,
  receiver_login_id  text not null,
  content            text not null,
  created_at         timestamptz default now()
);

create index idx_messages_sender on messages (sender_login_id);
create index idx_messages_receiver on messages (receiver_login_id);

-- ---------- specialities ----------
create table specialities (
  id     serial primary key,
  title  text not null unique
);

-- ---------- places ----------
create table places (
  id        serial primary key,
  title     text not null,
  sub_title text
);
