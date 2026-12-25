/* Guild service worker: a kill switch, not a cache.
   It existed as an empty file, which is worse than nothing: it can never clean up an
   older worker's cache, and a cached worker is how a phone keeps running a build that
   was replaced days ago. This one installs immediately, takes over the open page,
   deletes every cache it can see, and then serves nothing at all - no fetch handler,
   so every request goes to the network and a new deploy is never hidden. */

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    try {
      var keys = await caches.keys();
      await Promise.all(keys.map(function (k) { return caches.delete(k); }));
    } catch (e) {}
    try { await self.clients.claim(); } catch (e) {}
  })());
});
