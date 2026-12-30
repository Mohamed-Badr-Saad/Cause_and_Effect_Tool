// C&E Explorer offline worker.
// The whole app is one file (index.html), so caching it plus the manifest and icons is enough to run with no network.
// Network first: when online the newest version is always fetched (past the browser's HTTP cache) and cached;
// when offline the cached copy is served. version.json is never cached: the app reads it to spot a new deployment.
// Imported C&E data is not here: it lives in the browser's IndexedDB and never leaves the device.
const CACHE = 'ce-explorer-v3';
const SHELL = ['./index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png',
  './icons/maskable-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('/sw.js')) return; // straight to the network
  const nav = req.mode === 'navigate';
  e.respondWith(
    (nav ? fetch(url.href, { cache: 'no-store', credentials: 'same-origin' }) : fetch(req, { cache: 'no-cache' }))
      .then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(nav ? './index.html' : req, copy));
        }
        return res;
      })
      // offline: the page last fetched (always kept as ./index.html), else whatever was stored for this request
      .catch(async () => (nav && (await caches.match('./index.html'))) || (await caches.match(req)) || Response.error()),
  );
});
