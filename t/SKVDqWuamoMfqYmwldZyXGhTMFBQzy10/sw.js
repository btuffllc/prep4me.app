/* Offline app shell. Cache-first for this folder's files, network fallback, index.html for navigations. */
var VERSION = "p4m-pwa-v3";
var SHELL = [
  "./", "index.html", "styles.css", "app.js", "data.js", "logic.js", "catalog.js", "manifest.webmanifest",
  "apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/icon.svg",
  "fonts/fraunces-600.woff2", "fonts/source-sans-3-400.woff2", "fonts/source-sans-3-600.woff2"
];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
      return res;
    }).catch(function () { return req.mode === "navigate" ? caches.match("index.html") : Response.error(); });
  }));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(function (cs) {
    if (cs.length) return cs[0].focus();
    return self.clients.openWindow("./#/home");
  }));
});
