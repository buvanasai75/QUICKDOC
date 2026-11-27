-- Run each numbered block separately.

-- 1) Direct count: does ANY doctor row reference this exact hospital id?
select count(*) as doctor_count
from doctors
where hospital_id = 'fef23f51-3b9e-4613-98a1-ebbb6d84de78';

-- 2) If that count is 0, show the doctors table's columns so we know
--    what's actually there instead of me guessing wrong ones again.
select column_name, data_type
from information_schema.columns
where table_name = 'doctors'
order by ordinal_position;

-- 3) How many doctors total have a NULL hospital_id? (confirms how big
--    the "unlinked doctors" problem from query 3 last time actually is)
select count(*) as unlinked_doctors
from doctors
where hospital_id is null;

-- 4) And how many doctors total exist, for scale:
select count(*) as total_doctors from doctors;
