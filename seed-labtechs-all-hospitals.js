// Seeds exactly ONE lab technician for EVERY hospital in your hospitals
// table, dedicated (doctor_id) to that hospital's doctor from
// seed-doctors-all-hospitals.js (the DRHxxxxxx-login-id ones). Run that
// script FIRST.
//
// Login IDs use prefix LABHxxxxxx, distinct from the admin panel's manually
// created LAB001-style accounts (/api/admin/register-lab in server.js).
//
// Links each lab tech to the doctor created by seed-doctors-all-hospitals.js
// at the same hospital — those doctors use DOC + 6 digits (DOC000001...),
// distinguishable by length alone from DOC001-DOC014 (3 digits) and
// DOC0100-DOC0699 (4 digits).
//
// RESUMABLE the same way as seed-doctors-all-hospitals.js — deterministic
// login IDs, safe to re-run after an interruption.
//
// Run:
//   node seed-labtechs-all-hospitals.js
//   node seed-labtechs-all-hospitals.js --start=12000

require("dotenv").config();
const bcrypt = require("bcryptjs");
const { createClient } = require("@supabase/supabase-js");

const { SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌ Missing SUPABASE_URL or SUPABASE_KEY in .env");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

const BATCH_SIZE = 500;
const SHARED_PASSWORD = "labtech123";
const startArg = process.argv.find(a => a.startsWith("--start="));
const START_INDEX = startArg ? parseInt(startArg.split("=")[1], 10) : 0;

const FIRST_NAMES = ["Ananya","Rakesh","Deepa","Sanjay","Kiran","Vishal","Swati","Manish","Latha","Ravi","Preeti","Gaurav","Anjali","Tarun","Bhavna","Nikhil","Padma","Yusuf","Radha","Om"];
const LAST_NAMES = ["Patel","Singh","Kulkarni","Das","Bhat","Shetty","Agarwal","Malhotra","Pandey","Thakur","Krishnan","Bhatia","Chauhan","Rana","Sinha"];
const LAB_SPECIALIZATIONS = ["Pathology", "Radiology", "Phlebotomy"];
const QUALIFICATIONS = { "Pathology": "DMLT, BSc MLT", "Radiology": "DMLT, BSc Radiology", "Phlebotomy": "Certified Phlebotomy Technician" };

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function loginIdFor(index) { return "LABH" + String(index + 1).padStart(6, "0"); }

async function fetchAll(table, select, filter) {
  let rows = [], from = 0;
  const PAGE = 1000;
  while (true) {
    let q = db.from(table).select(select).range(from, from + PAGE - 1);
    if (filter) q = filter(q);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    rows = rows.concat(data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return rows;
}

async function run() {
  console.log("Fetching hospitals...");
  const hospitals = await fetchAll("hospitals", "id, city");

  console.log("Fetching this dataset's doctors (DOC + 6-digit logins) to link each lab tech to its hospital's doctor...");
  const doctors = await fetchAll("doctors", "id, hospital_id, users!inner(login_id)", q => q.like("users.login_id", "DOC______"));
  const doctorIdByHospital = new Map(doctors.map(d => [d.hospital_id, d.id]));

  console.log(`${hospitals.length} hospitals found. Seeding 1 lab tech each, starting at index ${START_INDEX}...\n`);

  const hash = await bcrypt.hash(SHARED_PASSWORD, 10);
  let created = 0, skippedExisting = 0, failed = 0;

  for (let i = START_INDEX; i < hospitals.length; i += BATCH_SIZE) {
    const batch = hospitals.slice(i, i + BATCH_SIZE);

    const rows = batch.map((hospital, j) => {
      const idx = i + j;
      const first = pick(FIRST_NAMES), last = pick(LAST_NAMES);
      const loginId = loginIdFor(idx);
      const spec = pick(LAB_SPECIALIZATIONS);
      return {
        loginId,
        hospital,
        spec,
        user: {
          login_id: loginId,
          password: hash,
          role: "lab",
          name: `${first} ${last}`,
          email: `${first}.${last}.${loginId}@example.com`.toLowerCase(),
        },
      };
    });

    const { data: insertedUsers, error: userErr } = await db
      .from("users")
      .insert(rows.map(r => r.user))
      .select("id, login_id");

    if (userErr) {
      for (const r of rows) {
        const { data: u, error: singleErr } = await db.from("users").insert(r.user).select("id").maybeSingle();
        if (singleErr) {
          if (singleErr.message.includes("duplicate key")) { skippedExisting++; continue; }
          console.error(`  ❌ ${r.loginId} (user): ${singleErr.message}`);
          failed++; continue;
        }
        const { error: labErr } = await db.from("lab_techs").insert({
          user_id: u.id,
          hospital_id: r.hospital.id,
          doctor_id: doctorIdByHospital.get(r.hospital.id) || null,
          specialization: r.spec,
          qualification: QUALIFICATIONS[r.spec],
          experience_years: 1 + Math.floor(Math.random() * 20),
          bio: `${r.spec} technician in ${r.hospital.city || "the area"}.`,
          available_days: ["Mon","Tue","Wed","Thu","Fri"],
          available_from: "09:00 AM",
          available_to: "06:00 PM",
          is_verified: true,
        });
        if (labErr) { console.error(`  ❌ ${r.loginId} (lab_techs row): ${labErr.message}`); failed++; continue; }
        created++;
      }
    } else {
      const idByLogin = new Map(insertedUsers.map(u => [u.login_id, u.id]));
      const labRows = rows
        .filter(r => idByLogin.has(r.user.login_id))
        .map(r => ({
          user_id: idByLogin.get(r.user.login_id),
          hospital_id: r.hospital.id,
          doctor_id: doctorIdByHospital.get(r.hospital.id) || null,
          specialization: r.spec,
          qualification: QUALIFICATIONS[r.spec],
          experience_years: 1 + Math.floor(Math.random() * 20),
          bio: `${r.spec} technician in ${r.hospital.city || "the area"}.`,
          available_days: ["Mon","Tue","Wed","Thu","Fri"],
          available_from: "09:00 AM",
          available_to: "06:00 PM",
          is_verified: true,
        }));

      const { error: labBatchErr } = await db.from("lab_techs").insert(labRows);
      if (labBatchErr) {
        console.error(`  ❌ batch ${i}-${i + batch.length} (lab_techs): ${labBatchErr.message}`);
        failed += labRows.length;
      } else {
        created += labRows.length;
      }
    }

    console.log(`  progress: ${Math.min(i + BATCH_SIZE, hospitals.length)}/${hospitals.length} hospitals processed (${created} created, ${skippedExisting} already existed, ${failed} failed)`);
  }

  console.log(`\nDone. ${created} lab techs created, ${skippedExisting} skipped (already existed), ${failed} failed.`);
  console.log(`All share password: "${SHARED_PASSWORD}"`);
}

run().catch(err => {
  console.error("Seed failed:", err);
  process.exit(1);
});
