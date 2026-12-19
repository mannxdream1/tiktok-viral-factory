// Offline support: app files are cached at install; fonts are cached when first used.
const CACHE = "mmannxdream-__VERSION__";
const FILES = __FILES__;
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  const font = u.host === "fonts.googleapis.com" || u.host === "fonts.gstatic.com";
  if (u.origin !== location.origin && !font) return;            // never cache third-party data (e.g. downloads)
  e.respondWith(caches.match(e.request, { ignoreSearch: u.origin === location.origin }).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok && (font || u.origin === location.origin)) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => hit)));
});
