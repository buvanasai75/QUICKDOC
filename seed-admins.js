// Seeds the 6 admin accounts (with properly hashed passwords this time,
// avoiding the earlier plaintext-password issue) plus a default demo admin.
// Run AFTER full_reset.sql:
//   node seed-admins.js

require("dotenv").config();
const bcrypt = require("bcryptjs");
const { createClient } = require("@supabase/supabase-js");

const { SUPABASE_URL, SUPABASE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("❌ Missing SUPABASE_URL or SUPABASE_KEY in .env");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

const SHARED_PASSWORD = "gvpcew";

const admins = [
  { login_id: "ADM001", name: "Demo Admin",        email: "demo.admin@example.com" },
  { login_id: "ADM007", name: "Varshitha Attada",   email: "varshithaattada6@gmail.com" },
  { login_id: "ADM008", name: "Surya Pavani",       email: "undisuryapavani@gmail.com" },
  { login_id: "ADM009", name: "Deepika Thota",      email: "thotadeepika48@gmail.com" },
  { login_id: "ADM0010", name: "Buvana Chintala",   email: "buvanachintala75@gmail.com" },
  { login_id: "ADM0011", name: "Asmitha Valluri",   email: "asmithavalluri16@gmail.com" },
  { login_id: "ADM0012", name: "Srija Saini",       email: "sainisrija27@gmail.com" },
];

async function run() {
  const hash = await bcrypt.hash(SHARED_PASSWORD, 10);

  for (const a of admins) {
    const { error } = await db
      .from("users")
      .insert({ login_id: a.login_id, password: hash, role: "admin", name: a.name, email: a.email });

    if (error) console.error(`  ❌ ${a.login_id}: ${error.message}`);
    else console.log(`  ✅ ${a.login_id} — ${a.name}`);
  }

  console.log(`\nDone. Log in with any Login ID above, password "${SHARED_PASSWORD}", and your ADMIN_PIN from .env.`);
}

run().catch(err => {
  console.error("Seed failed:", err);
  process.exit(1);
});
