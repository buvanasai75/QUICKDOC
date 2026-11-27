-- Backfills the missing patients/doctors row for any existing user account
-- that was created before this bug was fixed. Safe to run any time —
-- only inserts for users that don't already have a matching row.

insert into patients (user_id)
select u.id
from users u
left join patients p on p.user_id = u.id
where u.role = 'patient' and p.id is null;

insert into doctors (user_id)
select u.id
from users u
left join doctors d on d.user_id = u.id
where u.role = 'doctor' and d.id is null;
