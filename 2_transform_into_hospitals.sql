-- Step 2 of 3: transforms hospital_directory_raw into your hospitals table.
-- Same rules as before (beds sanity check, specialties combined from
-- Specialties + Discipline_Systems_of_Medicine + Ayush fields).
--
-- BATCHED to avoid the SQL Editor's statement timeout: processes 3000 rows
-- per run. Just click "Run" repeatedly (or re-paste and run) until it
-- reports 0 rows inserted — that means every row is done. Safe to re-run;
-- already-transferred rows are skipped via the NOT EXISTS check.

-- If re-running after a previous full/partial attempt you want to discard,
-- uncomment this ONCE before your first batch:
-- truncate table hospitals restart identity;

with batch as (
  select r.*
  from hospital_directory_raw r
  where nullif(r."Hospital_Name", '0') is not null
    and coalesce(nullif(r."District", '0'), nullif(r."Subdistrict", '0'), nullif(r."Location", '0')) is not null
    and not exists (
      select 1 from hospitals h
      where h.name = nullif(r."Hospital_Name", '0')
        and h.city = coalesce(nullif(r."District", '0'), nullif(r."Subdistrict", '0'), nullif(r."Location", '0'))
    )
  limit 3000
)
insert into hospitals (name, phone, address, city, pincode, state, latitude, longitude, beds, specialties, emergency)
select
  name, phone, address, city, pincode, state, latitude, longitude, beds,
  coalesce(specialties, '{}'), emergency
from (
  select
    nullif(r."Hospital_Name", '0')                                                        as name,
    nullif(
      trim(both ', ' from concat_ws(', ', nullif(r."Telephone", '0'), nullif(r."Mobile_Number", '0'))),
      ''
    )                                                                                    as phone,
    nullif(r."Address_Original_First_Line", '0')                                          as address,
    coalesce(nullif(r."District", '0'), nullif(r."Subdistrict", '0'), nullif(r."Location", '0')) as city,
    nullif(r."Pincode", '0')                                                               as pincode,
    nullif(r."State", '0')                                                                 as state,
    case when r."Location_Coordinates" ~ '^\s*-?[0-9.]+\s*,\s*-?[0-9.]+\s*$'
         then split_part(r."Location_Coordinates", ',', 1)::numeric end                    as latitude,
    case when r."Location_Coordinates" ~ '^\s*-?[0-9.]+\s*,\s*-?[0-9.]+\s*$'
         then split_part(r."Location_Coordinates", ',', 2)::numeric end                    as longitude,
    case
      when r."Total_Num_Beds" ~ '^[0-9]+(\.[0-9]+)?$'
           and r."Total_Num_Beds"::numeric between 0 and 20000
        then r."Total_Num_Beds"::numeric::int
      else 0
    end                                                                                  as beds,
    (
      select array_agg(distinct s) from (
        select trim(both ' .' from x) as s
        from unnest(string_to_array(replace(coalesce(nullif(r."Specialties", '0'), ''), '\n', ','), ',')) as x
        where trim(both ' .' from x) not in ('', '0')
        union
        select trim(y) as s
        from unnest(string_to_array(replace(coalesce(nullif(r."Discipline_Systems_of_Medicine", '0'), ''), 'Ayush/', ','), ',')) as z,
             unnest(string_to_array(z, '/')) as y
        where trim(y) not in ('', '0')
        union
        select trim(w) as s
        from unnest(string_to_array(replace(coalesce(nullif(r."Ayush", '0'), ''), 'Ayush/', ','), ',')) as v,
             unnest(string_to_array(v, '/')) as w
        where trim(w) not in ('', '0')
      ) combined
    )                                                                                    as specialties,
    (nullif(r."Emergency_Services", '0') is not null and nullif(r."Emergency_Services", '0') <> '') as emergency
  from batch r
) t;
