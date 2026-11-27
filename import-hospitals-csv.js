// ================================================================
// import-hospitals-csv.js
//
// Reads hospital_directory.csv and upserts every row into the
// hospitals table, preserving coordinates, beds, phone, address,
// emergency flag and discipline type.
//
// Run FIRST, before seed-linked-doctors-labtechs.js
//
//   node import-hospitals-csv.js
//   node import-hospitals-csv.js --file=./hospital_directory.csv
//   node import-hospitals-csv.js --limit=500   (import first 500 for testing)
// ================================================================

require("dotenv").config();
const fs   = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");

const { SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌  Missing SUPABASE_URL or SUPABASE_KEY in .env");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

// ── CLI args ──────────────────────────────────────────────────────
const fileArg  = process.argv.find(a => a.startsWith("--file="));
const limitArg = process.argv.find(a => a.startsWith("--limit="));
const CSV_FILE = fileArg  ? fileArg.split("=")[1]  : path.join(__dirname, "hospital_directory.csv");
const LIMIT    = limitArg ? parseInt(limitArg.split("=")[1], 10) : Infinity;
const BATCH    = 300;   // rows per Supabase upsert call

// ── Tiny CSV parser (handles quoted fields with commas inside) ────
function parseCSV(text) {
  const lines  = text.split(/\r?\n/);
  const header = splitLine(lines[0]);
  const rows   = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = splitLine(line);
    if (cols.length < header.length) continue;
    const obj = {};
    header.forEach((h, idx) => { obj[h.replace(/^"|"$/g, "")] = clean(cols[idx]); });
    rows.push(obj);
  }
  return rows;
}

function splitLine(line) {
  const result = [];
  let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { inQ = !inQ; }
    else if (ch === "," && !inQ) { result.push(cur); cur = ""; }
    else cur += ch;
  }
  result.push(cur);
  return result;
}

function clean(v) {
  const s = String(v ?? "").trim().replace(/^"|"$/g, "").trim();
  return (s === "0" || s === "null" || s === "NULL") ? "" : s;
}

// ── Discipline classifier (must match hospital-specialty-map.js) ──
function disciplineLabel(disc) {
  const d = disc.toLowerCase();
  if (/homoeo|homeo/.test(d))       return "Homeopathy";
  if (/ayurved/.test(d))            return "Ayurveda";
  if (/siddha/.test(d))             return "Siddha";
  if (/unani/.test(d))              return "Unani";
  if (/naturopath/.test(d))         return "Naturopathy";
  return "Allopathic";
}

// ── Row → hospitals table record ─────────────────────────────────
function toHospitalRow(r) {
  // coordinates
  let latitude = null, longitude = null;
  const coords = r["Location_Coordinates"] || "";
  if (coords.includes(",")) {
    const [latS, lonS] = coords.split(",");
    const la = parseFloat(latS), lo = parseFloat(lonS);
    if (!isNaN(la) && !isNaN(lo)) { latitude = la; longitude = lo; }
  }

  // beds
  const bedsRaw = r["Total_Num_Beds"] || "";
  const beds    = /^\d+$/.test(bedsRaw) ? parseInt(bedsRaw, 10) : 0;

  // emergency
  const emRaw   = (r["Emergency_Services"] || "").toLowerCase();
  const emergency = emRaw.includes("24");

  // specialties array (may be empty)
  const specRaw = r["Specialties"] || "";
  const specialties = specRaw
    ? specRaw.split(",").map(s => s.trim()).filter(Boolean).slice(0, 8)
    : [];

  // phone — prefer Telephone, fallback Mobile_Number
  const phone = r["Telephone"] || r["Mobile_Number"] || "";

  // discipline
  const disc = r["Discipline_Systems_of_Medicine"] || "";
  const discipline = disciplineLabel(disc);

  return {
    name:       r["Hospital_Name"] || "Unknown Hospital",
    phone:      phone.slice(0, 20),
    address:    (r["Address_Original_First_Line"] || r["Location"] || "").slice(0, 400),
    city:       r["District"]  || r["Town"] || "",
    pincode:    (r["Pincode"] || "").slice(0, 10),
    state:      r["State"] || "",
    latitude,
    longitude,
    beds,
    specialties,
    emergency,
    discipline,
  };
}

// ── Main ──────────────────────────────────────────────────────────
async function run() {
  if (!fs.existsSync(CSV_FILE)) {
    console.error(`❌  CSV not found: ${CSV_FILE}`);
    console.error(`    Put hospital_directory.csv in the same folder as this script,`);
    console.error(`    or pass --file=<path>`);
    process.exit(1);
  }

  console.log(`📂  Reading ${CSV_FILE} …`);
  const text = fs.readFileSync(CSV_FILE, "utf8");
  let rows   = parseCSV(text);
  console.log(`    ${rows.length.toLocaleString()} rows parsed from CSV`);

  if (LIMIT < Infinity) {
    rows = rows.slice(0, LIMIT);
    console.log(`    ⚙️  --limit=${LIMIT} applied — using first ${rows.length} rows`);
  }

  const records = rows.map(toHospitalRow).filter(r => r.name && r.name !== "Unknown Hospital");
  console.log(`    ${records.length.toLocaleString()} valid hospital records ready\n`);

  let inserted = 0, failed = 0;

  for (let i = 0; i < records.length; i += BATCH) {
    const batch = records.slice(i, i + BATCH);
    const { error } = await db
      .from("hospitals")
      .upsert(batch, { onConflict: "name,state" })   // skip duplicates on name+state
      .select("id");

    if (error) {
      // fall back to one-by-one so one bad row doesn't drop the whole batch
      for (const row of batch) {
        const { error: e2 } = await db.from("hospitals").upsert(row, { onConflict: "name,state" });
        if (e2) {
          if (!e2.message.includes("duplicate")) {
            console.error(`  ❌  "${row.name}" (${row.state}): ${e2.message}`);
            failed++;
          }
        } else {
          inserted++;
        }
      }
    } else {
      inserted += batch.length;
    }

    const done = Math.min(i + BATCH, records.length);
    process.stdout.write(`\r  ⏳  ${done.toLocaleString()} / ${records.length.toLocaleString()}  (${inserted} saved, ${failed} failed)`);
  }

  console.log(`\n\n✅  Done.`);
  console.log(`    ${inserted.toLocaleString()} hospitals imported`);
  console.log(`    ${failed} failed`);
  console.log(`\n👉  Next step: node seed-linked-doctors-labtechs.js`);
}

run().catch(err => { console.error("Fatal:", err.message); process.exit(1); });
