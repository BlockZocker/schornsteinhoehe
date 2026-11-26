/* Service Worker – hält die App offline verfügbar. Bei Änderungen CACHE-Version erhöhen. */
const CACHE = 'schornsteinhoehe-1.1.2';
const FILES = ['./', './index.html', './style.css', './calc.js', './app.js', './photo.js', './manifest.webmanifest',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'];

/* Beim Installieren immer frisch vom Server laden (nicht aus dem Browser-Zwischenspeicher) */
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Online: immer beim Server nachfragen, ob es eine neuere Datei gibt. Offline: aus dem Speicher. */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const same = new URL(e.request.url).origin === location.origin;
  e.respondWith(
    fetch(same ? new Request(e.request, { cache: 'no-cache' }) : e.request).then(res => {
      if (res.ok && same) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
