#!/usr/bin/env node
/* Copies ../public -> ./www and points the copy at your deployed servers.
   Reads QD_API_URL / QD_CHATBOT_URL from the environment or from mobile/.env */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const src = path.join(root, "..", "public");
const out = path.join(root, "www");

// tiny .env reader (no dependency)
const envFile = path.join(root, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

function cleanUrl(name, required) {
  const v = (process.env[name] || "").trim().replace(/\/+$/, "");
  if (!v) {
    if (required) fail(`${name} is not set.\n  Create mobile/.env (see .env.example) with your deployed server address.`);
    return "";
  }
  let u;
  try { u = new URL(v); } catch { fail(`${name} "${v}" is not a valid URL.`); }
  if (u.protocol !== "https:") fail(`${name} must start with https:// (Android and iOS block plain http). Got: ${v}`);
  if (/^(localhost|127\.|10\.|192\.168\.)/.test(u.hostname)) fail(`${name} points to ${u.hostname}, which a phone can't reach. Deploy the server first.`);
  return v;
}
function fail(msg) { console.error("\n✖ " + msg + "\n"); process.exit(1); }

const api = cleanUrl("QD_API_URL", true);
const bot = cleanUrl("QD_CHATBOT_URL", false);

if (!fs.existsSync(path.join(src, "index.html"))) fail(`Can't find ${src}/index.html`);
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true, filter: (p) => path.basename(p) !== "sw.js" }); // no service worker in the app

const cfgPath = path.join(out, "app-config.js");
let cfg = fs.readFileSync(cfgPath, "utf8");
cfg = cfg.replace(/window\.QD_API_BASE\s*=\s*'[^']*'/, `window.QD_API_BASE = ${JSON.stringify(api)}`);
if (bot) cfg = cfg.replace(/window\.QD_CHATBOT_URL\s*=\s*'[^']*'/, `window.QD_CHATBOT_URL = ${JSON.stringify(bot)}`);
fs.writeFileSync(cfgPath, cfg);

console.log(`✔ www/ ready  (server: ${api}${bot ? ", chatbot: " + bot : ", chatbot: not set"})`);
