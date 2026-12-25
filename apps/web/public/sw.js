// Without a network, a page of the application does not load: instead of the browser's error, `sin-conexion.html` is shown.
// Only that page is stored, and it carries no data: no screen with customer data stays on the device.
// When changing the page, change this number too: that is what makes devices download the new one.
const CACHE = "sin-conexion-2";
const PAGE = "/sin-conexion.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(PAGE, { cache: "reload" }))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match(PAGE)) ?? Response.error()));
});
