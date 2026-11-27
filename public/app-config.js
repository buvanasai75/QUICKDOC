/* Where the app finds its servers.
   - Website / PWA served by your Express server: leave both values EMPTY / default (same origin).
   - Phone app (Capacitor): mobile/scripts/prepare-www.js overwrites this file with your deployed URLs. */
window.QD_API_BASE = '';                              // e.g. 'https://quickdoc-api.onrender.com'
window.QD_CHATBOT_URL = 'http://127.0.0.1:8000';      // e.g. 'https://quickdoc-bot.onrender.com'
window.apiUrl = function (path) { return (window.QD_API_BASE || '').replace(/\/+$/, '') + path; };

// Running inside the Android/iOS app shell?
window.QD_IS_NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
if (window.QD_IS_NATIVE) document.documentElement.classList.add('is-native');
