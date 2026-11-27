// Seeds 14 doctors from the practo repo (https://github.com/chiranjeev-thapliyal/practo)
// into your REAL relational schema:
//   1. Creates a "users" row for each doctor (role = 'doctor')
//   2. Creates a matching "doctors" row (user_id, hospital_id, specialization, etc.)
//      linked to the hospitals you already seeded via hospitals_seed_data.sql
//
// Run AFTER hospitals_seed_data.sql and recreate_doctors_table.sql have succeeded:
//   node seed-doctors.js
//
// All seeded doctor accounts share the password below — login_ids are
// printed at the end so you can log in and test.

require("dotenv").config();
const bcrypt = require("bcryptjs");
const { createClient } = require("@supabase/supabase-js");

const { SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌ Missing SUPABASE_URL or SUPABASE_KEY in .env");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

const SHARED_PASSWORD = "doctor123"; // change after seeding if you want

// name, speciality, experience(yrs), charges(fee), ratings(%), stories(#reviews),
// primaryHospitalName — matched against the "hospitals" table by name (ILIKE)
const doctors = [
  { name: "Dr. Sourabh Nagpal",        speciality: "Dentist",                    experience: 16, charges: 500,  ratings: 99,  stories: 603, hospital: "Matrix Dental & Skin Lounge" },
  { name: "Dr. Varun Raj Kumar",       speciality: "Dentist",                    experience: 12, charges: 1000, ratings: 100, stories: 10,  hospital: "Matrix Dental & Skin Lounge" },
  { name: "Dr. Neha Khandelwal",       speciality: "Gynecologist/Obstetrician",  experience: 16, charges: 1100, ratings: 99,  stories: 314, hospital: "Sama Hospital" },
  { name: "Dr. Meeka Gulati",          speciality: "Dentist",                    experience: 14, charges: 500,  ratings: 97,  stories: 99,  hospital: "Alps Dental Care" },
  { name: "Dr. Ankit Jain",            speciality: "Dentist",                    experience: 9,  charges: 300,  ratings: 100, stories: 66,  hospital: "Alps Dental Care" },
  { name: "Dr. Ruchi Gupta",           speciality: "Dentist",                    experience: 14, charges: 300,  ratings: 96,  stories: 43,  hospital: "Alps Dental Care" },
  { name: "Dr. Pratibha Gupta",        speciality: "Gynecologist/Obstetrician",  experience: 20, charges: 500,  ratings: 95,  stories: 321, hospital: "Angel Mother Child Clinic" },
  { name: "Dr. Kalpana Agarwal",       speciality: "Gynecologist/Obstetrician",  experience: 18, charges: 500,  ratings: 90,  stories: 259, hospital: "Angel Mother Child Clinic" },
  { name: "Dr. Sristhi Agarwal",       speciality: "Gynecologist/Obstetrician",  experience: 16, charges: 700,  ratings: 97,  stories: 42,  hospital: "Agarwal Clinic" },
  { name: "Dr. Mayur Dass",            speciality: "Gynecologist/Obstetrician",  experience: 18, charges: 500,  ratings: 99,  stories: 114, hospital: "Agarwal Clinic" },
  { name: "Dr. Ankita Balakrishna",    speciality: "Gynecologist/Obstetrician",  experience: 21, charges: 600,  ratings: 94,  stories: 73,  hospital: "Agarwal Clinic" },
  { name: "Dr. Deepak V Rao",          speciality: "Gynecologist/Obstetrician",  experience: 30, charges: 700,  ratings: 97,  stories: 20,  hospital: "Agarwal Clinic" },
  { name: "Dr. Janani V Manoharan",    speciality: "Gynecologist/Obstetrician",  experience: 14, charges: 700,  ratings: 97,  stories: 63,  hospital: "Agarwal Clinic" },
  { name: "Dr. Bhargavi Reddy",        speciality: "Gynecologist/Obstetrician",  experience: 31, charges: 150,  ratings: 92,  stories: 200, hospital: "Agarwal Clinic" },
];

const QUALIFICATIONS = {
  "Dentist": "BDS, MDS",
  "Gynecologist/Obstetrician": "MBBS, MD (Obstetrics & Gynaecology)",
};

function slugEmail(name, i) {
  return name.toLowerCase().replace(/^dr\.?\s*/, "").replace(/[^a-z\s]/g, "").trim().replace(/\s+/g, ".") + `${i}@example.com`;
}

async function run() {
  const hash = await bcrypt.hash(SHARED_PASSWORD, 10);
  const created = [];

  for (let i = 0; i < doctors.length; i++) {
    const d = doctors[i];
    const loginId = `DOC${String(i + 1).padStart(3, "0")}`;
    const email = slugEmail(d.name, i + 1);

    // 1. Create the user account (or reuse it if it already exists from a prior run)
    let { data: userRow, error: userErr } = await db
      .from("users")
      .insert({ login_id: loginId, password: hash, role: "doctor", name: d.name, email })
      .select()
      .single();

    if (userErr && userErr.message.includes("duplicate key")) {
      const { data: existingUser, error: fetchErr } = await db
        .from("users")
        .select()
        .eq("login_id", loginId)
        .single();
      if (fetchErr) {
        console.error(`  ❌ ${d.name}: could not fetch existing user — ${fetchErr.message}`);
        continue;
      }
      userRow = existingUser;
    } else if (userErr) {
      console.error(`  ❌ ${d.name}: user insert failed — ${userErr.message}`);
      continue;
    }

    // Skip if a doctors row already exists for this user (from a prior run)
    const { data: existingDoctor } = await db
      .from("doctors")
      .select("id")
      .eq("user_id", userRow.id)
      .maybeSingle();

    if (existingDoctor) {
      created.push({ loginId, name: d.name });
      console.log(`  ↷  ${loginId} — ${d.name} (already exists, skipped)`);
      continue;
    }

    // 2. Find the matching hospital
    const { data: hospitalRow } = await db
      .from("hospitals")
      .select("id")
      .ilike("name", d.hospital)
      .limit(1)
      .maybeSingle();

    if (!hospitalRow) {
      console.warn(`  ⚠️  ${d.name}: no hospital match for "${d.hospital}" — doctor created without hospital_id`);
    }

    // 3. Create the doctors row
    const bio = `${d.experience} years of experience. ${d.stories} patient reviews with a ${d.ratings}% satisfaction rating.`;

    const { error: docErr } = await db.from("doctors").insert({
      user_id: userRow.id,
      hospital_id: hospitalRow ? hospitalRow.id : null,
      specialization: d.speciality,
      qualification: QUALIFICATIONS[d.speciality] || "",
      experience_years: d.experience,
      consultation_fee: d.charges,
      bio,
      available_days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
      available_from: "11:00 AM",
      available_to: "05:30 PM",
    });

    if (docErr) {
      console.error(`  ❌ ${d.name}: doctors insert failed — ${docErr.message}`);
      continue;
    }

    created.push({ loginId, name: d.name });
    console.log(`  ✅ ${loginId} — ${d.name}`);
  }

  console.log(`\nDone. ${created.length}/${doctors.length} doctors created.`);
  console.log(`All share the password: "${SHARED_PASSWORD}"`);
  console.log(`Login IDs: ${created.map(c => c.loginId).join(", ")}`);
}

run().catch(err => {
  console.error("Seed failed:", err);
  process.exit(1);
});
