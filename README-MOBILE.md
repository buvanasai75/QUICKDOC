# QuickDoc as a phone app

You get **two** ways to put QuickDoc on phones. Do Step 1 either way.

| | Installable website (PWA) | Real Android / iOS app |
|---|---|---|
| Effort | Almost none | About an hour the first time |
| Play Store / App Store | No | Yes |
| Install | "Add to Home screen" in the browser | APK file or store listing |

---

## Step 1 — Put your servers online (required)

A phone can't reach `localhost`, so the Express server and the chatbot both need a public **https** address.
Any Node/Python host works (Render, Railway, Fly.io, a VPS).

**Express server** (`server.js`): start command `npm start`. Set these environment variables on the host
(copy the *values* from your local `.env`, never commit that file):

`SUPABASE_URL` `SUPABASE_KEY` `SESSION_SECRET` `ADMIN_PIN` `EMAIL_USER` `EMAIL_PASS`
`GOOGLE_CLIENT_ID` `GOOGLE_CLIENT_SECRET` `RAZORPAY_KEY_ID` `RAZORPAY_KEY_SECRET` `GROQ_API_KEY` `GEMINI_API_KEY`

Also set `PORT` only if your host requires it, and:
- `GOOGLE_CALLBACK_URL=https://YOUR-SERVER/auth/google/callback` (and add the same URL in Google Cloud Console → Credentials → Authorized redirect URIs)
- `ALLOWED_ORIGINS=https://your-website-domain` (only if the website is served from a *different* domain than the server)

**Chatbot** (`chatbot-backend`): `pip install -r requirements.txt`, start with
`uvicorn main:app --host 0.0.0.0 --port $PORT`, env vars `GROQ_API_KEY GOOGLE_MAPS_API_KEY SUPABASE_URL SUPABASE_KEY`.

Free hosting tiers go to sleep after inactivity, so the first request after a pause can take ~30 s. Use a paid plan for real patients.

> **Rotate your keys first.** The keys in the zip you shared are exposed. Generate new ones before deploying.

---

## Option A — Installable website (PWA)

Already done. Once the site is on https, open it on a phone:
- **Android Chrome:** menu → *Install app*
- **iPhone Safari:** Share → *Add to Home Screen*

It opens full-screen with the QuickDoc icon. It still needs internet for data (it caches only the app shell, never medical data).

---

## Option B — Real Android app (APK / Play Store)

Needs: **Node 22+**, **Android Studio** (includes the Android SDK and Java).

```bash
cd mobile
cp .env.example .env          # then edit: QD_API_URL=https://YOUR-SERVER  (and QD_CHATBOT_URL)
npm install
npm run add:android           # creates android/ and adds the camera, mic and location permissions
npm run icons                 # generates the launcher icon and splash screens from mobile/assets
npm run android               # opens Android Studio
```

In Android Studio: plug in a phone (USB debugging on) or start an emulator, then press **Run ▶**.
To make an installable file: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
For the Play Store: **Build → Generate Signed Bundle** (.aab), keep the signing key safe, and pay Google's one-time developer fee.

After you change the website code, run `npm run sync` inside `mobile/` and re-run the app.
Change `appId` in `mobile/capacitor.config.json` (`com.quickdoc.app`) to your own reverse-domain name **before** publishing; it can't change later.

## Option C — iOS app

Needs a **Mac with Xcode** and an Apple Developer account (paid yearly).
`cd mobile && npm install && npm run add:ios && npm run icons && npm run ios`.
Then add these to `ios/App/App/Info.plist`: `NSLocationWhenInUseUsageDescription`, `NSCameraUsageDescription`, `NSMicrophoneUsageDescription` (short sentences telling the user why).

---

## What behaves differently inside the app

- **Google sign-in is hidden.** It relies on a browser redirect, which doesn't work in an app. Patients use Login ID + password. (Can be added later with the Capacitor Browser plugin + a deep link.)
- **Video consults** use Jitsi inside the web view. It needs the camera/mic permission prompt, and on some phones the call may be unreliable. Test on real devices before launch.
- **Razorpay** opens inside the app. Test a real small payment, especially UPI.
- **Emergency (108/112), SMS and WhatsApp buttons** open the phone's dialer / messaging apps.
- **Medicine reminders in the app** use the phone's own scheduled notifications (`@capacitor/local-notifications`). The app schedules the next 3 days every time it is opened, so **patients need to open QuickDoc at least every few days**. Android 13+ asks for notification permission the first time. On some phones, battery saver can delay notifications by a few minutes. Emails (from the server) are the backup. True push notifications (Firebase) are not included.
- **Appointment reminders and refill alerts** are sent by email from the server.

## Test checklist before you publish

1. Sign in as patient, doctor, lab and pharmacy on a real phone.
2. Book, reschedule and cancel an appointment.
3. Pay a small amount through Razorpay.
4. Start and join a video call.
5. Tap SOS and allow location.
6. Set a medicine reminder 2 minutes ahead, close the app, and confirm the phone notification arrives.
7. Download a prescription PDF and a receipt (check where the file lands on the phone).
8. Turn off Wi-Fi and confirm the app shows a sensible error instead of a blank screen.
