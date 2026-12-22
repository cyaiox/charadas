self.addEventListener("install", (event) => {
  const save = async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(FILES.map((file) => new Request(file, { cache: "no-cache" })));
    await self.skipWaiting();
  };
  event.waitUntil(save());
});

self.addEventListener("activate", (event) => {
  const clean = async () => {
    const versions = await caches.keys();
    await Promise.all(versions.filter((version) => version !== VERSION).map((version) => caches.delete(version)));
    await self.clients.claim();
  };
  event.waitUntil(clean());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).pathname.includes("/api/")) return;
  const page = request.mode === "navigate" ? "./" : request;
  event.respondWith(caches.match(page).then((saved) => saved ?? fetch(request)));
});
