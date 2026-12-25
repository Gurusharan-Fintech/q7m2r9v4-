'use strict';

var RELEASE = '10';
var CACHE_NAME = 'fina-shell-v' + RELEASE;
var SHELL = ['./', './index.html', './icon.png', './manifest.webmanifest'].concat([
  'style.css', 'app.js', 'page-overview.js', 'page-analytics.js',
  'page-budgets.js', 'page-transactions.js', 'icon.png', 'icon-192.png'
].map(function (name) { return './' + name + '?v=' + RELEASE; }));

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(SHELL);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) {
        return key !== CACHE_NAME && /^(?:fina|ledger-stats)-shell-v\d+$/.test(key);
      }).map(function (key) {
        return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('push', function (event) {
  var title = 'Fina';
  var body = 'New statement figures are ready. Open Fina to see them.';
  try {
    var data = event.data ? event.data.json() : {};
    if (data.title) title = String(data.title);
    if (data.body) body = String(data.body);
  } catch (error) { /* A push with no payload uses the default message above. */ }
  event.waitUntil(self.registration.showNotification(title, {
    body: body,
    icon: './icon-192.png?v=' + RELEASE,
    badge: './icon-192.png?v=' + RELEASE,
    tag: 'fina-statement-update'
  }));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
    for (var i = 0; i < clients.length; i++) {
      if (clients[i].focus) return clients[i].focus();
    }
    return self.clients.openWindow('./');
  }));
});

// Network-first for every same-origin asset so a new published snapshot or UI
// update is picked up on the next open. Cache is the offline fallback.
self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async function (cache) {
      try {
        var response = await fetch(request, { cache: 'no-cache' });
        if (response.ok) {
          try { await cache.put(request, response.clone()); } catch (error) { /* Serve online even if cache is full. */ }
          return response;
        }
        return (await cache.match(request)) || response;
      } catch (error) {
        return (await cache.match(request)) ||
          (request.mode === 'navigate' && await cache.match('./index.html')) || Response.error();
      }
    })
  );
});
