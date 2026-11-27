-- ============================================================
-- INSPECT: doctors with hospital_id = NULL
--
-- Look at who these are before deciding what to do — if they're real
-- accounts (someone signed up as a doctor and just never got assigned
-- a hospital), you probably want to fix them via the admin panel
-- instead of deleting. If they're leftover test/seed rows, deleting is
-- fine.
-- ============================================================

select d.id as doctor_id, d.specialization, u.name, u.email, u.created_at
from doctors d
left join users u on u.id = d.user_id
where d.hospital_id is null
order by u.created_at desc nulls last;

-- Total count, for scale:
select count(*) from doctors where hospital_id is null;

-- ONLY once you've confirmed these are safe to remove (e.g. all test
-- rows with no real user attached), delete them:
-- delete from doctors where hospital_id is null;
