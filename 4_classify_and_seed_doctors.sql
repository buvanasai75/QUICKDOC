-- Step 4: creates ONE doctor per hospital, classified the same way as
-- hospital-specialty-map.js (used by the Node seed scripts earlier) — a
-- surgical hospital gets a General Surgeon/Orthopedic, a homeopathy
-- hospital gets a Homoeopath, never mismatched. Pure SQL, no Node needed.
--
-- Uses pgcrypto for bcrypt-compatible password hashing (your Node app's
-- bcryptjs can verify these hashes fine — same algorithm, $2a$ format).
--
-- RESUMABLE: login IDs are stable per hospital (based on hospital id order),
-- and the final WHERE clause skips any hospital that already has a
-- DOC + 6-digit doctor — safe to re-run if it times out partway.

create extension if not exists pgcrypto;

-- ---------- lookup table: raw specialty/discipline strings from the CSV -> our taxonomy ----------
create table if not exists hospital_specialty_import_map (
  raw_key text primary key,
  mapped_specialty text not null
);
insert into hospital_specialty_import_map (raw_key, mapped_specialty) values
  ('dental','Dentist'), ('dentistry','Dentist'),
  ('gynaecology','Gynecologist/Obstetrician'), ('gynecology','Gynecologist/Obstetrician'), ('obstetrics','Gynecologist/Obstetrician'),
  ('ophthalmology','Ophthalmologist'), ('eye','Ophthalmologist'),
  ('ent','Ear-Nose'), ('otorhinolaryngology','Ear-Nose'),
  ('cardiology','Cardiologist'),
  ('oncology','Oncologist'),
  ('orthopaedics','Orthopedic'), ('orthopedics','Orthopedic'),
  ('dermatology','Dermatologist'),
  ('paediatrics','Pediatrician'), ('pediatrics','Pediatrician'),
  ('general medicine','General Physician'), ('medicine','General Physician'),
  ('general surgery','General Surgeon'), ('surgery','General Surgeon'),
  ('homoeopathy','Homoeopath'), ('homeopathy','Homoeopath'),
  ('ayurveda','Ayurveda')
on conflict (raw_key) do nothing;

-- ---------- classifier function (mirrors hospital-specialty-map.js) ----------
create or replace function classify_hospital(p_name text, p_specialties text[])
returns text[] language plpgsql as $$
declare
  mapped text[];
  n text := lower(coalesce(p_name, ''));
begin
  -- 1. real specialty/discipline data from the hospital row, if present
  select array_agg(distinct m.mapped_specialty)
  into mapped
  from unnest(coalesce(p_specialties, '{}')) as s(raw)
  join hospital_specialty_import_map m on lower(trim(s.raw)) = m.raw_key;

  if mapped is not null and array_length(mapped, 1) > 0 then
    return mapped;
  end if;

  -- 2. name-based rules, most specific first
  if n ~ 'homoeo|homeo' then return array['Homoeopath']; end if;
  if n ~ 'ayurved' then return array['Ayurveda']; end if;
  if n ~ 'dental|dentist' then return array['Dentist']; end if;
  if n ~ 'ophthal|\meye\M' then return array['Ophthalmologist']; end if;
  if n ~ '\ment\M|ear.?nose' then return array['Ear-Nose']; end if;
  if n ~ 'cardiac|cardio' then return array['Cardiologist']; end if;
  if n ~ 'cancer|oncol' then return array['Oncologist']; end if;
  if n ~ 'ortho' then return array['Orthopedic']; end if;
  if n ~ 'skin|derma' then return array['Dermatologist']; end if;
  if n ~ 'maternity|women|gynec' then return array['Gynecologist/Obstetrician']; end if;
  if n ~ 'child|pediatr' then return array['Pediatrician']; end if;
  if n ~ 'surgical|surgery|trauma' then return array['General Surgeon', 'Orthopedic']; end if;

  -- 3. general pool fallback — never Homoeopath/Ayurveda here
  return array['General Physician','Dentist','Gynecologist/Obstetrician','Dermatologist','Ear-Nose','Orthopedic','General Surgeon'];
end;
$$;

-- ---------- seed one doctor per hospital ----------
-- BATCHED to avoid the SQL Editor's timeout: processes 500 hospitals per
-- run (smaller batch than the 3000 used for straight inserts elsewhere,
-- because crypt(...,gen_salt('bf',10)) is deliberately slow bcrypt
-- hashing, computed once per new doctor account — that's what was
-- actually timing out, not the row count itself). Just click "Run"
-- repeatedly until it reports 0 rows inserted.
with numbered_all as (
  select id as hospital_id, name, city, specialties,
         row_number() over (order by id) as rn
  from hospitals
),
todo as (
  select na.* from numbered_all na
  where not exists (
    select 1 from doctors d
    join users u on u.id = d.user_id
    where d.hospital_id = na.hospital_id
      and u.login_id = 'DOC' || lpad(na.rn::text, 6, '0')
  )
  order by na.rn
  limit 500
),
classified as (
  select t.*, c.allowed
  from todo t
  cross join lateral (select classify_hospital(t.name, t.specialties) as allowed) c
),
picked as (
  select hospital_id, name, city, rn,
         allowed[1 + floor(random() * array_length(allowed, 1))::int] as speciality
  from classified
),
new_users as (
  insert into users (login_id, password, role, name, email)
  select
    'DOC' || lpad(p.rn::text, 6, '0'),
    crypt('doctor123', gen_salt('bf', 10)),
    'doctor',
    'Dr. ' || (array['Aditi','Rohan','Priya','Karan','Neha','Arjun','Sneha','Vikram','Pooja','Amit','Divya','Rahul'])[1 + floor(random()*12)::int]
        || ' ' || (array['Sharma','Verma','Iyer','Nair','Reddy','Gupta','Mehta','Joshi','Rao','Kapoor','Bose','Naidu'])[1 + floor(random()*12)::int],
    'doctor.' || p.rn::text || '@example.com'
  from picked p
  on conflict (login_id) do nothing
  returning id, login_id
)
insert into doctors (user_id, hospital_id, specialization, qualification, experience_years, consultation_fee, bio, available_days, available_from, available_to)
select
  nu.id,
  p.hospital_id,
  p.speciality,
  case p.speciality
    when 'Dentist' then 'BDS, MDS'
    when 'Gynecologist/Obstetrician' then 'MBBS, MD (Obstetrics & Gynaecology)'
    when 'General Physician' then 'MBBS, MD (General Medicine)'
    when 'Dermatologist' then 'MBBS, MD (Dermatology)'
    when 'Ear-Nose' then 'MBBS, MS (ENT)'
    when 'Homoeopath' then 'BHMS'
    when 'Ayurveda' then 'BAMS'
    when 'Ophthalmologist' then 'MBBS, MS (Ophthalmology)'
    when 'Orthopedic' then 'MBBS, MS (Orthopedics)'
    when 'Cardiologist' then 'MBBS, MD, DM (Cardiology)'
    when 'Oncologist' then 'MBBS, MD, DM (Oncology)'
    when 'General Surgeon' then 'MBBS, MS (General Surgery)'
    when 'Pediatrician' then 'MBBS, MD (Pediatrics)'
  end,
  2 + floor(random() * 29)::int,
  (array[200,300,400,500,600,800,1000])[1 + floor(random()*7)::int],
  'Practicing ' || p.speciality || ' in ' || coalesce(p.city, 'the area') || '.',
  array['Mon','Tue','Wed','Thu','Fri'],
  '10:00 AM',
  '06:00 PM'
from picked p
join new_users nu on nu.login_id = 'DOC' || lpad(p.rn::text, 6, '0');
