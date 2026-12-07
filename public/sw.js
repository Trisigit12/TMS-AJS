// Service worker AJS Driver.
// Cakupan: aplikasi bisa dibuka cepat dan tetap menampilkan cangkang halaman saat sinyal hilang.
// Data tugas diambil dari cache terakhir di sisi aplikasi (localStorage). Aksi (mulai, update titik,
// upload foto) tetap butuh sinyal. Antrian offline penuh ada di BACKLOG.
const VERSION = "ajs-driver-v1";
const STATIC = VERSION + "-static";
const PAGES = VERSION + "-pages";

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(STATIC)
      .then((c) => c.addAll(["/logo.png", "/icons/icon-192.png"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  // Aset statis ber-hash: cache-first
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname === "/logo.png") {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC).then((c) => c.put(req, copy));
            }
            return res;
          })
      )
    );
    return;
  }

  // Halaman driver: network-first, fallback ke cache
  if (req.mode === "navigate" && url.pathname.startsWith("/driver")) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(PAGES).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(req)) || (await caches.match("/driver")) || new Response("Offline", { status: 503 }))
    );
  }
});
