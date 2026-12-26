/* HabitForge offline shell. Copyright (c) A.R.J. All rights reserved. */
"use strict";
const CACHE = "habitforge-v12";
const ASSETS = ["./", "index.html", "style.css", "core.js", "guide.js", "app.js",
  "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png",
  "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico",
  "arj-home.webp", "arj-donate.webp"];
self.addEventListener("install", (event) => {
  /* Cache each asset independently: one missing file (for example a binary
     icon dropped by a packaging step) must not fail the whole install and
     silently disable offline support. */
  event.waitUntil(caches.open(CACHE)
    .then((c) => Promise.allSettled(ASSETS.map((a) => c.add(a))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate") {
    /* Network-first for pages so updates arrive; cache is the offline fallback. */
    event.respondWith(fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((c) => c.put("index.html", copy));
        }
        return response;
      })
      .catch(() => caches.match("index.html").then((hit) => hit || caches.match("./"))));
    return;
  }
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(event.request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((c) => c.put(event.request, copy));
        }
        return response;
      }).catch(() => cached || caches.match("index.html"));
      return cached || network;
    })
  );
});
