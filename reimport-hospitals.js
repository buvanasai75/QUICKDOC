// Replaces every row in the `hospitals` table with the fuller government
// directory data (hospitals_import.json, converted from hospital_directory.csv
// — 30,273 hospitals vs the previous 10,843).
//
// WHY THIS SCRIPT (not a plain delete + import-hospitals.js run):
// doctors.hospital_id and appointments.hospital_id both reference
// hospitals(id) ON DELETE SET NULL. A plain delete-and-reinsert would
// silently strip the hospital off every doctor and every appointment —
// including the ones fix-doctor-specialities.js already corrected.
//
// This script instead:
//   1. Captures each doctor's and appointment's CURRENT hospital name+city
//      before touching anything.
//   2. Deletes all rows from hospitals and inserts the new dataset.
//   3. Re-links every doctor/appointment to the new hospital row that
//      matches on (name, city) — falling back to name-only if no
//      city match exists. Anything with no match at all is left
//      unlinked (hospital_id = null), same as it would've been anyway.
//
// ALWAYS dry-run first — it reports match/no-match counts without writing
// anything:
//   node reimport-hospitals.js --dry-run
// Then apply for real:
//   node reimport-hospitals.js --confirm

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
const DRY_RUN = process.argv.includes("--dry-run");
const CONFIRM = process.argv.includes("--confirm");

const key = (name, city) => `${(name || "").trim().toLowerCase()}|${(city || "").trim().toLowerCase()}`;
const nameKey = (name) => (name || "").trim().toLowerCase();

async function fetchAll(table, select) {
  let rows = [], from = 0;
  const PAGE = 1000;
  while (true) {
    const { data, error } = await db.from(table).select(select).range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows = rows.concat(data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return rows;
}

async function run() {
  if (!DRY_RUN && !CONFIRM) {
    console.error("❌ Refusing to run without --dry-run or --confirm. This deletes your entire hospitals table.");
    process.exit(1);
  }
  if (!fs.existsSync(DATA_PATH)) {
    console.error(`❌ ${DATA_PATH} not found. Run convert-hospital-directory.py first.`);
    process.exit(1);
  }
  const newHospitals = JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));

  // ---------- 1. capture old links, BEFORE anything changes ----------
  console.log("Capturing current doctor/appointment hospital links...");
  const oldHospitals = await fetchAll("hospitals", "id, name, city");
  const oldById = new Map(oldHospitals.map(h => [h.id, h]));

  const doctors = await fetchAll("doctors", "id, hospital_id");
  const appointments = await fetchAll("appointments", "id, hospital_id");

  const doctorOld = doctors
    .filter(d => d.hospital_id && oldById.has(d.hospital_id))
    .map(d => ({ id: d.id, old: oldById.get(d.hospital_id) }));
  const apptOld = appointments
    .filter(a => a.hospital_id && oldById.has(a.hospital_id))
    .map(a => ({ id: a.id, old: oldById.get(a.hospital_id) }));

  console.log(`  ${doctors.length} doctors (${doctorOld.length} currently linked to a hospital)`);
  console.log(`  ${appointments.length} appointments (${apptOld.length} currently linked to a hospital)`);
  console.log(`  ${oldHospitals.length} hospitals currently in the table -> will be replaced with ${newHospitals.length}\n`);

  if (DRY_RUN) {
    console.log("Dry run — stopping here (no deletes, no inserts). Re-run with --confirm to apply.");
    return;
  }

  // ---------- 2. replace hospitals ----------
  console.log("Deleting existing hospitals...");
  const { error: delErr } = await db.from("hospitals").delete().not("id", "is", null);
  if (delErr) { console.error("❌ delete failed:", delErr.message); process.exit(1); }

  console.log(`Inserting ${newHospitals.length} hospitals in batches of ${BATCH_SIZE}...`);
  let inserted = 0;
  for (let i = 0; i < newHospitals.length; i += BATCH_SIZE) {
    const batch = newHospitals.slice(i, i + BATCH_SIZE);
    const { error } = await db.from("hospitals").insert(batch);
    if (error) { console.error(`  ❌ batch ${i}-${i + batch.length}: ${error.message}`); continue; }
    inserted += batch.length;
    console.log(`  ✅ ${inserted}/${newHospitals.length} inserted`);
  }

  // ---------- 3. re-link doctors + appointments ----------
  console.log("\nBuilding new hospital lookup for re-linking...");
  const freshHospitals = await fetchAll("hospitals", "id, name, city");
  const byNameCity = new Map();
  const byNameOnly = new Map();
  for (const h of freshHospitals) {
    const nc = key(h.name, h.city);
    if (!byNameCity.has(nc)) byNameCity.set(nc, h.id);
    const n = nameKey(h.name);
    if (!byNameOnly.has(n)) byNameOnly.set(n, h.id);
  }

  function resolve(old) {
    return byNameCity.get(key(old.name, old.city)) || byNameOnly.get(nameKey(old.name)) || null;
  }

  console.log("Re-linking doctors...");
  let docMatched = 0, docUnmatched = 0;
  for (const { id, old } of doctorOld) {
    const newId = resolve(old);
    if (!newId) { docUnmatched++; continue; }
    const { error } = await db.from("doctors").update({ hospital_id: newId }).eq("id", id);
    if (error) { console.error(`  ❌ doctor ${id}: ${error.message}`); continue; }
    docMatched++;
  }

  console.log("Re-linking appointments...");
  let apptMatched = 0, apptUnmatched = 0;
  for (const { id, old } of apptOld) {
    const newId = resolve(old);
    if (!newId) { apptUnmatched++; continue; }
    const { error } = await db.from("appointments").update({ hospital_id: newId }).eq("id", id);
    if (error) { console.error(`  ❌ appointment ${id}: ${error.message}`); continue; }
    apptMatched++;
  }

  console.log(`\nDone.`);
  console.log(`Hospitals: ${inserted} inserted.`);
  console.log(`Doctors re-linked: ${docMatched}, left unlinked (no matching hospital found): ${docUnmatched}.`);
  console.log(`Appointments re-linked: ${apptMatched}, left unlinked: ${apptUnmatched}.`);
  console.log(`\nRecommended next step: node fix-doctor-specialities.js --dry-run`);
  console.log(`(hospital specialities/names may have changed, so re-check doctor specialities against them)`);
}

run().catch(err => {
  console.error("Reimport failed:", err);
  process.exit(1);
});
