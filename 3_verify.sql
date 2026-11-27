-- Step 3 of 3: sanity checks after running the transform.

select count(*) as total_hospitals from hospitals;
-- expect 30273 (matches the row count in hospital_directory.csv)

select count(*) as with_bad_beds from hospitals where beds > 20000;
-- expect 0 — this is the check that the phone-in-beds-column bug is fixed

select count(*) as with_specialties from hospitals where array_length(specialties, 1) > 0;
-- how many hospitals got real specialty/discipline data (~1900-2000 expected,
-- most rows in the source data don't have this filled in)

select name, specialties from hospitals
where 'Homeopathy' = any(specialties) or 'Homoeopathy' = any(specialties)
limit 5;
-- spot-check: should show real homeopathic hospitals only

-- checks specifically for the doctor-matching step:
select specialization, count(*) from doctors group by specialization order by 2 desc;
-- Homoeopath/Ayurveda counts should be small and match real homeopathic/
-- ayurvedic hospitals, not spread evenly across all 30,273

select h.name, d.specialization from hospitals h
join doctors d on d.hospital_id = h.id
where h.name ilike '%surgical%' or h.name ilike '%surgery%'
limit 10;
-- spot check: every one of these should show General Surgeon or Orthopedic

-- lab tech checks:
select count(*) as total_labtechs from lab_techs;
-- expect 30273

select count(*) as labtechs_with_doctor from lab_techs where doctor_id is not null;
-- expect 30273 too, since step 4 runs before step 5 and every hospital gets a doctor first

select h.name, d.specialization as doctor_spec, lt.specialization as lab_spec
from hospitals h
join doctors d on d.hospital_id = h.id
join lab_techs lt on lt.hospital_id = h.id
limit 10;
-- spot check the full chain: hospital -> its doctor -> its lab tech
