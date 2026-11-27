// Creates one staff login per pharmacy (role: "pharmacy"), linked via
// pharmacies.user_id. Mirrors seed-doctors-all-hospitals.js. Run AFTER
// import-pharmacies.js.
//
// Run:
//   node seed-pharmacy-logins.js

require("dotenv").config();
const bcrypt = require("bcryptjs");
const { createClient } = require("@supabase/supabase-js");

const { SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌ Missing SUPABASE_URL or SUPABASE_KEY in .env");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

const SHARED_PASSWORD = "pharmacy123";
const BATCH_SIZE = 500;

function loginIdFor(index) { return "PHM" + String(index + 1).padStart(6, "0"); }

async function getStartIndex() {
  // Base numbering on the highest PHM number that already exists, not
  // on the position within "pharmacies still needing a login" — that
  // list shrinks every run, so numbering from 0 each time would
  // reissue IDs already given out on a prior run (same bug already
  // fixed in server.js for doctors/labs).
  const { data } = await db
    .from("users")
    .select("login_id")
    .eq("role", "pharmacy")
    .like("login_id", "PHM%")
    .order("login_id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return 0;
  return parseInt(String(data.login_id).replace("PHM", ""), 10) || 0;
}

async function fetchPharmaciesWithoutLogin() {
  let all = [], from = 0;
  const PAGE = 1000;
  while (true) {
    const { data, error } = await db
      .from("pharmacies")
      .select("id, name, city")
      .is("user_id", null)
      .range(from, from + PAGE - 1)
      .order("id");
    if (error) throw new Error(error.message);
    all = all.concat(data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

async function run() {
  console.log("Fetching pharmacies without a login yet...");
  const pharmacies = await fetchPharmaciesWithoutLogin();
  console.log(`${pharmacies.length} pharmacies need a login.\n`);
  if (!pharmacies.length) { console.log("Nothing to do."); return; }

  const startIndex = await getStartIndex();
  const hash = await bcrypt.hash(SHARED_PASSWORD, 10);
  let created = 0, failed = 0;

  for (let i = 0; i < pharmacies.length; i += BATCH_SIZE) {
    const batch = pharmacies.slice(i, i + BATCH_SIZE);

    const userRows = batch.map((pharmacy, j) => {
      const loginId = loginIdFor(startIndex + i + j);
      return {
        loginId,
        pharmacy,
        user: {
          login_id: loginId,
          password: hash,
          role: "pharmacy",
          name: pharmacy.name,
          email: `${loginId.toLowerCase()}@quickdoc.in`,
        },
      };
    });

    const { data: insertedUsers, error: userErr } = await db
      .from("users")
      .insert(userRows.map(r => r.user))
      .select("id, login_id");

    if (userErr) {
      console.error(`  ❌ batch ${i}-${i + batch.length} (users): ${userErr.message}`);
      failed += batch.length;
      continue;
    }

    const idByLogin = new Map(insertedUsers.map(u => [u.login_id, u.id]));
    for (const r of userRows) {
      const uid = idByLogin.get(r.user.login_id);
      if (!uid) { failed++; continue; }
      const { error: linkErr } = await db.from("pharmacies").update({ user_id: uid }).eq("id", r.pharmacy.id);
      if (linkErr) { console.error(`  ❌ linking ${r.loginId}: ${linkErr.message}`); failed++; continue; }
      created++;
    }
    console.log(`  progress: ${Math.min(i + BATCH_SIZE, pharmacies.length)}/${pharmacies.length} (${created} created, ${failed} failed)`);
  }

  console.log(`\nDone. ${created} pharmacy logins created, ${failed} failed.`);
  console.log(`All share password: "${SHARED_PASSWORD}"`);
}

run().catch(err => { console.error("Seed failed:", err); process.exit(1); });