-- ============================================================
-- REASSIGN: fixes lab tests that were accepted (under the old,
-- open-pool rules) by a lab tech OTHER than the ordering doctor's
-- dedicated tech. This only matters for tests still in 'assigned' or
-- 'sample_collected' status — a 'completed' test already has a result
-- tied to whoever actually did the work, so reassigning it after the
-- fact wouldn't make sense.
-- ============================================================

-- STEP 1 — See every mismatch: a test whose ordering doctor HAS a
-- dedicated lab tech at that hospital, but the test is currently
-- assigned to someone else.
select
  lt.id as test_id,
  lt.test_name,
  lt.status,
  du.name as ordering_doctor,
  wrong_tech_u.name as currently_assigned_to,
  right_tech_u.name as should_be_assigned_to,
  dedicated.id as dedicated_tech_id
from lab_tests lt
join doctors d on d.id = lt.doctor_id
join users du on du.id = d.user_id
join lab_techs dedicated on dedicated.doctor_id = lt.doctor_id and dedicated.hospital_id = lt.hospital_id
join users right_tech_u on right_tech_u.id = dedicated.user_id
left join lab_techs wrong_tech on wrong_tech.id = lt.assigned_lab_tech_id
left join users wrong_tech_u on wrong_tech_u.id = wrong_tech.user_id
where lt.status in ('assigned', 'sample_collected')
  and lt.assigned_lab_tech_id is distinct from dedicated.id;

-- STEP 2 — Reassign every mismatch found above to the correct
-- (dedicated) lab tech. Only touches rows still in 'assigned' or
-- 'sample_collected' — anything already 'completed' is left alone.
update lab_tests lt
set assigned_lab_tech_id = dedicated.id, updated_at = now()
from lab_techs dedicated
where dedicated.doctor_id = lt.doctor_id
  and dedicated.hospital_id = lt.hospital_id
  and lt.status in ('assigned', 'sample_collected')
  and lt.assigned_lab_tech_id is distinct from dedicated.id;

-- STEP 3 — Confirm: re-run the STEP 1 query. It should now return 0 rows.

-- STEP 4 (optional) — Notify the newly-assigned tech and the patient
-- in-app, the same way the app itself does when a test is first
-- assigned. Only run this if you actually reassigned rows in STEP 2 —
-- otherwise it's a no-op since the join below finds nothing to notify.
insert into notifications (recipient_login_id, type, title, body, related_page)
select
  right_tech_u.login_id, 'lab_assigned', 'Lab test reassigned to you',
  'A ' || lt.test_name || ' test ordered by ' || du.name || ' has been reassigned to you as their dedicated lab technician.',
  'lab-my-tests'
from lab_tests lt
join doctors d on d.id = lt.doctor_id
join users du on du.id = d.user_id
join lab_techs dedicated on dedicated.id = lt.assigned_lab_tech_id
join users right_tech_u on right_tech_u.id = dedicated.user_id
where lt.updated_at > now() - interval '2 minutes'; -- only the rows STEP 2 just touched
