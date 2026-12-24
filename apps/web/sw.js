// Lets the app open without a network. The build puts VERSION and FILES above this line.
// Match data is not kept here: the app saves the scorecard itself after each ball.
const CACHE = `krikbuzz-${VERSION}`;
/** On a poor network, the saved page is better than a long wait. */
const PATIENCE_MS = 3000;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("krikbuzz-") && name !== CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("push", (event) => {
  const { title, body } = event.data.json();
  event.waitUntil(
    (async () => {
      const pages = await self.clients.matchAll({ type: "window" });
      // Browsers insist on showing something, but a fan who is looking at the match needs no sound.
      const watching = pages.some(({ visibilityState }) => visibilityState === "visible");
      await self.registration.showNotification(title, {
        body,
        icon: "/icon-192.png",
        badge: "/badge.png",
        // One alert at a time: the newest wicket takes the place of the one before.
        tag: "wicket",
        renotify: !watching,
        silent: watching,
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const [page] = await self.clients.matchAll({ type: "window" });
      await (page ? page.focus() : self.clients.openWindow("/"));
    })(),
  );
});

const saved = (path) => caches.match(path, { cacheName: CACHE });

/** The newest page if it comes soon, otherwise the saved one. */
async function page(request) {
  const fresh = fetch(request);
  const old = await saved("/");
  if (!old) return fresh;
  return Promise.race([
    fresh.then(
      (response) => (response.ok ? response : old),
      () => old,
    ),
    new Promise((resolve) => setTimeout(resolve, PATIENCE_MS, old)),
  ]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== self.location.origin) return;
  if (!FILES.includes(pathname)) return; // Such as the API, which is never answered from here.
  if (request.mode === "navigate") event.respondWith(page(request));
  else event.respondWith(saved(pathname).then((response) => response ?? fetch(request)));
});
