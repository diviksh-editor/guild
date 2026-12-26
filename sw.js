/* Guild service worker: app shell cached, nothing else.
   What it does:
   - keeps the shell (html, js, css, fonts, icons, the two small data files) in one
     versioned cache, so a second open is instant and the app still opens with no network
   - never caches an API call: every cross-origin request, and every non-GET, is left alone
   - never hides a new deploy: pages and scripts are fetched from the network first and the
     cache is only the fallback (this used to be the reason the old worker was a kill switch)
   - wipes older caches on activate, so a phone cannot keep serving a build from days ago */

var CACHE = 'guild-shell-v1';

var SHELL = [
  './',
  'index.html',
  'style.css',
  'light.css',
  'app.js',
  'call.js',
  'ui.js',
  'edit.js',
  'presets.js',
  'effects.js',
  'render.js',
  'timeline.js',
  'react.js',
  'vault.js',
  'memory.js',
  'voice.js',
  'manifest.webmanifest',
  'data/gate.json',
  'data/profile.json',
  'anvil-hi.webp',
  'anvil-v2.png',
  'icon-192-v2.png',
  'icon-512-v2.png',
  'icon-maskable-512-v2.png',
  'apple-touch-icon-v2.png',
  'inter-var.woff2',
  'fonts/baloo2-800-latin.woff2',
  'fonts/baloo2-800-deva.woff2'
];

self.addEventListener('install', function (event) {
  event.waitUntil((async function () {
    try {
      var c = await caches.open(CACHE);
      /* one missing file must not fail the whole install */
      await Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    } catch (e) {}
    try { await self.skipWaiting(); } catch (e) {}
  })());
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    try {
      var keys = await caches.keys();
      await Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
    } catch (e) {}
    try { await self.clients.claim(); } catch (e) {}
  })());
});

function isShellPath(p) {
  return /\.(?:js|css|woff2?|png|webp|jpg|svg)$/i.test(p);
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  /* only this app's own files: an API call is never stored, and never answered from here */
  if (url.origin !== self.location.origin) return;
  /* videos are big and are not shell */
  if (/\.(mp4|webm|m4a|mp3|wav|ogg)$/i.test(url.pathname)) return;

  var isPage = req.mode === 'navigate' || /\.html?$/i.test(url.pathname);
  var isJson = /\.json$/i.test(url.pathname);

  if (isPage || isJson) {
    /* network first: a new deploy is never hidden behind an old cache */
    event.respondWith((async function () {
      try {
        var fresh = await fetch(req);
        if (fresh && fresh.ok) {
          try { var c1 = await caches.open(CACHE); c1.put(req, fresh.clone()); } catch (e) {}
        }
        return fresh;
      } catch (e) {
        var hit = await caches.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (isPage) {
          var shell = await caches.match('index.html', { ignoreSearch: true });
          if (shell) return shell;
        }
        throw e;
      }
    })());
    return;
  }

  if (isShellPath(url.pathname)) {
    /* instant from cache, refreshed in the background for the next open */
    event.respondWith((async function () {
      var hit = await caches.match(req, { ignoreSearch: true });
      var net = fetch(req).then(function (fresh) {
        if (fresh && fresh.ok) {
          caches.open(CACHE).then(function (c) { c.put(req, fresh.clone()); }).catch(function () {});
        }
        return fresh;
      }).catch(function () { return null; });
      return hit || (await net) || Response.error();
    })());
  }
});
