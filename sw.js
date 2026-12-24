/* On View keeps its own files for offline use: the app at once, and each room's files the first time they are used (the small
   picture as the room list shows it, the big picture when the room is opened), not all at once. The painting and a wall photo are never stored: they stay in the page until it is closed. */
'use strict';
const revision = 'on-view-14';
const scope = self.registration.scope;
const prefix = 'unfunded-on-view:' + new URL(scope).pathname + ':';
const cacheName = prefix + revision;
const url = path => new URL(path, scope).href;
const launch = url('OnView.html');
const assets = new Set(['OnView.html', 'on-view.css', 'squared.js', 'on-view-render.js', 'on-view-frames.js', 'on-view-app.js', 'on-view-es.js', 'on-view-help.js', 'manifest.webmanifest',
  'on-view-logo.svg', 'on-view-icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'hero.jpg', 'example.jpg', 'rooms/rooms.json'].map(url));
const roomFile = /\/rooms\/[a-z0-9-]+(-small\.jpg|-light\.png|-front\.png|\.json|\.jpg)$/;   // a room's files: kept the first time they are used
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(Array.from(assets, href => new Request(href, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith(prefix) && n !== cacheName).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const u = new URL(request.url); u.search = '';
  const href = u.href;
  if (href === url('OnView')) { event.respondWith(fetch(request).catch(() => caches.match(launch, { cacheName }))); return; }
  if (assets.has(href)) { event.respondWith(fetch(request).catch(() => caches.match(href, { cacheName }))); return; }
  if (href.startsWith(url('rooms/')) && roomFile.test(u.pathname)) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(href).then(hit => hit || fetch(request).then(res => {
      if (res.ok) cache.put(href, res.clone());
      return res;
    }))));
  }
});
