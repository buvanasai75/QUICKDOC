// Seeds exactly ONE synthetic doctor for EVERY hospital in your hospitals
// table (all 30,273, not just the 300-hospital sample from
// seed-more-doctors.js). Each doctor's speciality is chosen with the SAME
// classifier used everywhere else in this project (hospital-specialty-map.js)
// — a surgical clinic gets a General Surgeon/Orthopedic, a homeopathy
// hospital gets a Homoeopath, never the other way round.
//
// Login IDs use prefix DOC + a 6-digit number (DOC000001, DOC000002, ...) to
// match your existing DOC-style doctor IDs, while still being length-
// distinguishable from:
//   - DOC001-DOC014   (the 14 real Practo doctors, seed-doctors.js — 3 digits)
//   - DOC0100-DOC0699 (the 300-hospital sample, seed-more-doctors.js — 4 digits)
//
// RESUMABLE: login IDs are deterministic (hospital #1 -> DOC000001, #2 ->
// DOC000002, ...), so if this script is interrupted, just run it again —
// already-created rows fail on the unique constraint and are skipped
// automatically, no duplicates.
//
// Run:
//   node seed-doctors-all-hospitals.js
// Resume from a specific hospital index (0-based) if you know roughly
// where it stopped, to skip re-attempting already-done ones:
//   node seed-doctors-all-hospitals.js --start=12000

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

const BATCH_SIZE = 500;
const SHARED_PASSWORD = "doctor123";
const startArg = process.argv.find(a => a.startsWith("--start="));
const START_INDEX = startArg ? parseInt(startArg.split("=")[1], 10) : 0;

const FIRST_NAMES = ["Aditi","Rohan","Priya","Karan","Neha","Arjun","Sneha","Vikram","Pooja","Amit","Divya","Rahul","Kavya","Suresh","Meera","Anil","Shreya","Manoj","Ritu","Sandeep","Farhan","Iqbal","Nisha","Vivek","Sunita"];
const LAST_NAMES = ["Sharma","Verma","Iyer","Nair","Reddy","Gupta","Mehta","Joshi","Rao","Kapoor","Bose","Chatterjee","Naidu","Pillai","Desai","Khan","Chowdhury","Menon"];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function loginIdFor(index) { return "DOC" + String(index + 1).padStart(6, "0"); }

async function fetchAllHospitals() {
  let rows = [], from = 0;
  const PAGE = 1000;
  while (true) {
    const { data, error } = await db.from("hospitals").select("id, name, city, specialties").range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows = rows.concat(data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return rows;
}

async function run() {
  console.log("Fetching all hospitals...");
  const hospitals = await fetchAllHospitals();
  console.log(`${hospitals.length} hospitals found. Seeding 1 doctor each, starting at index ${START_INDEX}...\n`);

  const hash = await bcrypt.hash(SHARED_PASSWORD, 10);
  let created = 0, skippedExisting = 0, failed = 0;

  for (let i = START_INDEX; i < hospitals.length; i += BATCH_SIZE) {
    const batch = hospitals.slice(i, i + BATCH_SIZE);

    const userRows = batch.map((hospital, j) => {
      const idx = i + j;
      const first = pick(FIRST_NAMES), last = pick(LAST_NAMES);
      const loginId = loginIdFor(idx);
      return {
        loginId,
        hospital,
        speciality: pickSpeciality(hospital.name, hospital.specialties),
        user: {
          login_id: loginId,
          password: hash,
          role: "doctor",
          name: `Dr. ${first} ${last}`,
          email: `${first}.${last}.${loginId}@example.com`.toLowerCase(),
        },
      };
    });

    const { data: insertedUsers, error: userErr } = await db
      .from("users")
      .insert(userRows.map(r => r.user))
      .select("id, login_id");

    if (userErr) {
      // whole batch failed at the users step (e.g. all already exist from a
      // previous interrupted run) — fall back to inserting one at a time so
      // we don't lose the rest of the batch to one bad/duplicate row
      for (const r of userRows) {
        const { data: u, error: singleErr } = await db.from("users").insert(r.user).select("id").maybeSingle();
        if (singleErr) {
          if (singleErr.message.includes("duplicate key")) { skippedExisting++; continue; }
          console.error(`  ❌ ${r.loginId} (user): ${singleErr.message}`);
          failed++; continue;
        }
        const { error: docErr } = await db.from("doctors").insert({
          user_id: u.id,
          hospital_id: r.hospital.id,
          specialization: r.speciality,
          qualification: QUALIFICATIONS[r.speciality],
          experience_years: 2 + Math.floor(Math.random() * 30),
          consultation_fee: [200,300,400,500,600,800,1000][Math.floor(Math.random()*7)],
          bio: `Practicing ${r.speciality} in ${r.hospital.city || "the area"}.`,
          available_days: ["Mon","Tue","Wed","Thu","Fri"],
          available_from: "10:00 AM",
          available_to: "06:00 PM",
        });
        if (docErr) { console.error(`  ❌ ${r.loginId} (doctor row): ${docErr.message}`); failed++; continue; }
        created++;
      }
    } else {
      const idByLogin = new Map(insertedUsers.map(u => [u.login_id, u.id]));
      const doctorRows = userRows
        .filter(r => idByLogin.has(r.user.login_id))
        .map(r => ({
          user_id: idByLogin.get(r.user.login_id),
          hospital_id: r.hospital.id,
          specialization: r.speciality,
          qualification: QUALIFICATIONS[r.speciality],
          experience_years: 2 + Math.floor(Math.random() * 30),
          consultation_fee: [200,300,400,500,600,800,1000][Math.floor(Math.random()*7)],
          bio: `Practicing ${r.speciality} in ${r.hospital.city || "the area"}.`,
          available_days: ["Mon","Tue","Wed","Thu","Fri"],
          available_from: "10:00 AM",
          available_to: "06:00 PM",
        }));

      const { error: docBatchErr } = await db.from("doctors").insert(doctorRows);
      if (docBatchErr) {
        console.error(`  ❌ batch ${i}-${i + batch.length} (doctors): ${docBatchErr.message}`);
        failed += doctorRows.length;
      } else {
        created += doctorRows.length;
      }
    }

    console.log(`  progress: ${Math.min(i + BATCH_SIZE, hospitals.length)}/${hospitals.length} hospitals processed (${created} created, ${skippedExisting} already existed, ${failed} failed)`);
  }

  console.log(`\nDone. ${created} doctors created, ${skippedExisting} skipped (already existed from a prior run), ${failed} failed.`);
  console.log(`All share password: "${SHARED_PASSWORD}"`);
  console.log(`Next: node seed-labtechs-all-hospitals.js`);
}

run().catch(err => {
  console.error("Seed failed:", err);
  process.exit(1);
});
