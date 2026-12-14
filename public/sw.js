// Offline support: pages are network-first (so updates show at once) with
// the cache as a fallback; built assets are cache-first since their names
// change with every build.
const CACHE = "kalimba-studio-v2";
// The app may live under a sub-path (GitHub Pages serves it at /<repo>/),
// so every path here is relative to where this worker was registered.
const BASE = new URL(self.registration.scope).pathname.replace(/\/$/, "");
// Only the home page is fetched up front; the other pages are kept as they
// are visited, whatever URL form the host uses for them.
const PAGES = [BASE + "/"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([...PAGES, BASE + "/worklets/frame-tap.js", BASE + "/icon-192.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith(BASE + "/_next/static/") || url.pathname.startsWith(BASE + "/worklets/") || /\.(png|svg|ico)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            if (res.ok) caches.open(CACHE).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        if (res.ok && req.mode === "navigate") caches.open(CACHE).then((c) => c.put(url.pathname, copy));
        return res;
      })
      .catch(() => caches.match(url.pathname).then((hit) => hit || caches.match(BASE + "/"))),
  );
});
