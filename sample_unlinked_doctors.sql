select d.id as doctor_id, d.specialization, u.name, u.email, u.login_id, u.created_at
from doctors d
left join users u on u.id = d.user_id
where d.hospital_id is null
order by u.created_at desc nulls last
limit 20;
