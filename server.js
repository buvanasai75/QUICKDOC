require("dotenv").config();

const express = require("express");
const bcrypt = require("bcryptjs");
const nodemailer = require("nodemailer");
const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const session = require("express-session");
const path = require("path");
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");
const { startReminders } = require("./reminders");

const app = express();

/* ================== 🔐 CONFIG ================== */

const {
  PORT,
  SUPABASE_URL,
  SUPABASE_KEY,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  EMAIL_USER,
  EMAIL_PASS,
  SESSION_SECRET,
  ADMIN_PIN          // ✅ Add ADMIN_PIN=xxxxxx in your .env file
} = process.env;

const db = createClient(SUPABASE_URL, SUPABASE_KEY);

/* ================== 👥 ADMIN EMAILS ================== */

const ADMIN_EMAILS = [
  "varshithaattada6@gmail.com",
  "undisuryapavani@gmail.com",
  "thotadeepika48@gmail.com",
  "sainisrija27@gmail.com",
  "buvanachintala75@gmail.com",
  "asmithavalluri16@gmail.com"
];

/* ================== 🧩 MIDDLEWARE ================== */

/* ================== 📱 CORS (lets the phone app call this server) ==================
   The Android/iOS app runs on its own origin (https://localhost or capacitor://localhost),
   so the browser blocks API calls unless we allow it. Add your own web domains with
   ALLOWED_ORIGINS=https://a.com,https://b.com in .env. No cookies are shared. */
const ALLOWED_ORIGINS = new Set([
  "https://localhost", "capacitor://localhost", "ionic://localhost", "http://localhost",
  ...(process.env.ALLOWED_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean),
]);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") return res.sendStatus(204);
  }
  next();
});


app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// ✅ Serve static files from the "public" folder
app.use(express.static(path.join(__dirname, "public")));

app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false
}));

app.use(passport.initialize());
app.use(passport.session());

/* ================== 📧 EMAIL ================== */

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: EMAIL_USER,
    pass: EMAIL_PASS
  }
});

async function sendWelcomeEmail(to, name, loginId, role) {
  try {
    await transporter.sendMail({
      from: `"QuickDoc" <${EMAIL_USER}>`,
      to,
      subject: `Welcome ${name}`,
      html: `
        <h2>Welcome ${name}</h2>
        <p><b>Login ID:</b> ${loginId}</p>
        <p><b>Role:</b> ${role}</p>
      `
    });
  } catch (err) {
    console.log("Email error:", err.message);
  }
}

async function sendAppointmentConfirmedEmail({ to, patientName, doctorName, hospitalName, hospitalAddress, date, time, consultType }) {
  try {
    await transporter.sendMail({
      from: `"QuickDoc" <${EMAIL_USER}>`,
      to,
      subject: `Your appointment with ${doctorName} is confirmed`,
      html: `
        <h2>Appointment Confirmed ✅</h2>
        <p>Hi ${patientName},</p>
        <p>Your appointment has been <b>confirmed</b> by the doctor. Here are the details:</p>
        <ul>
          <li><b>Doctor:</b> ${doctorName}</li>
          <li><b>Hospital:</b> ${hospitalName}${hospitalAddress ? ` (${hospitalAddress})` : ''}</li>
          <li><b>Date:</b> ${date}</li>
          <li><b>Time:</b> ${time}</li>
          <li><b>Type:</b> ${consultType === 'video' ? 'Video Consult' : 'In-Person'}</li>
        </ul>
        <p>${consultType === 'video'
          ? 'Please join the video call from the app a few minutes before your scheduled time.'
          : 'Please arrive a few minutes early at the hospital.'}</p>
        <p>— QuickDoc</p>
      `
    });
    return true;
  } catch (err) {
    console.log("Appointment confirmation email error:", err.message);
    return false;
  }
}

// Avoids "Dr. Dr. Name" when the stored name already includes the title.
function docLabel(name) {
  const n = (name || '').trim();
  if (!n) return 'your doctor';
  return /^dr\.?\s/i.test(n) ? n : `Dr. ${n}`;
}

async function sendPrescriptionEmail({ to, patientName, doctorName, diagnosis, medicines, notes }) {
  try {
    const doctorLabel = docLabel(doctorName);
    const medRows = (medicines || []).map(m => `
      <tr>
        <td style="padding:6px 10px;border:1px solid #e2e8f0">${m.name || ''}</td>
        <td style="padding:6px 10px;border:1px solid #e2e8f0">${m.dosage || '—'}</td>
        <td style="padding:6px 10px;border:1px solid #e2e8f0">${m.frequency || '—'}</td>
        <td style="padding:6px 10px;border:1px solid #e2e8f0">${m.duration || '—'}</td>
        <td style="padding:6px 10px;border:1px solid #e2e8f0">${m.instructions || '—'}</td>
      </tr>`).join('');

    await transporter.sendMail({
      from: `"QuickDoc" <${EMAIL_USER}>`,
      to,
      subject: `New prescription from ${doctorLabel}`,
      html: `
        <h2>New Prescription 📝</h2>
        <p>Hi ${patientName},</p>
        <p>${doctorLabel} has added a new prescription to your medical records.</p>
        ${diagnosis ? `<p><b>Diagnosis:</b> ${diagnosis}</p>` : ''}
        ${medRows ? `
        <table style="border-collapse:collapse;margin:12px 0">
          <thead>
            <tr>
              <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:left">Medicine</th>
              <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:left">Dosage</th>
              <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:left">Frequency</th>
              <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:left">Duration</th>
              <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:left">Instructions</th>
            </tr>
          </thead>
          <tbody>${medRows}</tbody>
        </table>` : ''}
        ${notes ? `<p><b>Additional notes:</b> ${notes}</p>` : ''}
        <p>You can view and download this prescription any time from your Medical Records page in the app.</p>
        <p>— QuickDoc</p>
      `
    });
    return true;
  } catch (err) {
    console.log("Prescription email error:", err.message);
    return false;
  }
}

async function sendLabOrderEmail({ to, patientName, doctorName, hospitalName, tests }) {
  try {
    const doctorLabel = docLabel(doctorName);
    const testRows = (tests || []).map(t => `
      <tr>
        <td style="padding:6px 10px;border:1px solid #e2e8f0">${t.test_name || ''}</td>
        <td style="padding:6px 10px;border:1px solid #e2e8f0">${t.instructions || '—'}</td>
      </tr>`).join('');

    await transporter.sendMail({
      from: `"QuickDoc" <${EMAIL_USER}>`,
      to,
      subject: `New lab test order — ${patientName}`,
      html: `
        <h2>New Lab Test Order 🧪</h2>
        <p>${doctorLabel} at ${hospitalName || 'your hospital'} has ordered the following test(s) for <b>${patientName}</b>. These are home-collection tests — please arrange a visit to the patient's address.</p>
        <table style="border-collapse:collapse;margin:12px 0">
          <thead>
            <tr>
              <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:left">Test</th>
              <th style="padding:6px 10px;border:1px solid #e2e8f0;text-align:left">Instructions</th>
            </tr>
          </thead>
          <tbody>${testRows}</tbody>
        </table>
        <p>Open the Lab Portal in QuickDoc to accept this order and see the patient's contact details.</p>
        <p>— QuickDoc</p>
      `
    });
    return true;
  } catch (err) {
    console.log("Lab order email error:", err.message);
    return false;
  }
}

async function sendLabResultEmail({ to, recipientName, patientName, testName, resultSummary, resultNotes, isPatient }) {
  try {
    await transporter.sendMail({
      from: `"QuickDoc" <${EMAIL_USER}>`,
      to,
      subject: `Lab result ready — ${testName}`,
      html: `
        <h2>Lab Result Ready 🧪✅</h2>
        <p>Hi ${recipientName},</p>
        <p>${isPatient ? `Your` : `${patientName}'s`} <b>${testName}</b> result is now available.</p>
        ${resultSummary ? `<p><b>Result:</b> ${resultSummary}</p>` : ''}
        ${resultNotes ? `<p><b>Notes:</b> ${resultNotes}</p>` : ''}
        <p>You can view the full details any time in QuickDoc under ${isPatient ? '"Lab Tests"' : '"My Patients"'}.</p>
        <p>— QuickDoc</p>
      `
    });
    return true;
  } catch (err) {
    console.log("Lab result email error:", err.message);
    return false;
  }
}

function escHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function sendLabAddressEmail({ to, patientName, testName, labAddress, note }) {
  try {
    const mapsUrl = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(labAddress);
    await transporter.sendMail({
      from: `"QuickDoc" <${EMAIL_USER}>`,
      to,
      subject: `Where to go for your ${testName}`,
      html: `
        <h2>Lab Address 🏥</h2>
        <p>Hi ${escHtml(patientName)},</p>
        <p>Your <b>${escHtml(testName)}</b> is done at the lab. Please visit:</p>
        <p style="font-size:16px"><b>${escHtml(labAddress)}</b></p>
        ${note ? `<p><b>Note from the lab:</b> ${escHtml(note)}</p>` : ""}
        <p><a href="${mapsUrl}">Open in Google Maps</a></p>
        <p>Your report will be shared in QuickDoc under "Lab Tests" once it's ready.</p>
        <p>— QuickDoc</p>
      `
    });
    return true;
  } catch (err) {
    console.log("Lab address email error:", err.message);
    return false;
  }
}

async function sendPasswordResetEmail({ to, name, resetLink }) {
  try {
    await transporter.sendMail({
      from: `"QuickDoc" <${EMAIL_USER}>`,
      to,
      subject: "Reset your QuickDoc password",
      html: `
        <h2>Password Reset Request 🔑</h2>
        <p>Hi ${name},</p>
        <p>We received a request to reset your QuickDoc password. Click the button below to set a new one. This link expires in 30 minutes.</p>
        <p style="margin:24px 0">
          <a href="${resetLink}" style="background:#0d9488;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600">Reset Password</a>
        </p>
        <p style="color:#64748b;font-size:13px">If the button doesn't work, copy and paste this link into your browser:<br>${resetLink}</p>
        <p style="color:#64748b;font-size:13px">If you didn't request this, you can safely ignore this email — your password won't be changed.</p>
        <p>— QuickDoc</p>
      `
    });
    return true;
  } catch (err) {
    console.log("Password reset email error:", err.message);
    return false;
  }
}

/* Sent once, right after a brand-new patient self-provisions via Google —
   lets them also set a password so they can log in with Login ID + password
   later, not only via Google. Reuses the same reset_token mechanism as
   forgot-password, just with first-time-setup copy and a longer expiry. */
async function sendSetPasswordEmail({ to, name, setLink }) {
  try {
    await transporter.sendMail({
      from: `"QuickDoc" <${EMAIL_USER}>`,
      to,
      subject: `Set a password for your QuickDoc account`,
      html: `
        <h2>Welcome to QuickDoc, ${name}!</h2>
        <p>Your account was created using Google Sign-In. You can keep using "Continue with Google" any time — but if you'd also like to be able to sign in with your Login ID and a password, set one now:</p>
        <p style="margin:24px 0">
          <a href="${setLink}" style="background:#0d9488;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600">Set Password</a>
        </p>
        <p style="color:#64748b;font-size:13px">If the button doesn't work, copy and paste this link into your browser:<br>${setLink}</p>
        <p style="color:#64748b;font-size:13px">This link expires in 24 hours. If you're happy signing in with Google only, you can safely ignore this email.</p>
        <p>— QuickDoc</p>
      `
    });
    return true;
  } catch (err) {
    console.log("Set password email error:", err.message);
    return false;
  }
}

/* ================== 🔐 GOOGLE AUTH ================== */

passport.use(new GoogleStrategy(
  {
    clientID: GOOGLE_CLIENT_ID,
    clientSecret: GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.GOOGLE_CALLBACK_URL || "http://localhost:5000/auth/google/callback",
    passReqToCallback: true
  },
  async (req, accessToken, refreshToken, profile, done) => {
    try {
      const email = profile.emails[0].value;
      const name = profile.displayName;

      let role = req.session.pendingRole || "patient";

      if (ADMIN_EMAILS.includes(email)) {
        role = "admin";
      }

      const { data: existingUser } = await db
        .from("users")
        .select("*")
        .eq("email", email)
        .maybeSingle();

      if (existingUser) return done(null, existingUser);

      const prefix =
        role === "admin" ? "ADM" :
        role === "doctor" ? "DOC" : "PAT";

      const { count } = await db
        .from("users")
        .select("*", { count: "exact", head: true })
        .eq("role", role);

      const loginId = prefix + String((count || 0) + 1).padStart(3, "0");

      const { data: newUser, error } = await db
        .from("users")
        .insert({
          login_id: loginId,
          password: "",
          role,
          name,
          email
        })
        .select()
        .single();

      if (error) return done(error, null);

      if (role === "patient") {
        await db.from("patients").insert({ user_id: newUser.id });
      } else if (role === "doctor") {
        await db.from("doctors").insert({ user_id: newUser.id });
      }

      await sendWelcomeEmail(email, name, loginId, role);

      // New patient signing up via Google has no password on file yet.
      // Generate a set-password token (same mechanism as forgot-password)
      // and email them a link so they can optionally add one.
      if (role === "patient") {
        const setToken = crypto.randomBytes(32).toString("hex");
        const setExpires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(); // 24h

        const { error: tokenErr } = await db
          .from("users")
          .update({ reset_token: setToken, reset_token_expires: setExpires })
          .eq("id", newUser.id);

        if (tokenErr) {
          console.log("Set-password token save error:", tokenErr.message);
        } else {
          const setLink = `${req.protocol}://${req.get("host")}/?reset_token=${setToken}`;
          await sendSetPasswordEmail({ to: email, name, setLink });
        }
      }

      req.session.newLoginId = loginId;

      return done(null, newUser);

    } catch (err) {
      return done(err, null);
    }
  }
));

passport.serializeUser((user, done) => done(null, user.id));

passport.deserializeUser(async (id, done) => {
  const { data } = await db
    .from("users")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  done(null, data);
});

/* ================== 🛡️ ADMIN MIDDLEWARE ================== */

function isAdmin(req, res, next) {
  if (req.user && req.user.role === "admin") {
    return next();
  }
  res.status(403).send("Access Denied");
}

/* ================== 🌐 ROUTES ================== */

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

/* 🔹 GOOGLE LOGIN */
app.get("/auth/google", (req, res, next) => {
  // Only patients may self-provision via Google — doctor/lab/pharmacy
  // accounts must be created by an admin. Hardcoded (not read from the
  // query string) so nobody can bypass the hidden buttons on those tabs
  // by hitting this URL directly with ?role=doctor. Admin accounts are
  // still handled separately via the ADMIN_EMAILS check below.
  req.session.pendingRole = "patient";

  passport.authenticate("google", {
    scope: ["profile", "email"],
    prompt: "select_account"
  })(req, res, next);
});

/* 🔹 GOOGLE CALLBACK */
app.get("/auth/google/callback",
  passport.authenticate("google", {
    failureRedirect: "/?google_error=1"
  }),
  (req, res) => {
    const payload = Buffer.from(
      JSON.stringify({
        user: req.user,
        newLoginId: req.session.newLoginId || null
      })
    ).toString("base64");

    req.session.newLoginId = null;

    res.redirect(`/?google_success=${payload}`);
  }
);

/* ================== 🔐 REGISTER ================== */

app.post("/api/register", async (req, res) => {
  const { name, email, password, role, phone, city, blood_group, gender } = req.body;

  if (!name || !email || !password) {
    return res.json({ ok: false, message: "Missing fields" });
  }

  const { data: existing } = await db
    .from("users")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  if (existing) {
    return res.json({ ok: false, message: "Email exists" });
  }

  const hash = await bcrypt.hash(password, 10);

  // Self-service signup is patient-only — doctor/lab/pharmacy accounts
  // must be created by an admin (see /api/admin/register-doctor and
  // /api/admin/register-lab below). The `role` field from the request
  // body is intentionally ignored here so a direct API call can't
  // provision a doctor account, even though the doctor signup tab is
  // now hidden in the UI.
  let finalRole = ADMIN_EMAILS.includes(email) ? "admin" : "patient";

  const prefix =
    finalRole === "admin" ? "ADM" :
    finalRole === "doctor" ? "DOC" : "PAT";

  const { count } = await db
    .from("users")
    .select("*", { count: "exact", head: true })
    .eq("role", finalRole);

  const loginId = prefix + String((count || 0) + 1).padStart(3, "0");

  const { data: newUser } = await db
    .from("users")
    .insert({
      login_id: loginId,
      password: hash,
      role: finalRole,
      name,
      email,
      phone: phone || null
    })
    .select()
    .single();

  // Create the matching patients/doctors row so booking, messaging, and
  // assignment features work immediately — without this, those features
  // silently break for the new account.
  if (finalRole === "patient") {
    await db.from("patients").insert({
      user_id: newUser.id,
      city: city || null,
      blood_group: blood_group || null,
      gender: gender || null
    });
  } else if (finalRole === "doctor") {
    await db.from("doctors").insert({ user_id: newUser.id });
  }

  await sendWelcomeEmail(email, name, loginId, finalRole);

  res.json({ ok: true, user: newUser });
});

/* ================== 🔐 ADMIN: REGISTER DOCTOR ================== */
// Lets the admin panel create a doctor's login account and doctor
// profile in one step (password hashing has to happen server-side).

app.post("/api/admin/register-doctor", async (req, res) => {
  const {
    name, email, password,
    specialization, qualification, hospital_id,
    experience_years, consultation_fee, bio,
    available_days, available_from, available_to
  } = req.body || {};

  if (!name || !email || !password || !specialization) {
    return res.json({ ok: false, message: "Name, email, password, and specialization are required." });
  }

  const { data: existing } = await db
    .from("users")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  if (existing) {
    return res.json({ ok: false, message: "A user with that email already exists." });
  }

  const hash = await bcrypt.hash(password, 10);

  const { data: maxRow } = await db
    .from("users")
    .select("login_id")
    .eq("role", "doctor")
    .like("login_id", "DOC%")
    .order("login_id", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Base the next number on the highest existing DOC number, not a row
  // count — count-based numbering reissues an already-used ID the
  // moment any doctor is ever deleted, since the count drops but old
  // IDs don't get freed up. Zero-padded to 6 digits so it stays unique
  // at scale (the old 3-digit scheme could only ever hold 999 doctors
  // before colliding).
  const maxNum = maxRow ? (parseInt(String(maxRow.login_id).replace("DOC", ""), 10) || 0) : 0;
  const loginId = "DOC" + String(maxNum + 1).padStart(6, "0");

  const { data: newUser, error: userErr } = await db
    .from("users")
    .insert({ login_id: loginId, password: hash, role: "doctor", name, email })
    .select()
    .single();

  if (userErr) {
    return res.json({ ok: false, message: "Could not create login account: " + userErr.message });
  }

  const { error: docErr } = await db.from("doctors").insert({
    user_id: newUser.id,
    hospital_id: hospital_id || null,
    specialization,
    qualification: qualification || "",
    experience_years: experience_years || 0,
    consultation_fee: consultation_fee || 0,
    bio: bio || "",
    available_days: (available_days && available_days.length) ? available_days : ["Mon", "Tue", "Wed", "Thu", "Fri"],
    available_from: available_from || "11:00 AM",
    available_to: available_to || "05:30 PM",
  });

  if (docErr) {
    return res.json({ ok: false, message: "Login account created, but the doctor profile failed: " + docErr.message });
  }

  await sendWelcomeEmail(email, name, loginId, "doctor");

  res.json({ ok: true, login_id: loginId, user: newUser });
});

/* ================== 🔐 ADMIN: REGISTER LAB TECHNICIAN ================== */
// Lets the admin panel create a lab technician's login account, tied to a
// hospital, in one step (mirrors /api/admin/register-doctor above).

app.post("/api/admin/register-lab", async (req, res) => {
  const {
    name, email, password, hospital_id, doctor_id,
    specialization, qualification, experience_years, bio,
    available_days, available_from, available_to
  } = req.body || {};

  if (!name || !email || !password || !hospital_id) {
    return res.json({ ok: false, message: "Name, email, password, and hospital are required." });
  }

  const { data: existing } = await db
    .from("users")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  if (existing) {
    return res.json({ ok: false, message: "A user with that email already exists." });
  }

  const hash = await bcrypt.hash(password, 10);

  const { data: maxRow } = await db
    .from("users")
    .select("login_id")
    .eq("role", "lab")
    .like("login_id", "LAB%")
    .order("login_id", { ascending: false })
    .limit(1)
    .maybeSingle();

  const maxNum = maxRow ? (parseInt(String(maxRow.login_id).replace("LAB", ""), 10) || 0) : 0;
  const loginId = "LAB" + String(maxNum + 1).padStart(6, "0");

  const { data: newUser, error: userErr } = await db
    .from("users")
    .insert({ login_id: loginId, password: hash, role: "lab", name, email })
    .select()
    .single();

  if (userErr) {
    return res.json({ ok: false, message: "Could not create login account: " + userErr.message });
  }

  const { error: labErr } = await db.from("lab_techs").insert({
    user_id: newUser.id,
    hospital_id,
    doctor_id: doctor_id || null,
    specialization: specialization || "",
    qualification: qualification || "",
    experience_years: experience_years || 0,
    bio: bio || "",
    available_days: (available_days && available_days.length) ? available_days : ["Mon", "Tue", "Wed", "Thu", "Fri"],
    available_from: available_from || "09:00 AM",
    available_to: available_to || "06:00 PM",
  });

  if (labErr) {
    return res.json({ ok: false, message: "Login account created, but the lab profile failed: " + labErr.message });
  }

  await sendWelcomeEmail(email, name, loginId, "lab technician");

  res.json({ ok: true, login_id: loginId, user: newUser });
});

/* ================== 🔐 LOGIN ================== */

app.post("/api/login", async (req, res) => {
  const { login_id, password, admin_pin } = req.body;

  if (!login_id || !password) {
    return res.json({ ok: false, message: "Login ID and password are required" });
  }

  const { data: user, error: dbErr } = await db
    .from("users")
    .select("*")
    .eq("login_id", login_id.trim().toUpperCase())
    .maybeSingle();

  if (dbErr) {
    console.error("DB error during login:", dbErr.message);
    return res.json({ ok: false, message: "Database error. Please try again." });
  }

  if (!user) {
    console.log("Login failed: no user found for", login_id);
    return res.json({ ok: false, message: "No account found with that Login ID." });
  }

  // ✅ Admin must also provide the shared 6-digit PIN
  if (user.role === "admin") {
    if (!ADMIN_PIN) {
      console.error("ADMIN_PIN is not set in .env!");
      return res.json({ ok: false, message: "Server misconfiguration: ADMIN_PIN not set." });
    }
    if (!admin_pin || admin_pin.trim() !== ADMIN_PIN.trim()) {
      console.log("Admin PIN mismatch for", login_id);
      return res.json({ ok: false, message: "Invalid admin PIN." });
    }
  }

  // Google OAuth users have no password — allow PIN-only admin login
  if (!user.password) {
    if (user.role === "admin") {
      return res.json({ ok: true, user });
    }
    return res.json({ ok: false, message: "This account uses Google Sign-In. Please log in with Google." });
  }

  const match = await bcrypt.compare(password, user.password);
  if (!match) {
    console.log("Password mismatch for", login_id);
    return res.json({ ok: false, message: "Incorrect password." });
  }

  res.json({ ok: true, user });
});

/* 🔹 FORGOT PASSWORD — sends a reset link, valid for 30 minutes */
app.post("/api/forgot-password", async (req, res) => {
  const { login_id } = req.body || {};
  if (!login_id) {
    return res.json({ ok: false, message: "Login ID is required." });
  }

  const { data: user, error: dbErr } = await db
    .from("users")
    .select("*")
    .eq("login_id", login_id.trim().toUpperCase())
    .maybeSingle();

  if (dbErr) {
    console.error("DB error during forgot-password:", dbErr.message);
    return res.json({ ok: false, message: "Database error. Please try again." });
  }
  if (!user) {
    return res.json({ ok: false, message: "No account found with that Login ID." });
  }
  if (!user.password) {
    return res.json({ ok: false, message: "This account uses Google Sign-In — there's no password to reset. Please log in with Google." });
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 30 * 60 * 1000).toISOString(); // 30 min

  const { error: updateErr } = await db
    .from("users")
    .update({ reset_token: token, reset_token_expires: expires })
    .eq("id", user.id);

  if (updateErr) {
    console.error("Error saving reset token:", updateErr.message);
    return res.json({ ok: false, message: "Could not start password reset. Please try again." });
  }

  const resetLink = `${req.protocol}://${req.get("host")}/?reset_token=${token}`;
  const sent = await sendPasswordResetEmail({ to: user.email, name: user.name, resetLink });

  if (!sent) {
    return res.json({ ok: false, message: "Could not send the reset email. Please try again shortly." });
  }
  res.json({ ok: true, message: "A password reset link has been sent to your registered email." });
});

/* 🔹 RESET PASSWORD — verifies the token and sets a new password */
app.post("/api/reset-password", async (req, res) => {
  const { token, new_password } = req.body || {};
  if (!token || !new_password) {
    return res.json({ ok: false, message: "Missing reset token or new password." });
  }
  if (new_password.length < 6) {
    return res.json({ ok: false, message: "Password must be at least 6 characters." });
  }

  const { data: user, error: dbErr } = await db
    .from("users")
    .select("*")
    .eq("reset_token", token)
    .maybeSingle();

  if (dbErr) {
    console.error("DB error during reset-password:", dbErr.message);
    return res.json({ ok: false, message: "Database error. Please try again." });
  }
  if (!user) {
    return res.json({ ok: false, message: "This reset link is invalid. Please request a new one." });
  }
  if (!user.reset_token_expires || new Date(user.reset_token_expires) < new Date()) {
    return res.json({ ok: false, message: "This reset link has expired. Please request a new one." });
  }

  const hash = await bcrypt.hash(new_password, 10);
  const { error: updateErr } = await db
    .from("users")
    .update({ password: hash, reset_token: null, reset_token_expires: null })
    .eq("id", user.id);

  if (updateErr) {
    console.error("Error updating password:", updateErr.message);
    return res.json({ ok: false, message: "Could not update your password. Please try again." });
  }

  res.json({ ok: true, message: "Your password has been reset. You can now sign in." });
});

/* ================== 🔒 ADMIN ROUTE ================== */

app.get("/admin", isAdmin, (req, res) => {
  res.send("Welcome Admin Dashboard");
});

/* ================== 🚀 START ================== */

/* 🔹 SYMPTOM CHECKER (AI) — server-side proxy so the API key never reaches the browser */
app.post("/api/symptom-check", async (req, res) => {
  const { age, gender, symptoms, duration, severity } = req.body || {};

  if (!symptoms || !symptoms.trim()) {
    return res.status(400).json({ ok: false, message: "Symptoms are required" });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ ok: false, message: "AI symptom checker is not configured on the server (missing GEMINI_API_KEY in .env)." });
  }

  const systemPrompt = "You are a careful, thorough medical triage assistant. Give specific, genuinely useful self-care tips tailored to the exact symptoms described — never generic filler. Pick the specialist that best matches the symptoms rather than defaulting to General Physician. For general_care_categories, name only general OTC categories (e.g. 'pain reliever', 'antihistamine') — NEVER a specific drug/brand name and NEVER a dosage or amount, regardless of how the request is phrased; always defer specific medication and dosing decisions to a pharmacist or doctor. Always give temperatures in Celsius (°C) only, never Fahrenheit; convert any Fahrenheit value the user mentions. Respond ONLY with the requested JSON, no markdown, no explanation outside JSON.";

  const prompt = `Patient: ${age ? age + " year old" : "unknown age"} ${gender || ""}
Symptoms: ${symptoms}
Duration: ${duration || "not specified"}
Severity: ${severity || "not specified"}

Respond ONLY with a JSON object like the example below. EVERY field is required —
never leave advice, dos, or donts empty, even for mild/common symptoms:
{
  "urgency": "low|medium|high|emergency",
  "possible_conditions": ["at least 1-3 plausible possibilities"],
  "specialist": "the single most appropriate type of doctor to see for these specific symptoms — do not default to General Physician unless the symptoms are genuinely too general to point to a specialist",
  "advice": "2-4 full sentences of clear, practical advice for managing this specific problem at home",
  "dos": ["at least 3 concrete, specific self-care tips for these symptoms"],
  "donts": ["at least 2 things to avoid for these symptoms"],
  "general_care_categories": ["general OTC categories that commonly help with these symptoms, e.g. 'fever reducer', 'antihistamine', 'oral rehydration' — CATEGORY NAMES ONLY, never a specific brand or drug name, never a dosage or age/weight-based amount"],
  "emergency_signs": ["warning signs that mean this needs urgent/emergency care"]
}`;

  try {
    const aiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          systemInstruction: { parts: [{ text: systemPrompt }] },
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );

    const data = await aiRes.json();

    if (!aiRes.ok || data.error) {
      console.error("Gemini API error:", JSON.stringify(data));
      return res.status(502).json({ ok: false, message: `AI service error: ${data.error?.message || aiRes.statusText}` });
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    const result = JSON.parse(text.replace(/```json|```/g, "").trim());
    res.json({ ok: true, result });
  } catch (err) {
    console.error("Symptom check error:", err.message);
    res.status(500).json({ ok: false, message: "Could not analyse symptoms." });
  }
});

/* 🔹 APPOINTMENT CONFIRMATION EMAIL — called from the client after a
   doctor/admin sets an appointment's status to "confirmed" */
/* 🔹 SUPPORT REQUEST — staff "Support & Help" widget (doctor/lab/pharmacy).
   Emails every admin address in ADMIN_EMAILS with the message. */
app.post("/api/support-request", async (req, res) => {
  const { name, loginId, role, category, message } = req.body || {};
  if (!message || !message.trim()) {
    return res.status(400).json({ ok: false, message: "message is required" });
  }
  try {
    await transporter.sendMail({
      from: `"QuickDoc" <${EMAIL_USER}>`,
      to: ADMIN_EMAILS.join(","),
      replyTo: EMAIL_USER,
      subject: `Support request from ${name || "a user"} (${role || "unknown role"})${category ? " — " + category : ""}`,
      html: `
        <h2>Support Request</h2>
        <p><b>From:</b> ${name || "—"} (${role || "—"}, login: ${loginId || "—"})</p>
        ${category ? `<p><b>Topic:</b> ${category}</p>` : ""}
        <p><b>Message:</b></p>
        <p style="white-space:pre-wrap">${(message || "").replace(/</g, "&lt;")}</p>
      `,
    });
    res.json({ ok: true });
  } catch (err) {
    console.log("support-request error:", err.message);
    res.status(500).json({ ok: false, message: "Could not send your message. Please try again." });
  }
});

app.post("/api/notify-appointment-confirmed", async (req, res) => {
  const { appointmentId } = req.body || {};
  if (!appointmentId) {
    return res.status(400).json({ ok: false, message: "appointmentId is required" });
  }

  try {
    const { data: appt, error } = await db
      .from("appointments")
      .select(`
        appointment_date, appointment_time, consult_type,
        patients ( users ( name, email ) ),
        doctors ( users ( name ) ),
        hospitals ( name, address, city )
      `)
      .eq("id", appointmentId)
      .maybeSingle();

    if (error || !appt) {
      return res.status(404).json({ ok: false, message: "Appointment not found" });
    }

    const patientEmail = appt.patients?.users?.email;
    if (!patientEmail) {
      return res.status(400).json({ ok: false, message: "Patient has no email on file" });
    }

    const sent = await sendAppointmentConfirmedEmail({
      to: patientEmail,
      patientName: appt.patients?.users?.name || "Patient",
      doctorName: appt.doctors?.users?.name || "your doctor",
      hospitalName: appt.hospitals?.name || "",
      hospitalAddress: [appt.hospitals?.address, appt.hospitals?.city].filter(Boolean).join(", "),
      date: appt.appointment_date,
      time: appt.appointment_time,
      consultType: appt.consult_type,
    });

    if (!sent) {
      return res.status(500).json({ ok: false, message: "Email could not be sent" });
    }
    res.json({ ok: true });
  } catch (err) {
    console.log("notify-appointment-confirmed error:", err.message);
    res.status(500).json({ ok: false, message: "Could not send confirmation email." });
  }
});

/* 🔹 PRESCRIPTION EMAIL — called from the client right after a doctor
   creates (not edits) a prescription */
app.post("/api/notify-prescription", async (req, res) => {
  const { prescriptionId } = req.body || {};
  if (!prescriptionId) {
    return res.status(400).json({ ok: false, message: "prescriptionId is required" });
  }

  try {
    const { data: rx, error } = await db
      .from("prescriptions")
      .select(`
        diagnosis, medicines, notes,
        patients ( users ( name, email ) ),
        doctors ( users ( name ) )
      `)
      .eq("id", prescriptionId)
      .maybeSingle();

    if (error || !rx) {
      return res.status(404).json({ ok: false, message: "Prescription not found" });
    }

    const patientEmail = rx.patients?.users?.email;
    if (!patientEmail) {
      return res.status(400).json({ ok: false, message: "Patient has no email on file" });
    }

    const sent = await sendPrescriptionEmail({
      to: patientEmail,
      patientName: rx.patients?.users?.name || "Patient",
      doctorName: rx.doctors?.users?.name || "your doctor",
      diagnosis: rx.diagnosis,
      medicines: rx.medicines,
      notes: rx.notes,
    });

    if (!sent) {
      return res.status(500).json({ ok: false, message: "Email could not be sent" });
    }
    res.json({ ok: true });
  } catch (err) {
    console.log("notify-prescription error:", err.message);
    res.status(500).json({ ok: false, message: "Could not send prescription email." });
  }
});

/* 🔹 LAB ORDER EMAIL — called from the client right after a doctor
   creates one or more lab tests on a prescription. Emails the ordering
   doctor's own dedicated lab technician(s) if they have any; otherwise
   falls back to every lab technician at that hospital. */
app.post("/api/notify-lab-order", async (req, res) => {
  const { labTestIds } = req.body || {};
  if (!labTestIds || !labTestIds.length) {
    return res.status(400).json({ ok: false, message: "labTestIds is required" });
  }

  try {
    const { data: tests, error } = await db
      .from("lab_tests")
      .select(`
        test_name, instructions, hospital_id, doctor_id,
        patients ( users ( name ) ),
        doctors ( users ( name ) ),
        hospitals ( name )
      `)
      .in("id", labTestIds);

    if (error || !tests || !tests.length) {
      return res.status(404).json({ ok: false, message: "Lab tests not found" });
    }

    const hospitalId = tests[0].hospital_id;
    const doctorId = tests[0].doctor_id;
    const patientName = tests[0].patients?.users?.name || "a patient";
    const doctorName = tests[0].doctors?.users?.name || "";
    const hospitalName = tests[0].hospitals?.name || "";

    let emails = [];

    if (doctorId) {
      const { data: dedicated } = await db
        .from("lab_techs")
        .select("users ( email )")
        .eq("doctor_id", doctorId);
      emails = (dedicated || []).map(l => l.users?.email).filter(Boolean);
    }

    // No dedicated lab tech for this doctor — notify everyone at the hospital instead.
    if (!emails.length && hospitalId) {
      const { data: labTechs } = await db
        .from("lab_techs")
        .select("users ( email )")
        .eq("hospital_id", hospitalId);
      emails = (labTechs || []).map(l => l.users?.email).filter(Boolean);
    }

    await Promise.all(emails.map(to => sendLabOrderEmail({
      to, patientName, doctorName, hospitalName, tests
    })));

    res.json({ ok: true });
  } catch (err) {
    console.log("notify-lab-order error:", err.message);
    res.status(500).json({ ok: false, message: "Could not notify the lab." });
  }
});

/* 🔹 LAB RESULT EMAIL — called from the client right after a lab
   technician submits a result. Emails both the patient and the doctor. */
app.post("/api/notify-lab-result", async (req, res) => {
  const { labTestId } = req.body || {};
  if (!labTestId) {
    return res.status(400).json({ ok: false, message: "labTestId is required" });
  }

  try {
    const { data: t, error } = await db
      .from("lab_tests")
      .select(`
        test_name, result_summary, result_notes,
        patients ( users ( name, email ) ),
        doctors ( users ( name, email ) )
      `)
      .eq("id", labTestId)
      .maybeSingle();

    if (error || !t) {
      return res.status(404).json({ ok: false, message: "Lab test not found" });
    }

    const patientEmail = t.patients?.users?.email;
    const doctorEmail = t.doctors?.users?.email;
    const patientName = t.patients?.users?.name || "Patient";
    const doctorName = t.doctors?.users?.name || "Doctor";

    const jobs = [];
    if (patientEmail) {
      jobs.push(sendLabResultEmail({
        to: patientEmail, recipientName: patientName, patientName,
        testName: t.test_name, resultSummary: t.result_summary, resultNotes: t.result_notes,
        isPatient: true
      }));
    }
    if (doctorEmail) {
      jobs.push(sendLabResultEmail({
        to: doctorEmail, recipientName: docLabel(doctorName), patientName,
        testName: t.test_name, resultSummary: t.result_summary, resultNotes: t.result_notes,
        isPatient: false
      }));
    }
    await Promise.all(jobs);

    res.json({ ok: true });
  } catch (err) {
    console.log("notify-lab-result error:", err.message);
    res.status(500).json({ ok: false, message: "Could not send result email." });
  }
});

/* 🔹 LAB ADDRESS EMAIL — called from the client when a lab technician
   sends the lab's address to a patient for an imaging test (X-ray, MRI ...). */
app.post("/api/notify-lab-address", async (req, res) => {
  const { labTestId } = req.body || {};
  if (!labTestId) {
    return res.status(400).json({ ok: false, message: "labTestId is required" });
  }

  try {
    const { data: t, error } = await db
      .from("lab_tests")
      .select(`
        test_name, lab_address, lab_address_note,
        patients ( users ( name, email ) )
      `)
      .eq("id", labTestId)
      .maybeSingle();

    if (error || !t || !t.lab_address) {
      return res.status(404).json({ ok: false, message: "Lab test or lab address not found" });
    }

    const patientEmail = t.patients?.users?.email;
    if (patientEmail) {
      await sendLabAddressEmail({
        to: patientEmail,
        patientName: t.patients?.users?.name || "Patient",
        testName: t.test_name,
        labAddress: t.lab_address,
        note: t.lab_address_note
      });
    }
    res.json({ ok: true });
  } catch (err) {
    console.log("notify-lab-address error:", err.message);
    res.status(500).json({ ok: false, message: "Could not send lab address email." });
  }
});

/* ═══════════════════════════════════════════════
   PAYMENTS (Razorpay) — appointments, lab tests, pharmacy orders
   ═══════════════════════════════════════════════ */
const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;

// Public key ID only — safe to expose to the frontend. Key secret never
// leaves this server.
app.get("/api/razorpay-key", (req, res) => {
  if (!RAZORPAY_KEY_ID) {
    return res.json({ ok: false, message: "RAZORPAY_KEY_ID not set in .env" });
  }
  res.json({ ok: true, key_id: RAZORPAY_KEY_ID });
});

const PAYMENT_PURPOSES = new Set(["appointment", "lab_test", "pharmacy_order"]);

// Haversine distance (km) between two lat/lng points.
function distanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Assigns a lab test straight to a lab technician, skipping the shared
// "Pending Orders" pool entirely: the doctor's own dedicated lab tech if
// they have one, otherwise the lab tech at the nearest hospital to where
// the test was ordered. Only runs once a test is ready to be worked on
// (free tests immediately; paid tests once payment clears). Notifies the
// patient once assigned.
async function autoAssignLabTech(labTestId) {
  const { data: test, error: fetchErr } = await db
    .from("lab_tests")
    .select("id, doctor_id, hospital_id, test_name, patient_id, status")
    .eq("id", labTestId)
    .maybeSingle();
  if (fetchErr || !test || test.status !== "ordered") return { ok: false };

  let labTechId = null;

  if (test.doctor_id) {
    const { data: dedicated } = await db
      .from("lab_techs")
      .select("id")
      .eq("doctor_id", test.doctor_id)
      .limit(1);
    if (dedicated && dedicated.length) labTechId = dedicated[0].id;
  }

  if (!labTechId) {
    // No dedicated lab tech for this doctor — fall back to the nearest
    // lab tech by hospital location.
    const { data: orderHospital } = await db
      .from("hospitals")
      .select("latitude, longitude")
      .eq("id", test.hospital_id)
      .maybeSingle();

    const { data: allTechs } = await db
      .from("lab_techs")
      .select("id, hospitals(latitude, longitude)");

    if (orderHospital?.latitude != null && orderHospital?.longitude != null && allTechs?.length) {
      let best = null;
      let bestDist = Infinity;
      for (const t of allTechs) {
        const h = t.hospitals;
        if (h?.latitude == null || h?.longitude == null) continue;
        const d = distanceKm(orderHospital.latitude, orderHospital.longitude, h.latitude, h.longitude);
        if (d < bestDist) {
          bestDist = d;
          best = t.id;
        }
      }
      labTechId = best;
    }
    // No usable coordinates on either side — leave labTechId null rather
    // than guess; the test stays in "ordered" status so it doesn't get
    // silently lost (see caller / dashboard "awaiting payment" counter).
  }

  if (!labTechId) return { ok: false, message: "No nearby lab technician available to assign." };

  await db
    .from("lab_tests")
    .update({ status: "assigned", assigned_lab_tech_id: labTechId, updated_at: new Date().toISOString() })
    .eq("id", labTestId);

  const { data: patientRow } = await db
    .from("patients")
    .select("users(login_id)")
    .eq("id", test.patient_id)
    .maybeSingle();
  const loginId = patientRow?.users?.login_id;
  if (loginId) {
    await db.from("notifications").insert({
      recipient_login_id: loginId,
      type: "lab_assigned",
      title: "Lab technician assigned",
      body: `A lab technician has been assigned for your ${test.test_name} — they'll be in touch to visit.`,
      related_page: "patient-lab-tests",
    });
  }

  return { ok: true, labTechId };
}

// Creates a Razorpay order and a matching "created" row in our own
// payments table. Called right before opening the Razorpay checkout modal.
app.post("/api/payments/create-order", async (req, res) => {
  const { purpose, referenceId, patientId, amount } = req.body || {};

  if (!PAYMENT_PURPOSES.has(purpose)) {
    return res.json({ ok: false, message: "Invalid payment purpose." });
  }
  const amountNum = Number(amount);
  if (!referenceId || !patientId || !amountNum || amountNum <= 0) {
    return res.json({ ok: false, message: "Missing or invalid payment details." });
  }
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return res.json({ ok: false, message: "Razorpay is not configured on the server yet." });
  }

  try {
    const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64");
    const rpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Basic ${auth}` },
      body: JSON.stringify({
        amount: Math.round(amountNum * 100), // Razorpay expects paise
        currency: "INR",
        receipt: `${purpose}_${referenceId}`.slice(0, 40),
        notes: { purpose, referenceId, patientId },
      }),
    });
    const rpOrder = await rpRes.json();
    if (!rpRes.ok) {
      console.error("Razorpay order creation failed:", rpOrder);
      return res.json({ ok: false, message: rpOrder?.error?.description || "Could not create payment order." });
    }

    const { data: payment, error: dbErr } = await db.from("payments").insert({
      purpose, reference_id: referenceId, patient_id: patientId,
      amount: amountNum, currency: "INR",
      status: "created", razorpay_order_id: rpOrder.id,
    }).select("id").single();

    if (dbErr) {
      console.error("payments insert failed:", dbErr.message);
      return res.json({ ok: false, message: "Could not record payment order." });
    }

    res.json({ ok: true, order_id: rpOrder.id, amount: rpOrder.amount, currency: rpOrder.currency, payment_id: payment.id });
  } catch (err) {
    console.error("create-order error:", err);
    res.json({ ok: false, message: "Payment order creation failed." });
  }
});

// Called after Razorpay's checkout modal reports success. Verifies the
// HMAC signature server-side (never trust the client alone) before
// marking the payment — and the underlying appointment/lab test/pharmacy
// order — as paid.
app.post("/api/payments/verify", async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.json({ ok: false, message: "Missing payment verification details." });
  }
  if (!RAZORPAY_KEY_SECRET) {
    return res.json({ ok: false, message: "Razorpay is not configured on the server yet." });
  }

  const expectedSignature = crypto
    .createHmac("sha256", RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");

  if (expectedSignature !== razorpay_signature) {
    console.warn("Payment signature mismatch for order", razorpay_order_id);
    await db.from("payments").update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("razorpay_order_id", razorpay_order_id);
    return res.json({ ok: false, message: "Payment verification failed." });
  }

  const { data: payment, error: fetchErr } = await db.from("payments")
    .select("*").eq("razorpay_order_id", razorpay_order_id).maybeSingle();
  if (fetchErr || !payment) {
    return res.json({ ok: false, message: "Payment record not found." });
  }

  await db.from("payments").update({
    status: "paid",
    razorpay_payment_id, razorpay_signature,
    updated_at: new Date().toISOString(),
  }).eq("id", payment.id);

  // Reflect the paid status onto the underlying record too, where relevant.
  if (payment.purpose === "lab_test") {
    await db.from("lab_tests").update({ fee: payment.amount }).eq("id", payment.reference_id);
    // Payment cleared — assign straight to a lab tech instead of dropping
    // it into the shared "Pending Orders" pool.
    await autoAssignLabTech(payment.reference_id);
  } else if (payment.purpose === "pharmacy_order") {
    await db.from("pharmacy_orders").update({ total_amount: payment.amount }).eq("id", payment.reference_id);
  }
  // appointments needs no update — payments.status='paid' joined by
  // reference_id is the source of truth already.

  res.json({ ok: true, purpose: payment.purpose, referenceId: payment.reference_id });
});

// Called right after a FREE lab test (fee = 0) is ordered — there's no
// payment step to wait for, so assign it immediately.
app.post("/api/lab-tests/auto-assign", async (req, res) => {
  const { labTestId } = req.body || {};
  if (!labTestId) return res.json({ ok: false, message: "Missing labTestId." });
  const result = await autoAssignLabTech(labTestId);
  res.json(result);
});

app.listen(PORT, () => {
  startReminders({ db, transporter, from: `"QuickDoc" <${EMAIL_USER}>` });
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});