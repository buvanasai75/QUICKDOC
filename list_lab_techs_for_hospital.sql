-- Lists every lab technician account tied to a specific hospital, so you
-- can confirm whether more than one exists (and see who's who).
select
  u.name as lab_tech_name,
  u.login_id,
  lt.specialization,
  d.id as dedicated_doctor_id,
  du.name as dedicated_doctor_name,
  lt.created_at
from lab_techs lt
join users u on u.id = lt.user_id
left join doctors d on d.id = lt.doctor_id
left join users du on du.id = d.user_id
join hospitals h on h.id = lt.hospital_id
where h.name = 'Sri Sathya Sai Medical Center'   -- change hospital name if needed
order by lt.created_at;
