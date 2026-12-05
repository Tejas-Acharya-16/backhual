// Offline support: keep the app shell on the phone so the dispatcher can work without signal.
// Map tiles and Leaflet come from the network and are not cached; the app falls back to its own map.
const CACHE = 'backhaul-v3';
const SHELL = [
  './', './index.html', './proof.html', './manifest.webmanifest',
  './app/style.css', './app/main.js', './app/voice.js', './app/i18n.js', './app/map.js', './app/proof.js', './app/results.json', './app/guarantee.json', './app/icon-192.png', './app/icon-512.png',
  './engine/index.js', './engine/corridor.js', './engine/kolar.js', './engine/route.js', './engine/model.js', './engine/fare.js', './engine/ledger.js', './engine/rng.js',
  './harness/scenarios.js',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Network first so updates arrive; fall back to the cached copy when offline.
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
