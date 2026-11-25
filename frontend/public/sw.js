/* Service worker — mode dev : aucun cache.
   Au démarrage il vide tous les caches créés par les anciennes versions,
   se désenregistre, puis recharge les pages ouvertes. Ainsi chaque export
   `npx expo export -p web` est visible au prochain rafraîchissement, sans
   avoir à vider le cache manuellement. */
self.addEventListener('install', (e) => { self.skipWaiting(); });

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => clients.forEach((c) => c.navigate(c.url)))
  );
});

/* Pas de handler fetch : le navigateur passe directement par le réseau. */
