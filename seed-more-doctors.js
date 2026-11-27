// Adds SYNTHETIC doctors (fabricated names, not real people) linked to a
// sample of the REAL hospitals imported via import-hospitals.js, so
// hospital-level booking has something to show across a much wider set
// of real hospitals than before.
//
// Picks 300 real hospitals at random from your hospitals table and gives
// each 2 doctors (600 doctors total). Each doctor's speciality is chosen
// to fit that hospital's actual type (from hospital-specialty-map.js) —
// e.g. a hospital named "... Homoeopathic Clinic" only gets Homoeopath
// doctors, a "... Eye Hospital" only gets Ophthalmologists, and a general/
// multi-speciality hospital gets a doctor from the general allopathic pool
// (never Homoeopath/Ayurveda, which stay confined to dedicated clinics) —
// instead of a speciality picked completely at random for every hospital.
//
// Run:
//   node seed-more-doctors.js

require("dotenv").config();
const bcrypt = require("bcryptjs");
const { createClient } = require("@supabase/supabase-js");
const { pickSpeciality, QUALIFICATIONS } = require("./hospital-specialty-map");

const { SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌ Missing SUPABASE_URL or SUPABASE_KEY in .env");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

const HOSPITAL_SAMPLE_SIZE = 300;
const DOCTORS_PER_HOSPITAL = 2;
const SHARED_PASSWORD = "doctor123";

const FIRST_NAMES = ["Aditi","Rohan","Priya","Karan","Neha","Arjun","Sneha","Vikram","Pooja","Amit","Divya","Rahul","Kavya","Suresh","Meera","Anil","Shreya","Manoj","Ritu","Sandeep","Farhan","Iqbal","Nisha","Vivek","Sunita"];
const LAST_NAMES = ["Sharma","Verma","Iyer","Nair","Reddy","Gupta","Mehta","Joshi","Rao","Kapoor","Bose","Chatterjee","Naidu","Pillai","Desai","Khan","Chowdhury","Menon"];

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function run() {
  console.log("Fetching hospitals...");
  const { data: allHospitals, error: hErr } = await db.from("hospitals").select("id, name, city, specialties");
  if (hErr) { console.error("Could not fetch hospitals:", hErr.message); process.exit(1); }
  if (!allHospitals || allHospitals.length === 0) { console.error("No hospitals found — run import-hospitals.js first."); process.exit(1); }

  const sample = shuffle([...allHospitals]).slice(0, Math.min(HOSPITAL_SAMPLE_SIZE, allHospitals.length));
  console.log(`Selected ${sample.length} hospitals out of ${allHospitals.length}. Creating ${DOCTORS_PER_HOSPITAL} doctors each...`);

  const hash = await bcrypt.hash(SHARED_PASSWORD, 10);
  let counter = 100; // start high to avoid colliding with DOC001-DOC0xx from earlier scripts
  let created = 0;

  for (const hospital of sample) {
    for (let i = 0; i < DOCTORS_PER_HOSPITAL; i++) {
      const speciality = pickSpeciality(hospital.name, hospital.specialties);
      const first = FIRST_NAMES[Math.floor(Math.random()*FIRST_NAMES.length)];
      const last = LAST_NAMES[Math.floor(Math.random()*LAST_NAMES.length)];
      const name = `Dr. ${first} ${last}`;
      const loginId = `DOC${String(counter++).padStart(4, "0")}`;
      const email = `${first}.${last}.${loginId}@example.com`.toLowerCase();
      const experience = 2 + Math.floor(Math.random() * 30);
      const fee = [200, 300, 400, 500, 600, 800, 1000][Math.floor(Math.random()*7)];

      const { data: userRow, error: userErr } = await db
        .from("users")
        .insert({ login_id: loginId, password: hash, role: "doctor", name, email })
        .select().single();
      if (userErr) { console.error(`  ❌ ${loginId}: ${userErr.message}`); continue; }

      const bio = `${experience} years of experience practicing ${speciality} in ${hospital.city || "the area"}.`;

      const { error: docErr } = await db.from("doctors").insert({
        user_id: userRow.id,
        hospital_id: hospital.id,
        specialization: speciality,
        qualification: QUALIFICATIONS[speciality],
        experience_years: experience,
        consultation_fee: fee,
        bio,
        available_days: ["Mon","Tue","Wed","Thu","Fri"],
        available_from: "10:00 AM",
        available_to: "06:00 PM",
      });
      if (docErr) { console.error(`  ❌ ${loginId} doctors row: ${docErr.message}`); continue; }

      created++;
    }
    if (created % 50 < DOCTORS_PER_HOSPITAL) console.log(`  ✅ ${created} doctors created so far...`);
  }

  console.log(`\nDone. ${created} synthetic doctors created across ${sample.length} real hospitals.`);
  console.log(`All share password: "${SHARED_PASSWORD}"`);
  console.log(`⚠️  Reminder: these doctor names are SYNTHETIC — not real people. The hospitals they're linked to are real (from your imported dataset).`);
}

run().catch(err => {
  console.error("Seed failed:", err);
  process.exit(1);
});
