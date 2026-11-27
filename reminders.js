/* ================== ⏰ APPOINTMENT REMINDERS ==================
   Emails the patient 24 hours and 1 hour before a CONFIRMED appointment.
   Runs every 15 minutes via node-cron. Times are treated as India time
   (Asia/Kolkata, UTC+05:30), which is how patients enter them.

   Run once by hand for testing:   node reminders.js
*/
const cron = require("node-cron");

const TZ = "Asia/Kolkata";
const IST_OFFSET = "+05:30";

const H = 60 * 60 * 1000;
const M = 60 * 1000;

const escapeHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const docLabel = (name) => {
  const n = (name || "").trim();
  if (!n) return "your doctor";
  return /^dr\.?\s/i.test(n) ? n : `Dr. ${n}`;
};

// "2026-10-01" + "14:30" or "14:30:00" -> Date, or null when there's no time (home visits).
function appointmentStart(date, time) {
  if (!date || !time) return null;
  const d = new Date(`${date}T${String(time).slice(0, 5)}:00${IST_OFFSET}`);
  return isNaN(d) ? null : d;
}

// Decides which reminder (if any) is due right now.
//  - 24h reminder: appointment starts in (23h, 24h]
//  - 1h reminder : appointment starts in (20min, 60min]
// Windows are wider than the 15-minute tick, so a reminder can't be skipped;
// the *_sent_at columns stop duplicates.
function dueReminder(appt, now = new Date()) {
  const start = appointmentStart(appt.appointment_date, appt.appointment_time);
  if (!start) return null;
  const until = start - now;
  if (!appt.reminder_1h_sent_at && until > 20 * M && until <= 1 * H) return "1h";
  if (!appt.reminder_24h_sent_at && until > 23 * H && until <= 24 * H) return "24h";
  return null;
}

function buildEmail(kind, appt) {
  const patient = escapeHtml(appt.patients?.users?.name || "there");
  const doctor = escapeHtml(docLabel(appt.doctors?.users?.name));
  const hospital = escapeHtml(appt.hospitals?.name || "");
  const address = escapeHtml([appt.hospitals?.address, appt.hospitals?.city].filter(Boolean).join(", "));
  const date = escapeHtml(appt.appointment_date);
  const time = escapeHtml(String(appt.appointment_time).slice(0, 5));
  const video = appt.consult_type === "video";
  const when = kind === "1h" ? "in about 1 hour" : "tomorrow";

  const where = video
    ? "<li><b>Type:</b> Video consult — open QuickDoc and join a few minutes early.</li>"
    : `<li><b>Where:</b> ${hospital}${address ? ` (${address})` : ""}</li>`;

  return {
    subject: `Reminder: appointment with ${docLabel(appt.doctors?.users?.name)} ${when}`,
    html: `
      <h2>Appointment Reminder ⏰</h2>
      <p>Hi ${patient},</p>
      <p>This is a reminder that you have an appointment <b>${when}</b>.</p>
      <ul>
        <li><b>Doctor:</b> ${doctor}</li>
        <li><b>Date:</b> ${date}</li>
        <li><b>Time:</b> ${time}</li>
        ${where}
      </ul>
      <p>${video ? "Keep a stable internet connection ready." : "Please arrive a few minutes early and carry any previous reports."}</p>
      <p>— QuickDoc</p>`,
  };
}

async function runReminderCheck({ db, transporter, from, now = new Date() }) {
  // Only look at today and the next 2 days (IST) — the 24h window can cross midnight.
  const day = (offset) =>
    new Date(now.getTime() + offset * 24 * H).toLocaleDateString("en-CA", { timeZone: TZ });

  const { data: appts, error } = await db
    .from("appointments")
    .select(`
      id, appointment_date, appointment_time, consult_type,
      reminder_24h_sent_at, reminder_1h_sent_at,
      patients ( users ( name, email ) ),
      doctors ( users ( name ) ),
      hospitals ( name, address, city )
    `)
    .eq("status", "confirmed")
    .gte("appointment_date", day(0))
    .lte("appointment_date", day(2));

  if (error) {
    console.error("[reminders] query failed:", error.message);
    return { sent: 0 };
  }

  let sent = 0;
  for (const appt of appts || []) {
    const kind = dueReminder(appt, now);
    if (!kind) continue;

    const to = appt.patients?.users?.email;
    if (!to) continue;

    const column = kind === "1h" ? "reminder_1h_sent_at" : "reminder_24h_sent_at";

    // Claim first (only succeeds if still unsent) so two server instances
    // can't both email the same patient.
    const { data: claimed } = await db
      .from("appointments")
      .update({ [column]: new Date().toISOString() })
      .eq("id", appt.id)
      .is(column, null)
      .select("id");
    if (!claimed || claimed.length === 0) continue;

    try {
      const { subject, html } = buildEmail(kind, appt);
      await transporter.sendMail({ from, to, subject, html });
      sent++;
      console.log(`[reminders] ${kind} reminder sent for appointment ${appt.id}`);
    } catch (err) {
      console.error(`[reminders] email failed for ${appt.id}:`, err.message);
      // Release the claim so the next tick retries.
      await db.from("appointments").update({ [column]: null }).eq("id", appt.id);
    }
  }
  return { sent };
}


/* ================== 💊 MEDICINE REMINDERS + REFILL ALERTS ==================
   Every 5 minutes: email patients the doses due in the next 5 minutes, and warn them
   once when a medicine is running low. Patients can switch emails off per medicine.
   Dose times are India time. A unique row in medicine_dose_logs "claims" each dose,
   so a dose is never emailed twice (even with several server instances). */

const istDate = (d) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const addDays = (dateStr, n) => { const d = new Date(dateStr + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 864e5);

// 'low' | 'out' | null. Same rule as the app: warn when <= N days of stock remain,
// unless the stock already covers the rest of the course.
function refillLevel(r, today) {
  if (r.stock_left == null) return null;
  const perDay = Math.max((r.times || []).length, 1);
  const stock = Number(r.stock_left);
  if (r.end_date && r.end_date < today) return null;
  if (r.end_date && stock >= (daysBetween(today, r.end_date) + 1) * perDay) return null;
  if (stock <= 0) return "out";
  return stock <= perDay * (r.stock_alert_days || 3) ? "low" : null;
}

// Doses of one reminder that fall in (-1 min, +5 min] from `now`.
function dueDoses(r, now) {
  const out = [];
  const today = istDate(now);
  for (const date of [today, addDays(today, 1)]) {            // tomorrow covers doses at 00:00-00:05
    if (r.start_date > date || (r.end_date && r.end_date < date)) continue;
    for (const t of r.times || []) {
      if (!/^\d{2}:\d{2}$/.test(t)) continue;
      const diff = new Date(`${date}T${t}:00${IST_OFFSET}`) - now;
      if (diff > -60 * 1000 && diff <= 5 * M) out.push({ date, time: t });
    }
  }
  return out;
}

const who = (r) => (r.family_members?.name ? ` <i>(for ${escapeHtml(r.family_members.name)})</i>` : "");

async function runMedicineCheck({ db, transporter, from, now = new Date() }) {
  const today = istDate(now);
  const { data: rows, error } = await db
    .from("medicine_reminders")
    .select("*, patients ( users ( name, email ) ), family_members ( name )")
    .eq("active", true)
    .lte("start_date", addDays(today, 1))
    .or(`end_date.is.null,end_date.gte.${today}`);
  if (error) { console.error("[medicine] query failed:", error.message); return { doses: 0, refills: 0 }; }

  const byEmail = {};   // email -> { name, doses: [], claimed: [], refills: [], refillIds: [] }
  const bucket = (r) => {
    const email = r.patients?.users?.email;
    if (!email) return null;
    return (byEmail[email] ||= { name: r.patients?.users?.name || "there", doses: [], claimed: [], refills: [], refillIds: [] });
  };

  for (const r of rows || []) {
    // --- dose reminders
    if (r.email_enabled) {
      for (const d of dueDoses(r, now)) {
        const b = bucket(r); if (!b) break;
        const { error: claimErr } = await db.from("medicine_dose_logs").insert({
          reminder_id: r.id, dose_date: d.date, dose_time: d.time, status: "reminded", emailed_at: new Date().toISOString(),
        });
        if (claimErr) continue;                                // already claimed/acted on -> skip
        b.doses.push({ r, time: d.time });
        b.claimed.push({ reminder_id: r.id, dose_date: d.date, dose_time: d.time });
      }
    }
    // --- refill alerts (once per low-stock spell)
    const level = refillLevel(r, today);
    if (level && !r.refill_emailed_at && r.email_enabled !== false) {
      const b = bucket(r); if (!b) continue;
      const { data: got } = await db.from("medicine_reminders")
        .update({ refill_emailed_at: new Date().toISOString() }).eq("id", r.id).is("refill_emailed_at", null).select("id");
      if (got && got.length) { b.refills.push({ r, level }); b.refillIds.push(r.id); }
    }
  }

  let doses = 0, refills = 0;
  for (const [email, b] of Object.entries(byEmail)) {
    if (!b.doses.length && !b.refills.length) continue;
    try {
      const parts = [];
      if (b.doses.length) {
        parts.push(`<h2>💊 Time for your medicine</h2><ul>${b.doses.map(({ r, time }) =>
          `<li><b>${escapeHtml(r.medicine_name)}</b>${r.dosage ? ` — ${escapeHtml(r.dosage)}` : ""} at ${escapeHtml(time)}${who(r)}${r.instructions ? `<br><small>${escapeHtml(r.instructions)}</small>` : ""}</li>`).join("")}</ul>
          <p>Open QuickDoc and tap <b>Taken</b> so your refill count stays accurate.</p>`);
      }
      if (b.refills.length) {
        parts.push(`<h2>🛒 Time to refill</h2><ul>${b.refills.map(({ r, level }) => {
          const per = Math.max((r.times || []).length, 1);
          return `<li><b>${escapeHtml(r.medicine_name)}</b>${who(r)} — ${level === "out" ? "you have run out" : `about ${Math.floor(r.stock_left / per)} day(s) left`}</li>`;
        }).join("")}</ul><p>You can reorder from your pharmacy in QuickDoc → <b>Medicine Reminders</b>.</p>`);
      }
      const subject = b.doses.length
        ? `Time to take: ${[...new Set(b.doses.map((d) => d.r.medicine_name))].join(", ")}`
        : `Refill reminder: ${b.refills.map((x) => x.r.medicine_name).join(", ")}`;
      await transporter.sendMail({ from, to: email, subject,
        html: `<p>Hi ${escapeHtml(b.name)},</p>${parts.join("")}<p style="color:#64748b;font-size:12px">You can turn these emails off for any medicine in QuickDoc → Medicine Reminders. This is a reminder only, not medical advice.</p><p>— QuickDoc</p>` });
      doses += b.doses.length; refills += b.refills.length;
      console.log(`[medicine] emailed ${b.doses.length} dose(s), ${b.refills.length} refill alert(s)`);
    } catch (err) {
      console.error("[medicine] email failed:", err.message);
      for (const c of b.claimed)   // release claims so the next tick retries
        await db.from("medicine_dose_logs").delete().eq("reminder_id", c.reminder_id).eq("dose_date", c.dose_date).eq("dose_time", c.dose_time);
      for (const id of b.refillIds) await db.from("medicine_reminders").update({ refill_emailed_at: null }).eq("id", id);
    }
  }
  return { doses, refills };
}

function startReminders({ db, transporter, from }) {
  if (process.env.REMINDERS_ENABLED === "false") {
    console.log("[reminders] disabled (REMINDERS_ENABLED=false)");
    return;
  }
  let running = false;
  cron.schedule(
    "*/15 * * * *",
    async () => {
      if (running) return; // don't overlap if a run is slow
      running = true;
      try { await runReminderCheck({ db, transporter, from }); }
      catch (err) { console.error("[reminders] run error:", err.message); }
      finally { running = false; }
    },
    { timezone: TZ }
  );
  let medRunning = false;
  cron.schedule(
    "*/5 * * * *",
    async () => {
      if (medRunning) return;
      medRunning = true;
      try { await runMedicineCheck({ db, transporter, from }); }
      catch (err) { console.error("[medicine] run error:", err.message); }
      finally { medRunning = false; }
    },
    { timezone: TZ }
  );
  console.log("[reminders] scheduler started (appointments every 15 min, medicines every 5 min)");
}

module.exports = { startReminders, runReminderCheck, dueReminder, appointmentStart, buildEmail, runMedicineCheck, dueDoses, refillLevel };

// `node reminders.js` → run one check immediately.
if (require.main === module) {
  require("dotenv").config();
  const nodemailer = require("nodemailer");
  const { createClient } = require("@supabase/supabase-js");
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });
  const from = `"QuickDoc" <${process.env.EMAIL_USER}>`;
  Promise.all([runReminderCheck({ db, transporter, from }), runMedicineCheck({ db, transporter, from })])
    .then(([a, m]) => { console.log("Done:", { appointments: a, medicines: m }); process.exit(0); });
}
