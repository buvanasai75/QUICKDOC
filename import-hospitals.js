// Imports the real hospital directory data (hospitals_import.json — 10,843
// real Indian hospitals with real names, addresses, and coordinates,
// derived from an uploaded government-style hospital directory CSV) into
// your hospitals table, in batches.
//
// This is REAL data (unlike seed-demo-data.js, which is synthetic).
// A few notes on completeness:
//   - phone: present for ~15% of rows, null otherwise (source data mostly missing)
//   - specialties: present for ~9% of rows, empty array otherwise
//   - beds: present for very few rows, 0 otherwise
//   - rating: not in the source data at all — left out entirely (not fabricated)
//   - emergency: source column was almost entirely empty, so this is set to
//     false for every row rather than guessing
//
// Run:
//   node import-hospitals.js

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");

const { SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌ Missing SUPABASE_URL or SUPABASE_KEY in .env");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

const DATA_PATH = path.join(__dirname, "hospitals_import.json");
const BATCH_SIZE = 500;

async function run() {
  if (!fs.existsSync(DATA_PATH)) {
    console.error(`❌ ${DATA_PATH} not found — make sure hospitals_import.json is in the project folder.`);
    process.exit(1);
  }

  const hospitals = JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));
  console.log(`Importing ${hospitals.length} hospitals in batches of ${BATCH_SIZE}...`);

  let inserted = 0;
  let failed = 0;

  for (let i = 0; i < hospitals.length; i += BATCH_SIZE) {
    const batch = hospitals.slice(i, i + BATCH_SIZE);
    const { error } = await db.from("hospitals").insert(batch);

    if (error) {
      console.error(`  ❌ batch ${i}-${i + batch.length}: ${error.message}`);
      failed += batch.length;
    } else {
      inserted += batch.length;
      console.log(`  ✅ ${inserted}/${hospitals.length} inserted`);
    }
  }

  console.log(`\nDone. ${inserted} inserted, ${failed} failed.`);
}

run().catch(err => {
  console.error("Import failed:", err);
  process.exit(1);
});
