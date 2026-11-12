/* Service worker PWA — L7 refonte.
   Stratégie sobre : cache-first sur les assets statiques Expo (fingerprintés),
   network-first sur le reste (données toujours fraîches pour une app d'argent).
   Aucune réponse API n'est mise en cache — l'état financier doit être réel. */
const STATIC_CACHE = 'sendbid-static-v1';
const STATIC_RE = /\/(_expo|assets)\//;

self.addEventListener('install', (e) => { self.skipWaiting(); });

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  if (STATIC_RE.test(url.pathname)) {
    e.respondWith(
      caches.match(e.request).then((hit) =>
        hit || fetch(e.request).then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(STATIC_CACHE).then((c) => c.put(e.request, clone));
          }
          return res;
        })
      )
    );
    return;
  }
  e.respondWith(
    fetch(e.request).catch(() =>
      caches.match(e.request).then((hit) => hit || caches.match('/index.html'))
    )
  );
});
