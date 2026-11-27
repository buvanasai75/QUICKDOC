// One-time fix for doctors that were already seeded with a RANDOM speciality
// unrelated to their hospital (e.g. a Homoeopath doctor attached to a
// surgical hospital). Re-classifies each synthetic doctor's speciality to
// match their hospital's actual type, using the same logic as the (already
// fixed) seed-more-doctors.js.
//
// SAFE BY DEFAULT: only touches doctors created by seed-more-doctors.js
// (their login_id looks like DOC0100, DOC0101, ... — 7 characters). The 14
// real doctors from seed-doctors.js (DOC001..DOC014, 6 characters, matched
// to their hospital by name already) are left untouched.
//
// Dry-run first so you can see what would change before writing anything:
//   node fix-doctor-specialities.js --dry-run
// Then actually apply it:
//   node fix-doctor-specialities.js

require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const { classifyHospital, QUALIFICATIONS } = require("./hospital-specialty-map");

const { SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌ Missing SUPABASE_URL or SUPABASE_KEY in .env");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

const DRY_RUN = process.argv.includes("--dry-run");
const SYNTHETIC_LOGIN_ID = /^DOC\d{4}$/; // DOC0100+, from seed-more-doctors.js

async function run() {
  console.log(`Fetching doctors + hospitals + users${DRY_RUN ? " (dry run — no writes)" : ""}...`);

  const { data: doctors, error } = await db
    .from("doctors")
    .select("id, specialization, hospital_id, users(login_id, name), hospitals(name, specialties)");

  if (error) { console.error("Could not fetch doctors:", error.message); process.exit(1); }

  const synthetic = (doctors || []).filter(d => d.users && SYNTHETIC_LOGIN_ID.test(d.users.login_id));
  console.log(`Found ${doctors.length} doctors total, ${synthetic.length} synthetic (seed-more-doctors.js) doctors to check.\n`);

  let mismatched = 0, fixed = 0, skippedNoHospital = 0;

  for (const d of synthetic) {
    if (!d.hospitals) { skippedNoHospital++; continue; }

    const allowed = classifyHospital(d.hospitals.name, d.hospitals.specialties);
    if (allowed.includes(d.specialization)) continue; // already a sensible fit

    mismatched++;
    const newSpeciality = allowed[Math.floor(Math.random() * allowed.length)];
    console.log(`  ${d.users.name} (${d.users.login_id}) @ "${d.hospitals.name}": ${d.specialization} -> ${newSpeciality}`);

    if (!DRY_RUN) {
      const { error: updErr } = await db
        .from("doctors")
        .update({ specialization: newSpeciality, qualification: QUALIFICATIONS[newSpeciality] })
        .eq("id", d.id);
      if (updErr) { console.error(`    ❌ update failed: ${updErr.message}`); continue; }
      fixed++;
    }
  }

  console.log(`\n${mismatched} mismatched doctor/hospital pairs found${skippedNoHospital ? `, ${skippedNoHospital} skipped (no hospital linked)` : ""}.`);
  if (DRY_RUN) {
    console.log("Dry run only — nothing was written. Re-run without --dry-run to apply these changes.");
  } else {
    console.log(`${fixed} doctors updated.`);
  }
}

run().catch(err => {
  console.error("Fix failed:", err);
  process.exit(1);
});
