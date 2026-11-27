-- Step 1 of 5: staging table matching the raw CSV's columns EXACTLY,
-- including case (quoted identifiers) — Supabase's "import into existing
-- table" CSV feature matches headers case-sensitively, so lowercase column
-- names (sr_no) don't match TitleCase CSV headers (Sr_No) and get flagged
-- "incompatible" even though the columns are otherwise identical.
--
-- Run this, then import hospital_directory.csv into hospital_directory_raw
-- via Table Editor -> Insert -> Import data from CSV.

drop table if exists hospital_directory_raw;

create table hospital_directory_raw (
  "Sr_No"                              text,
  "Location_Coordinates"               text,
  "Location"                           text,
  "Hospital_Name"                      text,
  "Hospital_Category"                  text,
  "Hospital_Care_Type"                 text,
  "Discipline_Systems_of_Medicine"     text,
  "Address_Original_First_Line"        text,
  "State"                              text,
  "District"                           text,
  "Subdistrict"                        text,
  "Pincode"                            text,
  "Telephone"                          text,
  "Mobile_Number"                      text,
  "Emergency_Num"                      text,
  "Ambulance_Phone_No"                 text,
  "Bloodbank_Phone_No"                 text,
  "Foreign_pcare"                      text,
  "Tollfree"                           text,
  "Helpline"                           text,
  "Hospital_Fax"                       text,
  "Hospital_Primary_Email_Id"          text,
  "Hospital_Secondary_Email_Id"        text,
  "Website"                            text,
  "Specialties"                        text,
  "Facilities"                         text,
  "Accreditation"                      text,
  "Hospital_Regis_Number"              text,
  "Registeration_Number_Scan"          text,
  "Nodal_Person_Info"                  text,
  "Nodal_Person_Tele"                  text,
  "Nodal_Person_Email_Id"              text,
  "Town"                               text,
  "Subtown"                            text,
  "Village"                            text,
  "Establised_Year"                    text,
  "Ayush"                              text,
  "Miscellaneous_Facilities"           text,
  "Number_Doctor"                      text,
  "Num_Mediconsultant_or_Expert"       text,
  "Total_Num_Beds"                     text,
  "Number_Private_Wards"               text,
  "Num_Bed_for_Eco_Weaker_Sec"         text,
  "Empanelment_or_Collaboration_with"  text,
  "Emergency_Services"                 text,
  "Tariff_Range"                       text,
  "State_ID"                           text,
  "District_ID"                        text
);

alter table if exists hospital_directory_raw disable row level security;
