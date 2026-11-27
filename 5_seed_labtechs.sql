-- Step 5: creates ONE lab technician per hospital, linked (doctor_id) to
-- that hospital's doctor from step 4 (the DOC + 6-digit ones). Pure SQL,
-- mirrors seed-labtechs-all-hospitals.js.
--
-- RESUMABLE the same way as step 4 — stable login IDs per hospital, safe
-- to re-run if it times out partway.

with numbered_all as (
  select id as hospital_id, city,
         row_number() over (order by id) as rn
  from hospitals
),
todo as (
  select na.* from numbered_all na
  where not exists (
    select 1 from lab_techs lt
    join users u on u.id = lt.user_id
    where lt.hospital_id = na.hospital_id
      and u.login_id = 'LABH' || lpad(na.rn::text, 6, '0')
  )
),
hospital_doctor as (
  -- this hospital's doctor from step 4 (DOC + exactly 6 digits)
  select d.hospital_id, d.id as doctor_id
  from doctors d
  join users u on u.id = d.user_id
  where u.login_id ~ '^DOC[0-9]{6}$'
),
picked as (
  select t.hospital_id, t.city, t.rn,
         (array['Pathology','Radiology','Phlebotomy'])[1 + floor(random()*3)::int] as spec
  from todo t
),
new_users as (
  insert into users (login_id, password, role, name, email)
  select
    'LABH' || lpad(p.rn::text, 6, '0'),
    crypt('labtech123', gen_salt('bf', 10)),
    'lab',
    (array['Ananya','Rakesh','Deepa','Sanjay','Kiran','Vishal','Swati','Manish','Latha','Ravi','Preeti','Gaurav'])[1 + floor(random()*12)::int]
        || ' ' || (array['Patel','Singh','Kulkarni','Das','Bhat','Shetty','Agarwal','Malhotra','Pandey','Thakur','Krishnan','Bhatia'])[1 + floor(random()*12)::int],
    'labtech.' || p.rn::text || '@example.com'
  from picked p
  on conflict (login_id) do nothing
  returning id, login_id
)
insert into lab_techs (user_id, hospital_id, doctor_id, specialization, qualification, experience_years, bio, available_days, available_from, available_to, is_verified)
select
  nu.id,
  p.hospital_id,
  hd.doctor_id,
  p.spec,
  case p.spec
    when 'Pathology' then 'DMLT, BSc MLT'
    when 'Radiology' then 'DMLT, BSc Radiology'
    when 'Phlebotomy' then 'Certified Phlebotomy Technician'
  end,
  1 + floor(random() * 19)::int,
  p.spec || ' technician in ' || coalesce(p.city, 'the area') || '.',
  array['Mon','Tue','Wed','Thu','Fri'],
  '09:00 AM',
  '06:00 PM',
  true
from picked p
join new_users nu on nu.login_id = 'LABH' || lpad(p.rn::text, 6, '0')
left join hospital_doctor hd on hd.hospital_id = p.hospital_id;
