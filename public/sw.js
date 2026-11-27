/* QuickDoc service worker — makes the site installable and the app shell load fast.
   It never caches API calls, logins or anything cross-origin (Supabase, Razorpay...),
   so patients always see live medical data. Bump VERSION to force an update. */
const VERSION = 'quickdoc-v1';
const SHELL = ['/', '/manifest.webmanifest', '/app-config.js', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;       // only our own GETs
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return; // never cache data/auth

  // Pages: network first (so deploys show up), fall back to the cached shell when offline.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone(); caches.open(VERSION).then((c) => c.put('/', copy)); return res;
    }).catch(() => caches.match('/').then((r) => r || new Response('You are offline. Please reconnect to use QuickDoc.', { status: 503, headers: { 'Content-Type': 'text/plain' } }))));
    return;
  }
  // Static assets: stale-while-revalidate.
  e.respondWith(caches.match(req).then((cached) => {
    const net = fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); } return res; }).catch(() => cached);
    return cached || net;
  }));
});
