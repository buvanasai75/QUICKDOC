// One-off: inserts ONLY hospitals_import.json rows 11000-11500 (0-indexed),
// the single batch that failed out of import-hospitals.js's run (the rest —
// 29,773 hospitals — already inserted fine). Run this instead of re-running
// import-hospitals.js, which would duplicate everything that already
// succeeded.
//
// Run:
//   node insert-missing-batch.js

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
const START = 11000;
const END = 11500;

async function run() {
  const hospitals = JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));
  const batch = hospitals.slice(START, END);
  console.log(`Inserting rows ${START}-${END} (${batch.length} hospitals)...`);

  const { error } = await db.from("hospitals").insert(batch);
  if (error) {
    console.error(`❌ Still failing: ${error.message}`);
    console.error(`If this still mentions "integer", the phone column type fix hasn't taken effect yet — check it in Supabase before retrying.`);
    process.exit(1);
  }
  console.log(`✅ ${batch.length} hospitals inserted. Missing batch is now in.`);
}

run().catch(err => {
  console.error("Failed:", err);
  process.exit(1);
});
