/* Bump this name whenever the application files change. */
const CACHE = 'tapecam-v4-logo';
const ASSETS = ['./', './index.html', './style.css', './camera.js', './manifest.webmanifest', './icon-tapecam-180.png', './icon-tapecam-192.png', './icon-tapecam-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
  // Wait for all open app windows to close before activating an update.
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('tapecam-') && key !== CACHE).map(key => caches.delete(key)))));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
});
