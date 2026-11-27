// ================================================================
// seed-linked-doctors-labtechs.js
//
// For EVERY hospital already in the database:
//   1. Creates 1–3 doctors whose specialisation matches the
//      hospital's discipline (Allopathic / Surgical / Ayush /
//      Homeopathy). Uses the same classifier as hospital-specialty-map.js.
//   2. Creates 1 lab technician per hospital — but ONLY for
//      Allopathic/Surgical hospitals (not Ayush/Homeopathy).
//      The lab tech is linked to:
//        • hospital_id  → the same hospital
//        • doctor_id    → one of the doctors just created at
//                         that hospital who is NOT Ayurveda/Homeopathy
//
// Login ID patterns (length-distinguishable from existing seeds):
//   Doctors  → DCS + 6 digits  e.g. DCS000001
//   Lab techs → LCS + 6 digits  e.g. LCS000001
//
// RESUMABLE — deterministic login IDs, safe to re-run after
// interruption. Already-existing rows are skipped via ON CONFLICT.
//
// Run:
//   node seed-linked-doctors-labtechs.js
//   node seed-linked-doctors-labtechs.js --start=5000
//   node seed-linked-doctors-labtechs.js --doctors-per-hospital=2
// ================================================================

require("dotenv").config();
const bcrypt = require("bcryptjs");
const { createClient } = require("@supabase/supabase-js");

// ── Config ────────────────────────────────────────────────────────
const { SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌  Missing SUPABASE_URL or SUPABASE_KEY in .env");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

const BATCH_SIZE   = 200;
const DOC_PASSWORD = "doctor123";
const LAB_PASSWORD = "labtech123";

const startArg   = process.argv.find(a => a.startsWith("--start="));
const dphArg     = process.argv.find(a => a.startsWith("--doctors-per-hospital="));
const START_IDX  = startArg ? parseInt(startArg.split("=")[1], 10) : 0;
const DOCS_PER_H = dphArg   ? parseInt(dphArg.split("=")[1],  10) : 2;  // default 2 doctors / hospital

// ── Name pools ────────────────────────────────────────────────────
const DOC_FIRST = [
  "Aditi","Rohan","Priya","Karan","Neha","Arjun","Sneha","Vikram","Pooja","Amit",
  "Divya","Rahul","Kavya","Suresh","Meera","Anil","Shreya","Manoj","Ritu","Sandeep",
  "Farhan","Nisha","Vivek","Sunita","Rajiv","Natasha","Geetha","Bharati","Durga",
  "Krishnan","Balaji","Nandini","Uma","Karthik","Ashok","Sanjay","Mohan","Kavitha",
  "Lavanya","Hemant","Padma","Naveen","Rekha","Lokesh","Vimala","Thilaga","Ezhil",
  "Chirag","Leela","Omkar","Selvam","Sahil","Aditya","Ishaan","Durai","Murugan",
  "Mangala","Rani","Mani","Kamala","Babita","Lakshmi","Ajay","Bhaskar","Ganesh",
  "Harish","Kalai","Raghu","Tanvi","Varun","Sekhar","Abhinav","Darshan","Swati"
];
const DOC_LAST = [
  "Sharma","Verma","Iyer","Nair","Reddy","Gupta","Mehta","Joshi","Rao","Kapoor",
  "Bose","Chatterjee","Naidu","Pillai","Desai","Khan","Chowdhury","Menon","Patel",
  "Singh","Bhattacharya","Ramachandran","George","Kumar","Tiwari","Poojari","Bhatt",
  "Qureshi","Mishra","Shah","Joseph","Varghese","Kamath","Shetty","Hegde","Saxena",
  "Banerjee","Mukherjee","Das","Sen","Dutta","Roy","Sarkar","Ghosh","Saha",
  "Chakraborty","Dey","Ali","Ahmed","Ansari","Hussain","Mirza","Siddiqui","Sheikh",
  "Philip","Cherian","Thomas","Abraham","Jacob","Mathew","Kurian","Naik","Dubey",
  "Yadav","Pandey","Lahiri","Bhaduri","Ganguly","Malhotra","Agarwal","Bajaj","Gandhi"
];

const LAB_FIRST = [
  "Ananya","Rakesh","Deepa","Sanjay","Kiran","Vishal","Swati","Manish","Latha",
  "Ravi","Preeti","Gaurav","Anjali","Tarun","Bhavna","Nikhil","Padma","Yusuf","Radha","Om",
  "Sheela","Gopal","Smita","Harish","Poonam","Dinesh","Geeta","Sunil","Rekha","Ajay"
];
const LAB_LAST = [
  "Patel","Singh","Kulkarni","Das","Bhat","Shetty","Agarwal","Malhotra","Pandey",
  "Thakur","Krishnan","Bhatia","Chauhan","Rana","Sinha","Yadav","Sharma","Verma","Nair","Gupta"
];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function docLogin(n)  { return "DCS" + String(n).padStart(6, "0"); }
function labLogin(n)  { return "LCS" + String(n).padStart(6, "0"); }

// Retries a Supabase call a few times with backoff on transient network
// errors (e.g. "fetch failed", which killed the original run partway
// through at hospital 4500/28188). Duplicate-key errors are NOT retried —
// those are expected on a resumed run and handled by the caller.
async function withRetry(fn, { attempts = 5, baseDelayMs = 500 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || err);
      if (msg.includes("duplicate key")) throw err; // not transient, don't retry
      const delay = baseDelayMs * Math.pow(2, i);
      console.error(`\n  ⚠️  transient error (attempt ${i + 1}/${attempts}): ${msg} — retrying in ${delay}ms`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

// ── Discipline → doctor specialisation rules ──────────────────────
// KEY RULE: Surgical hospitals → surgical doctors ONLY
//           Homeopathy  hospitals → Homoeopath ONLY
//           Ayurveda    hospitals → Ayurveda/Naturopathy ONLY
//           Allopathic  hospitals → clinical specialists ONLY (no Ayurveda/Homeopathy)

const ALLOPATHIC_SPECS = [
  { spec: "General Physician",         qual: "MBBS, MD (General Medicine)" },
  { spec: "Cardiologist",              qual: "MBBS, MD, DM (Cardiology)" },
  { spec: "Neurologist",               qual: "MBBS, MD, DM (Neurology)" },
  { spec: "Orthopedic",                qual: "MBBS, MS (Orthopedics)" },
  { spec: "Pediatrician",              qual: "MBBS, MD (Pediatrics)" },
  { spec: "Gynecologist/Obstetrician", qual: "MBBS, MD (Obstetrics & Gynaecology)" },
  { spec: "Dermatologist",             qual: "MBBS, MD (Dermatology)" },
  { spec: "Ophthalmologist",           qual: "MBBS, MS (Ophthalmology)" },
  { spec: "Ear-Nose",                  qual: "MBBS, MS (ENT)" },
  { spec: "Oncologist",                qual: "MBBS, MD, DM (Oncology)" },
  { spec: "General Surgeon",           qual: "MBBS, MS (General Surgery)" },
  { spec: "Psychiatrist",              qual: "MBBS, MD (Psychiatry)" },
  { spec: "Endocrinologist",           qual: "MBBS, MD, DM (Endocrinology)" },
  { spec: "Nephrologist",              qual: "MBBS, MD, DM (Nephrology)" },
  { spec: "Gastroenterologist",        qual: "MBBS, MD, DM (Gastroenterology)" },
  { spec: "Pulmonologist",             qual: "MBBS, MD, DM (Pulmonology)" },
  { spec: "Radiologist",               qual: "MBBS, MD (Radiology)" },
  { spec: "Dentist",                   qual: "BDS, MDS" },
];

const SURGICAL_SPECS = [
  { spec: "General Surgeon",    qual: "MBBS, MS (General Surgery)" },
  { spec: "Orthopedic",         qual: "MBBS, MS (Orthopedics)" },
  { spec: "Neurosurgeon",       qual: "MBBS, MS, MCh (Neurosurgery)" },
  { spec: "Cardiac Surgeon",    qual: "MBBS, MS, MCh (CTVS)" },
  { spec: "Plastic Surgeon",    qual: "MBBS, MS, MCh (Plastic Surgery)" },
  { spec: "Vascular Surgeon",   qual: "MBBS, MS, MCh (Vascular Surgery)" },
  { spec: "Urologist",          qual: "MBBS, MS, MCh (Urology)" },
  { spec: "Spine Surgeon",      qual: "MBBS, MS, Fellowship Spine" },
];

const AYURVEDA_SPECS = [
  { spec: "Ayurveda",    qual: "BAMS, MD (Ayurveda)" },
  { spec: "Naturopath",  qual: "BNYS" },
  { spec: "Siddha",      qual: "BSMS" },
  { spec: "Unani",       qual: "BUMS" },
];

const HOMEO_SPECS = [
  { spec: "Homoeopath",  qual: "BHMS, MD (Homoeopathy)" },
];

const LAB_SPECS = [
  { spec: "Pathology",   qual: "DMLT, BSc MLT" },
  { spec: "Radiology",   qual: "DMLT, BSc Radiology" },
  { spec: "Phlebotomy",  qual: "Certified Phlebotomy Technician" },
  { spec: "Microbiology",qual: "MSc Microbiology, DMLT" },
  { spec: "Biochemistry",qual: "MSc Biochemistry, DMLT" },
];

// NON-ALLOPATHIC specializations — lab techs must NOT be linked to these
const TRADITIONAL_SPECS = new Set([
  "Homoeopath","Ayurveda","Naturopath","Siddha","Unani"
]);

function pickDocSpecs(hospital) {
  const disc = (hospital.discipline || "").toLowerCase();
  const name = (hospital.name || "").toLowerCase();

  // Homeopathy — strict: only Homoeopath
  if (/homoeo|homeo/.test(disc) || /homoeo|homeo/.test(name)) {
    return HOMEO_SPECS;
  }
  // Ayush / Ayurveda
  if (/ayurved|ayush|siddha|unani|naturo/.test(disc) || /ayurved/.test(name)) {
    return AYURVEDA_SPECS;
  }
  // Surgical (check care_type or name)
  if (/surgical|surgery|trauma/.test(name)) {
    return SURGICAL_SPECS;
  }
  // Allopathic (also default for "0" / unknown)
  return ALLOPATHIC_SPECS;
}

function isTraditionalHospital(hospital) {
  const disc = (hospital.discipline || "").toLowerCase();
  const name = (hospital.name || "").toLowerCase();
  return /homoeo|homeo|ayurved|ayush|siddha|unani|naturo/.test(disc) ||
         /homoeo|homeo|ayurved/.test(name);
}

const FEES = [200,300,400,500,600,800,1000,1200,1500,2000];
const AVAIL_DAYS = ["Mon","Tue","Wed","Thu","Fri"];

// ── Fetch all hospitals (paginated, with retry) ──────────────────
async function fetchAllHospitals() {
  let all = [], from = 0;
  const PAGE = 1000;
  while (true) {
    const { data, error } = await withRetry(() => db
      .from("hospitals")
      .select("id, name, city, state, discipline, specialties")
      .range(from, from + PAGE - 1)
      .order("id")
    );
    if (error) throw new Error("hospitals: " + error.message);
    all = all.concat(data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

// ── Insert user, return id (skip if duplicate) ────────────────────
async function insertUser(userData) {
  try {
    const { data, error } = await withRetry(() => db
      .from("users")
      .insert(userData)
      .select("id")
      .maybeSingle()
    );
    if (error) {
      if (error.message.includes("duplicate key")) return null; // already exists
      throw error;
    }
    return data?.id || null;
  } catch (err) {
    if (String(err?.message || err).includes("duplicate key")) return null;
    throw err;
  }
}

// ── Main ──────────────────────────────────────────────────────────
async function run() {
  const [docHash, labHash] = await Promise.all([
    bcrypt.hash(DOC_PASSWORD, 10),
    bcrypt.hash(LAB_PASSWORD, 10),
  ]);

  console.log("📡  Fetching all hospitals from Supabase …");
  const hospitals = await fetchAllHospitals();
  console.log(`    ${hospitals.length.toLocaleString()} hospitals found`);
  console.log(`    Starting at index ${START_IDX}, ${DOCS_PER_H} doctor(s) per hospital\n`);

  let docCounter  = START_IDX * DOCS_PER_H + 1;   // global doctor login counter
  let labCounter  = START_IDX + 1;                  // global lab tech login counter

  let docsCreated = 0, docsFailed = 0, docsSkipped = 0;
  let labsCreated = 0, labsFailed = 0, labsSkipped = 0;

  for (let i = START_IDX; i < hospitals.length; i++) {
    const hospital = hospitals[i];
    const specPool = pickDocSpecs(hospital);
    const isTraditional = isTraditionalHospital(hospital);

    // ── 1. Create doctors ─────────────────────────────────────────
    const doctorIds = [];   // collect IDs of clinical doctors (for lab tech linkage)

    for (let d = 0; d < DOCS_PER_H; d++) {
      const { spec, qual } = specPool[Math.floor(Math.random() * specPool.length)];
      const fn     = pick(DOC_FIRST), ln = pick(DOC_LAST);
      const login  = docLogin(docCounter++);
      const exp    = 2 + Math.floor(Math.random() * 28);
      const fee    = FEES[Math.floor(Math.random() * FEES.length)];

      const uid = await insertUser({
        login_id: login,
        password: docHash,
        role:     "doctor",
        name:     `Dr. ${fn} ${ln}`,
        email:    `${fn.toLowerCase()}.${ln.toLowerCase()}.${login}@quickdoc.in`,
        phone:    `9${String(Math.floor(Math.random() * 900000000) + 100000000)}`,
      });

      if (uid === null) { docsSkipped++; continue; }

      try {
        const { data: docRow, error: dErr } = await withRetry(() => db.from("doctors").insert({
          user_id:          uid,
          hospital_id:      hospital.id,
          specialization:   spec,
          qualification:    qual,
          experience_years: exp,
          consultation_fee: fee,
          bio:              `Practicing ${spec} at ${hospital.name}, ${hospital.city || hospital.state || "India"}.`,
          available_days:   AVAIL_DAYS,
          available_from:   "10:00 AM",
          available_to:     "06:00 PM",
        }).select("id").maybeSingle());

        if (dErr) {
          if (dErr.message.includes("duplicate")) { docsSkipped++; }
          else { console.error(`\n  ❌  Doctor ${login}: ${dErr.message}`); docsFailed++; }
        } else {
          docsCreated++;
          // Only track non-traditional doctors for lab tech linkage
          if (!TRADITIONAL_SPECS.has(spec) && docRow?.id) {
            doctorIds.push(docRow.id);
          }
        }
      } catch (err) {
        if (String(err?.message || err).includes("duplicate")) { docsSkipped++; }
        else { console.error(`\n  ❌  Doctor ${login}: ${err.message}`); docsFailed++; }
      }
    }

    // ── 2. Create lab tech (Allopathic/Surgical hospitals only) ──
    if (!isTraditional) {
      const { spec: lSpec, qual: lQual } = LAB_SPECS[Math.floor(Math.random() * LAB_SPECS.length)];
      const fn    = pick(LAB_FIRST), ln = pick(LAB_LAST);
      const login = labLogin(labCounter++);
      const exp   = 1 + Math.floor(Math.random() * 18);

      // Link lab tech to one clinical doctor at same hospital
      // Prefer the ones we just created; fall back to querying existing ones
      let linkedDoctorId = doctorIds.length
        ? doctorIds[Math.floor(Math.random() * doctorIds.length)]
        : null;

      if (!linkedDoctorId) {
        // Hospital already had doctors (e.g. from previous seed run) — pick one
        const { data: existingDoc } = await withRetry(() => db
          .from("doctors")
          .select("id, specialization")
          .eq("hospital_id", hospital.id)
          .not("specialization", "in", '("Homoeopath","Ayurveda","Naturopath","Siddha","Unani")')
          .limit(1)
          .maybeSingle()
        );
        linkedDoctorId = existingDoc?.id || null;
      }

      const luid = await insertUser({
        login_id: login,
        password: labHash,
        role:     "lab",
        name:     `${fn} ${ln}`,
        email:    `${fn.toLowerCase()}.${ln.toLowerCase()}.${login}@quickdoc.in`,
        phone:    `9${String(Math.floor(Math.random() * 900000000) + 100000000)}`,
      });

      if (luid === null) {
        labsSkipped++;
      } else {
        try {
          const { error: lErr } = await withRetry(() => db.from("lab_techs").insert({
            user_id:          luid,
            hospital_id:      hospital.id,
            doctor_id:        linkedDoctorId,       // ← linked to doctor at SAME hospital
            specialization:   lSpec,
            qualification:    lQual,
            experience_years: exp,
            bio:              `${lSpec} technician at ${hospital.name}, ${hospital.city || hospital.state || "India"}.`,
            available_days:   AVAIL_DAYS,
            available_from:   "09:00 AM",
            available_to:     "05:00 PM",
            is_verified:      true,
          }));

          if (lErr) {
            if (lErr.message.includes("duplicate")) { labsSkipped++; }
            else { console.error(`\n  ❌  Lab tech ${login}: ${lErr.message}`); labsFailed++; }
          } else {
            labsCreated++;
          }
        } catch (err) {
          if (String(err?.message || err).includes("duplicate")) { labsSkipped++; }
          else { console.error(`\n  ❌  Lab tech ${login}: ${err.message}`); labsFailed++; }
        }
      }
    }

    // Progress every 100 hospitals
    if ((i - START_IDX + 1) % 100 === 0 || i === hospitals.length - 1) {
      const pct = (((i - START_IDX + 1) / (hospitals.length - START_IDX)) * 100).toFixed(1);
      process.stdout.write(
        `\r  ⏳  ${i + 1}/${hospitals.length} hospitals (${pct}%)` +
        `  |  doctors: ${docsCreated} created, ${docsSkipped} skipped, ${docsFailed} failed` +
        `  |  lab techs: ${labsCreated} created, ${labsSkipped} skipped, ${labsFailed} failed   `
      );
    }
  }

  console.log(`\n\n✅  Seeding complete!\n`);
  console.log(`  Doctors  : ${docsCreated} created  |  ${docsSkipped} skipped (already existed)  |  ${docsFailed} failed`);
  console.log(`  Lab techs: ${labsCreated} created  |  ${labsSkipped} skipped (already existed)  |  ${labsFailed} failed`);
  console.log(`\n  Doctor   password: "${DOC_PASSWORD}"`);
  console.log(`  Lab tech password: "${LAB_PASSWORD}"`);
  console.log(`\n  ℹ️  Lab techs were skipped for Ayurveda / Homeopathy / traditional hospitals`);
  console.log(`  ℹ️  Each lab tech is linked to a clinical doctor at the same hospital`);
}

run().catch(err => {
  console.error("\nFatal error:", err.message);
  process.exit(1);
});
