// Keeps the app opening without a connection. Network first, so updates arrive at once.
const C = "power-hours-4", FILES = ["./", "index.html", "styles.css", "engine.js", "sky-data.js", "live.js", "scene.js", "app.js", "valley.webp", "room.webp", "city.webp", "ink.webp", "manifest.webmanifest", "icon-180.png", "icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).hostname.endsWith("open-meteo.com")) return; // weather is never served stale
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
