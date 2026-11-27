// Generates SYNTHETIC demo data (not real listings) — ~24 hospitals and
// ~40 doctors spread across 8 major Indian cities and all 7 specialities,
// so the app has enough data to feel populated for testing/demo purposes.
//
// Run AFTER full_reset.sql + hospitals_seed_data.sql (this ADDS to hospitals,
// it does not duplicate-check against the practo-derived ones, so run this
// on top of them, not instead of):
//   node seed-demo-data.js

require("dotenv").config();
const bcrypt = require("bcryptjs");
const { createClient } = require("@supabase/supabase-js");

const { SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌ Missing SUPABASE_URL or SUPABASE_KEY in .env");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

const CITIES = [
  { city: "Delhi",      state: "Delhi",          lat: 28.6139, lng: 77.2090, pincode: "110001" },
  { city: "Mumbai",     state: "Maharashtra",    lat: 19.0760, lng: 72.8777, pincode: "400001" },
  { city: "Bangalore",  state: "Karnataka",      lat: 12.9716, lng: 77.5946, pincode: "560001" },
  { city: "Chennai",    state: "Tamil Nadu",     lat: 13.0827, lng: 80.2707, pincode: "600001" },
  { city: "Hyderabad",  state: "Telangana",      lat: 17.3850, lng: 78.4867, pincode: "500001" },
  { city: "Kolkata",    state: "West Bengal",    lat: 22.5726, lng: 88.3639, pincode: "700001" },
  { city: "Pune",       state: "Maharashtra",    lat: 18.5204, lng: 73.8567, pincode: "411001" },
  { city: "Ahmedabad",  state: "Gujarat",        lat: 23.0225, lng: 72.5714, pincode: "380001" },
];

const HOSPITAL_NAME_TEMPLATES = [
  "City Care Hospital", "Sunrise Multispecialty Hospital", "Green Valley Clinic",
];

const SPECIALITIES = [
  "Dentist", "Gynecologist/Obstetrician", "General Physician",
  "Dermatologist", "Ear-Nose", "Homoeopath", "Ayurveda",
];

const QUALIFICATIONS = {
  "Dentist": "BDS, MDS",
  "Gynecologist/Obstetrician": "MBBS, MD (Obstetrics & Gynaecology)",
  "General Physician": "MBBS, MD (General Medicine)",
  "Dermatologist": "MBBS, MD (Dermatology)",
  "Ear-Nose": "MBBS, MS (ENT)",
  "Homoeopath": "BHMS",
  "Ayurveda": "BAMS",
};

const FIRST_NAMES = ["Aditi","Rohan","Priya","Karan","Neha","Arjun","Sneha","Vikram","Pooja","Amit","Divya","Rahul","Kavya","Suresh","Meera","Anil","Shreya","Manoj","Ritu","Sandeep"];
const LAST_NAMES = ["Sharma","Verma","Iyer","Nair","Reddy","Gupta","Mehta","Joshi","Rao","Kapoor","Bose","Chatterjee","Naidu","Pillai","Desai"];

const SHARED_DOCTOR_PASSWORD = "doctor123";

function jitter(v) { return v + (Math.random() - 0.5) * 0.08; }

async function run() {
  const hospitalRows = [];

  // ---- Hospitals: 3 per city ----
  for (const c of CITIES) {
    for (const template of HOSPITAL_NAME_TEMPLATES) {
      const name = `${c.city} ${template}`;
      const payload = {
        name,
        phone: `0${String(Math.floor(10000000 + Math.random()*89999999))}`,
        address: `${template} Road`,
        city: c.city,
        pincode: c.pincode,
        state: c.state,
        latitude: jitter(c.lat),
        longitude: jitter(c.lng),
        beds: 40 + Math.floor(Math.random() * 200),
        rating: (3.8 + Math.random() * 1.1).toFixed(1),
        specialties: [SPECIALITIES[Math.floor(Math.random()*SPECIALITIES.length)], SPECIALITIES[Math.floor(Math.random()*SPECIALITIES.length)]],
        emergency: Math.random() > 0.4,
      };
      const { data, error } = await db.from("hospitals").insert(payload).select().single();
      if (error) { console.error(`  ❌ hospital ${name}: ${error.message}`); continue; }
      hospitalRows.push(data);
      console.log(`  ✅ hospital: ${name}`);
    }
  }

  // ---- Doctors: 5 per city, one per speciality rotating ----
  const hash = await bcrypt.hash(SHARED_DOCTOR_PASSWORD, 10);
  let docCounter = 15; // continue after DOC001-DOC014 from seed-doctors.js
  let created = 0;

  for (const c of CITIES) {
    const cityHospitals = hospitalRows.filter(h => h.city === c.city);
    for (let i = 0; i < 5; i++) {
      const speciality = SPECIALITIES[(i) % SPECIALITIES.length];
      const first = FIRST_NAMES[Math.floor(Math.random()*FIRST_NAMES.length)];
      const last = LAST_NAMES[Math.floor(Math.random()*LAST_NAMES.length)];
      const name = `Dr. ${first} ${last}`;
      const loginId = `DOC${String(docCounter++).padStart(3, "0")}`;
      const email = `${first}.${last}.${loginId}@example.com`.toLowerCase();
      const experience = 3 + Math.floor(Math.random() * 28);
      const fee = [300, 400, 500, 600, 700, 800, 1000][Math.floor(Math.random()*7)];

      const { data: userRow, error: userErr } = await db
        .from("users")
        .insert({ login_id: loginId, password: hash, role: "doctor", name, email })
        .select().single();
      if (userErr) { console.error(`  ❌ ${loginId}: ${userErr.message}`); continue; }

      const hospital = cityHospitals[i % cityHospitals.length];
      const bio = `${experience} years of experience practicing ${speciality} in ${c.city}.`;

      const { error: docErr } = await db.from("doctors").insert({
        user_id: userRow.id,
        hospital_id: hospital ? hospital.id : null,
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
      console.log(`  ✅ ${loginId} — ${name} (${speciality}, ${c.city})`);
    }
  }

  console.log(`\nDone. ${hospitalRows.length} hospitals, ${created} doctors created.`);
  console.log(`All seeded doctors share password: "${SHARED_DOCTOR_PASSWORD}"`);
  console.log(`\n⚠️  Reminder: this is SYNTHETIC demo data — names, hospitals, and details are fabricated for testing, not real people or real hospitals.`);
}

run().catch(err => {
  console.error("Seed failed:", err);
  process.exit(1);
});
