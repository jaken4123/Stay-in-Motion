// Stay in Motion service worker: shows Morning Boost notifications only.
// No offline caching (so the app never shows stale club data).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = {}; }
  event.waitUntil(
    self.registration.showNotification(data.title || "Stay in Motion", {
      body: data.body || "Good morning.",
      icon: "/icons/icon-192.png",
      badge: "/icons/favicon-32.png",
      tag: "morning-boost", // a newer boost replaces an older one, never stacks
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) if ("focus" in w) return w.focus();
      return self.clients.openWindow(url);
    }),
  );
});
