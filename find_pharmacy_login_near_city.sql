-- Finds pharmacy accounts near a given city, with their login credentials,
-- so you can test the "nearby pharmacy" flow with a real match instead of
-- a random one that might be too far away to show up in the search.

select
  u.login_id,
  'pharmacy123' as password,   -- shared demo password set by seed-pharmacy-logins.js
  p.name as pharmacy_name,
  p.address,
  p.city,
  p.delivery_available,
  p.latitude,
  p.longitude
from pharmacies p
join users u on u.id = p.user_id
where p.city ilike '%Srikakulam%'   -- change to whatever city your test patient is in
order by p.name
limit 20;
