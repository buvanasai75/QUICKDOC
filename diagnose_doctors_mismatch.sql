-- ============================================================
-- DIAGNOSE: hospital card shows "✅ Doctors Available" but the
-- booking modal says "No doctors are currently listed"
--
-- The front-end code for both checks is identical (same table, same
-- hospital_id filter), so if they disagree the cause has to be in the
-- data, not the JS. Run each section below in the Supabase SQL editor
-- and see which one turns something up.
-- ============================================================

-- 1) Is there more than one hospital row named "Sunitha Nursing Home"?
--    (Duplicate hospitals — one seeded with a doctor, one without — is
--    the most common cause of exactly this symptom.)
select id, name, city, address, latitude, longitude
from hospitals
where name ilike '%Sunitha Nursing Home%';

-- 2) For each of those hospital ids, do any doctors actually reference it?
select h.id as hospital_id, h.name, h.city, d.id as doctor_id, d.user_id, d.is_verified
from hospitals h
left join doctors d on d.hospital_id = h.id
where h.name ilike '%Sunitha Nursing Home%';

-- 3) Broader check across your whole dataset: any doctors whose
--    hospital_id doesn't match any row in hospitals at all (orphaned
--    references left over from a truncate/reseed that reset hospital
--    ids without updating doctors)?
select d.id as doctor_id, d.hospital_id
from doctors d
left join hospitals h on h.id = d.hospital_id
where h.id is null;

-- 4) And the reverse — hospital name+city pairs that appear more than
--    once (duplicate hospital rows in general, not just this one):
select name, city, count(*) as copies
from hospitals
group by name, city
having count(*) > 1
order by copies desc
limit 50;
