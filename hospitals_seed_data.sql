-- Hospital seed data for the "hospitals" table.
-- Clinic/hospital names and localities are taken from the sample doctor
-- records in https://github.com/chiranjeev-thapliyal/practo (db.json),
-- which lists these clinics as the doctors' practice locations.
-- Latitude/longitude are approximate locality-center coordinates
-- (public geographic reference points, not scraped from Practo itself),
-- good enough to test distance-based sorting.
--
-- Run this AFTER add_hospital_geo_columns.sql, in the Supabase SQL Editor.
-- Safe to re-run: it only inserts, it does not drop or overwrite anything.

insert into hospitals (name, phone, address, city, pincode, state, latitude, longitude, beds, rating, specialties, emergency)
values
  ('Matrix Dental & Skin Lounge', '011-40001234', 'Vasant Vihar', 'Delhi', '110057', 'Delhi', 28.5679, 77.1587, 40, 4.6, ARRAY['Dentist'], false),
  ('Matrix Dental And Skin Lounge', '011-40001235', 'Vasant Kunj', 'Delhi', '110070', 'Delhi', 28.5245, 77.1855, 35, 4.5, ARRAY['Dentist'], false),
  ('Matrix Clinic', '011-40001236', 'Munirka', 'Delhi', '110067', 'Delhi', 28.5580, 77.1712, 20, 4.4, ARRAY['Dentist'], false),
  ('Holy Angels Hospital', '011-40001237', 'Vasant Vihar', 'Delhi', '110057', 'Delhi', 28.5665, 77.1602, 150, 4.7, ARRAY['Dentist','General Physician'], true),
  ('Sama Hospital', '011-40001238', 'Siri Fort Road', 'Delhi', '110049', 'Delhi', 28.5498, 77.2183, 120, 4.5, ARRAY['Gynecologist/Obstetrician','Dentist'], true),
  ('BirthRight By Rainbow', '011-40001239', 'Malviya Nagar', 'Delhi', '110017', 'Delhi', 28.5273, 77.2100, 80, 4.8, ARRAY['Gynecologist/Obstetrician'], true),
  ('Surgical Oncology Clinic', '011-40001240', 'Malviya Nagar', 'Delhi', '110017', 'Delhi', 28.5281, 77.2112, 60, 4.3, ARRAY['Gynecologist/Obstetrician'], false),
  ('Rosewalk Healthcare', '011-40001241', 'Panchsheel Park', 'Delhi', '110017', 'Delhi', 28.5432, 77.2151, 90, 4.6, ARRAY['Gynecologist/Obstetrician','Dentist'], true),
  ('Alps Dental Care', '011-40001242', 'Janakpuri', 'Delhi', '110058', 'Delhi', 28.6219, 77.0878, 25, 4.2, ARRAY['Dentist'], false),
  ('Angel Mother Child Clinic', '011-40001243', 'Dwarka', 'Delhi', '110075', 'Delhi', 28.5921, 77.0460, 50, 4.5, ARRAY['Gynecologist/Obstetrician'], true),
  ('Agarwal Clinic', '011-40001244', 'Dwarka', 'Delhi', '110075', 'Delhi', 28.5934, 77.0448, 30, 4.1, ARRAY['Gynecologist/Obstetrician'], false),
  ('Sama Hospital', '080-40002238', 'Bangalore', 'Bangalore', '560001', 'Karnataka', 12.9716, 77.5946, 120, 4.5, ARRAY['Gynecologist/Obstetrician'], true),
  ('BirthRight By Rainbow', '080-40002239', 'Bangalore', 'Bangalore', '560001', 'Karnataka', 12.9720, 77.5950, 80, 4.8, ARRAY['Gynecologist/Obstetrician'], true),
  ('Surgical Oncology Clinic', '080-40002240', 'Bangalore', 'Bangalore', '560001', 'Karnataka', 12.9705, 77.5960, 60, 4.3, ARRAY['Gynecologist/Obstetrician'], false),
  ('Rosewalk Healthcare', '080-40002241', 'Bangalore', 'Bangalore', '560001', 'Karnataka', 12.9730, 77.5935, 90, 4.6, ARRAY['Gynecologist/Obstetrician'], true),
  ('Agarwal Clinic', '080-40002244', 'Bangalore', 'Bangalore', '560001', 'Karnataka', 12.9698, 77.5920, 30, 4.1, ARRAY['Gynecologist/Obstetrician'], false);
