#!/usr/bin/env node
/* Adds the Android permissions QuickDoc needs (location for SOS/nearby hospitals,
   camera + microphone for video consults). Safe to run repeatedly.
   Usage: node scripts/patch-android.js [--if-present] */
const fs = require("fs");
const path = require("path");

const manifest = path.join(__dirname, "..", "android", "app", "src", "main", "AndroidManifest.xml");
if (!fs.existsSync(manifest)) {
  if (process.argv.includes("--if-present")) process.exit(0);
  console.error("android/ not found. Run `npm run add:android` first.");
  process.exit(1);
}

let xml = fs.readFileSync(manifest, "utf8");
const perms = [
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_COARSE_LOCATION",
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
  "android.permission.POST_NOTIFICATIONS", // medicine reminders (Android 13+)
];
const features = [
  ["android.hardware.camera", "false"],
  ["android.hardware.location.gps", "false"],
  ["android.hardware.telephony", "false"],
];

let added = [];
let block = "";
for (const p of perms) if (!xml.includes(`"${p}"`)) { block += `    <uses-permission android:name="${p}" />\n`; added.push(p.split(".").pop()); }
for (const [f, req] of features) if (!xml.includes(`"${f}"`)) { block += `    <uses-feature android:name="${f}" android:required="${req}" />\n`; added.push(f.split(".").slice(-1)[0]); }

if (block) {
  if (!xml.includes("</manifest>")) { console.error("Unexpected manifest format."); process.exit(1); }
  xml = xml.replace("</manifest>", `\n    <!-- Added by scripts/patch-android.js -->\n${block}</manifest>`);
  fs.writeFileSync(manifest, xml);
  console.log("✔ AndroidManifest.xml updated: " + added.join(", "));
} else {
  console.log("✔ AndroidManifest.xml already has the required permissions");
}
