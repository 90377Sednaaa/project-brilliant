/* Project Brilliant offline shell. Cache-first for immutable hashed/engine assets,
 * stale-while-revalidate for unhashed static assets (icons, badges, pieces, avatars, sounds),
 * network-first for HTML navigations, never cache cross-origin API/dataset calls. */
const CACHE = 'pb-shell-v18';
const IS_LOCAL_HOST =
  self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1';

const CORE = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/pwa-192.png',
  '/icons/pwa-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll(CORE).catch(() => undefined)
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      // Only retire old app-shell caches. Never delete third-party caches such as
      // transformers.js / Kokoro model weights (transformers-cache) or Piper OPFS data.
      Promise.all(
        keys
          .filter((k) => k.startsWith('pb-shell-') && k !== CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // HTML navigations: network-first so fresh deploys win, offline falls back to cache.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('/index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('/index.html').then((r) => r || caches.match('/')))
    );
    return;
  }

  // Next.js chunks: network-first on localhost so dev edits never hydrate against stale
  // Turbopack bundles; cache-first in production where chunk filenames are content-hashed.
  if (url.pathname.startsWith('/_next/static/')) {
    if (IS_LOCAL_HOST) {
      event.respondWith(
        fetch(req).catch(() => caches.match(req))
      );
      return;
    }
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy).catch(() => undefined)).catch(() => undefined);
          }
          return res;
        });
      })
    );
    return;
  }

  // Lazy-cached Stockfish engine binaries and immutable static assets: cache-first.
  if (
    url.pathname.startsWith('/engine/') ||
    url.pathname.startsWith('/pieces/') ||
    url.pathname.startsWith('/sounds/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/badges/') ||
    url.pathname.startsWith('/avatars/')
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy).catch(() => undefined)).catch(() => undefined);
          }
          return res;
        });
      })
    );
    return;
  }

  // Unhashed same-origin static assets (badges, icons, avatars, pieces, sounds):
  // stale-while-revalidate so deployed asset fixes reach returning users cleanly.
  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(req).then((cached) => {
        const networkFetch = fetch(req, { cache: 'no-cache' })
          .then((res) => {
            if (res.ok && res.type === 'basic') {
              cache.put(req, res.clone());
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    )
  );
});
