-- ============================================================
-- Pharmacy login credentials for testing the "send prescription ->
-- nearby pharmacy -> home delivery -> payment" flow end to end.
--
-- The patient-side modal searches within a ~2 degree box (~220km) of
-- the patient's browser location and shows the 15 nearest. So to test
-- home delivery specifically, you want a pharmacy that is BOTH near
-- your test patient AND has delivery_available = true — otherwise the
-- modal will only offer "Store Pickup" and you can't exercise the
-- delivery + address + payment path.
-- ============================================================

-- QUERY A — pharmacies near your city that SUPPORT HOME DELIVERY.
-- These are the ones to log into for testing the delivery flow.
select
  u.login_id,
  'pharmacy123' as password,   -- shared demo password from seed-pharmacy-logins.js
  p.name  as pharmacy_name,
  p.city,
  p.address,
  p.delivery_available,
  p.latitude,
  p.longitude
from pharmacies p
join users u on u.id = p.user_id
where p.city ilike '%Srikakulam%'        -- change to your test patient's city
  and p.delivery_available = true
order by p.name
limit 20;


-- QUERY B — if Query A returns nothing, widen to the whole state.
select
  u.login_id,
  'pharmacy123' as password,
  p.name as pharmacy_name,
  p.city,
  p.delivery_available
from pharmacies p
join users u on u.id = p.user_id
where p.state ilike '%Andhra Pradesh%'   -- change to your state
  and p.delivery_available = true
order by p.city, p.name
limit 30;


-- QUERY C — force a specific pharmacy to support delivery, if the
-- nearest one to you happens to be pickup-only. Handy when you want to
-- test delivery against a pharmacy you know is close by.
-- update pharmacies set delivery_available = true
-- where id = 'paste-the-pharmacy-uuid-here';


-- QUERY D — which pharmacy is a given doctor's DEDICATED pharmacy
-- (the one surfaced first, before the distance search, for that
-- doctor's prescriptions). Set via Admin -> Pharmacies.
select
  du.name as doctor_name,
  du.login_id as doctor_login_id,
  p.name as dedicated_pharmacy,
  pu.login_id as pharmacy_login_id,
  'pharmacy123' as pharmacy_password,
  p.delivery_available
from pharmacies p
join doctors d on d.id = p.doctor_id
join users du on du.id = d.user_id
left join users pu on pu.id = p.user_id
order by du.name;
