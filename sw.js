const CACHE_NAME = 'darjeeling-pulse-shell-v14';
const STATIC_ASSETS = [
  './',
  './about.html',
  './manifest.json',
  './assets/pulse-logo-192.png',
  './assets/pulse-logo.png',
  './data/routes.geojson'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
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
        .catch(() => caches.match(req))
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
