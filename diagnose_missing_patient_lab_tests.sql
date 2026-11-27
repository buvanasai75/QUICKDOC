-- ============================================================
-- Run this in the Supabase SQL editor to see exactly why a
-- patient's Lab Tests page shows "No lab tests ordered yet"
-- when tests were actually ordered for them (e.g. PAT001).
-- ============================================================

-- 1) Do the tests exist at all, and which patient_id are they filed under?
select id, test_name, patient_id, doctor_id, hospital_id, status, fee, created_at
from lab_tests
order by created_at desc
limit 10;

-- 2) Does this patient's login have MORE THAN ONE patients row?
--    (Same class of bug already found and fixed for doctors — if the
--    count below is > 1, the test above got filed under a different
--    patients.id than the one the app was using to look it up.)
select u.name, u.login_id, p.id as patient_row_id, p.created_at
from patients p
join users u on u.id = p.user_id
where u.id in (
  select user_id from patients group by user_id having count(*) > 1
)
order by u.name, p.created_at;

-- 3) If query 2 returned rows: merge the duplicates.
--    Replace OLD_ID and KEEP_ID with the actual ids from query 2
--    (KEEP_ID = the one you want to keep — usually the oldest, or
--    whichever id your other appointments/prescriptions already use).
--
-- update lab_tests      set patient_id = 'KEEP_ID' where patient_id = 'OLD_ID';
-- update appointments   set patient_id = 'KEEP_ID' where patient_id = 'OLD_ID';
-- update prescriptions  set patient_id = 'KEEP_ID' where patient_id = 'OLD_ID';
-- update payments       set patient_id = 'KEEP_ID' where patient_id = 'OLD_ID';
-- delete from patients where id = 'OLD_ID';

-- 4) Sanity check: is RLS actually disabled on lab_tests? (fix_lab_rls.sql
--    should already cover this, but worth confirming if the query above
--    still returns nothing even after merging duplicates.)
select tablename, rowsecurity from pg_tables where tablename in ('lab_techs','lab_tests','patients');
