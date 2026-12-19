// Offline support: app files are cached at install; fonts are cached when first used.
const CACHE = "mmannxdream-158f68c752";
const FILES = ["./", "agents.js", "ai.js", "analytics.html", "animkit.js", "bell.js", "clipstudio.js", "command.html", "connectors.html", "core.html", "deck.html", "deckui.js", "downloads.html", "editteam.js", "exporter.js", "filters.html", "filters.js", "globe.html", "hud.html", "icons/apple-touch-icon.png", "icons/favicon-32.png", "icons/icon-1024.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon.icns", "icons/icon.ico", "icons/maskable-512.png", "index.html", "install.html", "library.html", "library.js", "manifest.webmanifest", "musicgen.js", "nav.js", "planner.js", "progress.html", "shadow.html", "tasks.js", "upscaler.html", "vendor/three.LICENSE", "vendor/three.min.js", "videomaker.js", "voice.js", "workspace.html"];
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
