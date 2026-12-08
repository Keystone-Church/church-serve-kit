// Serve offline cache. setup/apply.mjs changes CACHE each time you apply settings, so devices pick up changes.
const CACHE = 'kms-kit-mxf4a4hz';
const PRECACHE = ["./", "config.js", "church.js", "assets/apple-touch-180.png", "assets/icon-192.png", "assets/icon-512.png", "assets/icon-maskable-512.png", "assets/shield-180.png", "assets/shield-32.png", "assets/shield-512.png", "assets/shield-64.png", "fb.js", "fonts/archivo-black.woff2", "fonts/fonts.css", "fonts/inter-400.woff2", "fonts/inter-500.woff2", "fonts/inter-600.woff2", "fonts/inter-700.woff2", "fonts/inter-800.woff2", "manifest.webmanifest", "vendor/jspdf.umd.min.js", "vendor/jszip.min.js", "vendor/pdf.min.js", "vendor/pdf.worker.min.js"];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kms-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // Firebase, Google: straight to the network
  // the app's own code: always the newest from the network (cached copy only when offline), so files never mix versions
  const isPage = e.request.mode === 'navigate' || /\.(html|js|css|json|webmanifest)$/.test(u.pathname) && !u.pathname.includes('/vendor/');
  // the kids check-in page is its own page: never store it as the app's start page
  const navKey = /\/(checkin(\.html)?|kids)$/.test(u.pathname) ? 'checkin.html' : './';
  if (isPage) {
    // network first so updates arrive; the cached copy when offline
    e.respondWith((e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request.mode === 'navigate' ? navKey : e.request, c)); } return r; })
      .catch(() => caches.match(e.request.mode === 'navigate' ? navKey : e.request, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok && r.type === 'basic') { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); } return r; })));
});
