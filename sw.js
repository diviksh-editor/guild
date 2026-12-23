/* Guild service worker.
   Rule: never serve a stale app. HTML, JS and CSS go network-first with a short
   cache fallback; only images and fonts are cache-first. That way a deploy shows
   up on the next open, and a dead connection still opens the last good shell. */

const VERSION = 'guild-v121';
const SHELL = [
  './',
  './index.html',
  './style.css?v=36',
  './light.css?v=99',
  './voice.js?v=17',
  './app.js?v=94',
  './ui.js?v=70',
  './call.js?v=41',
  './react.js?v=11',
  './clay.png',
  './anvil-v2.png',
  './manifest.webmanifest',
  './icon-192-v2.png',
  './icon-512-v2.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  /* API calls and other origins: straight to the network, never cached */
  if (!sameOrigin) return;

  const isAsset = /\.(png|jpg|jpeg|webp|svg|woff2?|ttf)$/i.test(url.pathname);
  if (isAsset) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      }).catch(() => hit))
    );
    return;
  }

  /* HTML / JS / CSS: network first, cache only as an offline fallback */
  event.respondWith(
    fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
  );
});

/* push arrives from the Worker's cron or an agent finishing a job */
self.addEventListener('push', (event) => {
  let data = { title: 'Guild', body: 'Kaam ho gaya.', url: './' };
  try { if (event.data) data = Object.assign(data, event.data.json()); } catch (e) {}
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: './icon-192-v2.png',
      badge: './icon-192-v2.png',
      tag: data.tag || 'guild',
      data: { url: data.url || './' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) { client.navigate(target); return client.focus(); }
      }
      return self.clients.openWindow(target);
    })
  );
});
