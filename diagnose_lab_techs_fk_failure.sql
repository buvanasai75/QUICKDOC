-- Run this and share the results — it'll show exactly why
-- lab_techs_user_id_fkey isn't sticking.

-- 1) Any orphaned user_id values left on lab_techs right now?
select id, user_id, hospital_id, doctor_id, created_at
from lab_techs
where user_id is not null
  and not exists (select 1 from users u where u.id = lab_techs.user_id);

-- 2) Any duplicate user_id values on lab_techs? (would block a unique
--    index/FK the same way duplicate doctors/patients rows did before)
select user_id, count(*)
from lab_techs
where user_id is not null
group by user_id
having count(*) > 1;

-- 3) Does the constraint exist right now, at all?
select constraint_name
from information_schema.table_constraints
where table_name = 'lab_techs' and constraint_type = 'FOREIGN KEY';
