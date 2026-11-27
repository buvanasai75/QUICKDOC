-- ============================================================
-- Run this in the Supabase SQL editor to see exactly why your
-- 2 lab tests aren't showing up on the doctor's Lab Tests page.
-- Just run it and read the output of each query below.
-- ============================================================

-- 1) Do the 2 tests exist at all, and what doctor_id do they have?
--    (Most recent tests first — your 2 should be at the top)
select id, test_name, doctor_id, patient_id, hospital_id, status, fee, created_at
from lab_tests
order by created_at desc
limit 10;

-- 2) Does this account have MORE THAN ONE doctors row?
--    (This is the bug we suspect — if any name below has count > 1,
--    that's the problem: your tests got filed under a different id
--    than the one the app is now using to look them up.)
select u.name, u.login_id, d.id as doctor_row_id, d.created_at
from doctors d
join users u on u.id = d.user_id
where u.id in (
  select user_id from doctors group by user_id having count(*) > 1
)
order by u.name, d.created_at;

-- 3) If query 2 returned rows for you: merge the duplicates.
--    Replace OLD_ID and KEEP_ID below with the actual ids from query 2
--    (KEEP_ID = the one you want to keep, usually the oldest / the one
--    your other appointments/prescriptions already point to).
--
-- update lab_tests    set doctor_id = 'KEEP_ID' where doctor_id = 'OLD_ID';
-- update appointments set doctor_id = 'KEEP_ID' where doctor_id = 'OLD_ID';
-- update prescriptions set doctor_id = 'KEEP_ID' where doctor_id = 'OLD_ID';
-- delete from doctors where id = 'OLD_ID';
