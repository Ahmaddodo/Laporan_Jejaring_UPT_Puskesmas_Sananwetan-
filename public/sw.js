/* Service Worker — Pelaporan Jejaring UPT Puskesmas Sananwetan
 * Hanya meng-cache file tampilan (app shell).
 * Panggilan ke Google Apps Script / data laporan TIDAK PERNAH di-cache.
 */
const CACHE_NAME = "jejaring-sananwetan-shell-v1";

const SHELL_FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "logo.png",
  "logo-192.png",
  "icon-192.png",
  "icon-512.png",
  "apple-touch-icon.png",
  "favicon-32x32.png",
  "favicon-16x16.png",
  "favicon.ico"
];

function isStaticShellAsset(pathname) {
  return /\.(?:js|mjs|css|png|jpg|jpeg|webp|svg|ico|woff|woff2|webmanifest)$/i.test(pathname);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const scopeUrl = self.registration.scope;
      return Promise.allSettled(
        SHELL_FILES.map((file) => cache.add(new URL(file, scopeUrl).href))
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_err) {
    return;
  }

  // Jangan pernah cache domain luar (Google Apps Script, Spreadsheet, CDN, dll.)
  if (url.origin !== self.location.origin) return;

  // Jangan cache request API/data laporan atau template Excel
  if (
    url.hostname.includes("script.google.com") ||
    url.hostname.includes("script.googleusercontent.com") ||
    url.searchParams.has("action") ||
    url.searchParams.has("token") ||
    /\.xlsx$/i.test(url.pathname) ||
    url.pathname.endsWith("/sw.js")
  ) {
    return;
  }

  const acceptHeader = req.headers.get("accept") || "";
  const isHtmlNav =
    req.mode === "navigate" ||
    acceptHeader.includes("text/html") ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith("/index.html");

  // HTML & manifest: Network-First supaya pengguna selalu mendapat versi terbaru
  if (isHtmlNav || url.pathname.endsWith("/manifest.webmanifest")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((cached) => {
            if (cached) return cached;
            if (isHtmlNav) {
              return caches.match(new URL("index.html", self.registration.scope).href);
            }
            return Response.error();
          })
        )
    );
    return;
  }

  // Aset tampilan statis (JS, CSS, logo, favicon, ikon): Stale-While-Revalidate
  if (isStaticShellAsset(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && res.status === 200 && res.type === "basic") {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => cached || Response.error());

        return cached || networkFetch;
      })
    );
  }
});
