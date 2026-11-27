-- ============================================================
-- FIX: duplicate hospital rows (same name + city inserted twice)
--
-- Run each numbered block in order. Read the comments before running
-- block 2 — it's the only one that deletes anything.
-- ============================================================

-- 1) See the full damage first (no LIMIT this time):
select name, city, count(*) as copies, array_agg(id) as hospital_ids
from hospitals
group by name, city
having count(*) > 1
order by copies desc;

-- 2) For each duplicate group, keep the OLDEST row (lowest id — adjust
--    to "created_at" instead if your hospitals table has that column
--    and you'd rather keep by creation time) and re-point any doctors
--    or lab_techs pointing at the duplicate(s) onto the surviving row,
--    THEN delete the duplicate hospital rows. Doing the re-point first
--    avoids silently orphaning doctors/lab_techs that were seeded
--    against the copy you're about to delete.

with ranked as (
  select id, name, city,
         row_number() over (partition by name, city order by id) as rn
  from hospitals
),
keep as (
  select r1.id as duplicate_id, r2.id as keeper_id
  from ranked r1
  join ranked r2 on r1.name = r2.name and r1.city = r2.city and r2.rn = 1
  where r1.rn > 1
)
update doctors d
set hospital_id = k.keeper_id
from keep k
where d.hospital_id = k.duplicate_id;

with ranked as (
  select id, name, city,
         row_number() over (partition by name, city order by id) as rn
  from hospitals
),
keep as (
  select r1.id as duplicate_id, r2.id as keeper_id
  from ranked r1
  join ranked r2 on r1.name = r2.name and r1.city = r2.city and r2.rn = 1
  where r1.rn > 1
)
update lab_techs l
set hospital_id = k.keeper_id
from keep k
where l.hospital_id = k.duplicate_id;

-- Now safe to delete the now-unreferenced duplicate rows:
with ranked as (
  select id, name, city,
         row_number() over (partition by name, city order by id) as rn
  from hospitals
)
delete from hospitals
where id in (select id from ranked where rn > 1);

-- 3) Confirm no duplicates remain:
select name, city, count(*) from hospitals group by name, city having count(*) > 1;
