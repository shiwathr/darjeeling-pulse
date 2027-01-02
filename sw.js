const CACHE_NAME = 'darjeeling-pulse-shell-v18';
const STATIC_ASSETS = [
  './',
  './index.html',
  './styles.css?v=17',
  './app.js?v=17',
  './firebase-sync.js?v=17',
  './terrain-3d.js?v=17',
  './firebase-applet-config.json',
  './about.html',
  './buildings.html',
  './buildings.js?v=18',
  './data/buildings.json',
  './manifest.json',
  './assets/pulse-logo-192.png',
  './assets/pulse-logo.png',
  './data/routes.geojson'
];

// Version-pinned libraries the app needs to start; safe to cache because their URLs never change content
const LIBRARY_ASSETS = [
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js',
  'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/controls/OrbitControls.js',
  'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js',
  'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all([
        cache.addAll(STATIC_ASSETS),
        // A CDN hiccup must not block the install
        Promise.allSettled(LIBRARY_ASSETS.map((url) => cache.add(url)))
      ]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (LIBRARY_ASSETS.includes(req.url)) {
    event.respondWith(caches.match(req.url, { ignoreVary: true }).then((cached) => cached || fetch(req)));
    return;
  }
  // Never cache live Firebase, weather, or map tile API requests
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML/CSS/JS so updates always arrive immediately
  const isCode = /\.(html|css|js|mjs|json)$/.test(url.pathname) || url.pathname === '/';
  if (isCode) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
          return cached || Response.error();
        })
    );
    return;
  }

  // Cache-first for static icons & bundled GeoJSON
  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, copy));
      }
      return res;
    }))
  );
});
