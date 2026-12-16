const AUDIO_CACHE = "paani-audio-v1";
const CLIPS = ["English", "Hindi", "Punjabi", "Hinglish"].flatMap((p) =>
  [0, 1, 2].map(
    (i) => new URL("audio/" + p + i + ".mp3", self.registration.scope).href,
  ),
);

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(AUDIO_CACHE)
      .then((cache) => Promise.allSettled(CLIPS.map((url) => cache.add(url)))),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const reqUrl = new URL(event.request.url);
  if (
    reqUrl.origin === self.location.origin &&
    /\/audio\/[A-Za-z]+\d+\.mp3$/.test(reqUrl.pathname)
  ) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const response = await fetch(event.request);
        if (response.ok) cache.put(event.request, response.clone());
        return response;
      }),
    );
  }
});

async function appClients() {
  const windows = await clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  return windows.filter((w) => !new URL(w.url).searchParams.has("progress"));
}

self.addEventListener("push", (event) =>
  event.waitUntil(
    (async () => {
      let data = { line: "English0", body: "Time for a sip!" };
      try {
        if (event.data) data = { ...data, ...event.data.json() };
      } catch {
        data = { line: "English0", body: event.data?.text() || data.body };
      }
      const windows = await appClients();
      const active = windows.find((w) => w.visibilityState === "visible");
      if (active) active.postMessage(data);
      const icon = new URL("192.png", self.registration.scope).href;
      await self.registration.showNotification("Paani", {
        body: data.body,
        icon,
        badge: icon,
        tag: "paani",
        renotify: true,
        data,
        silent: !!active,
      });
    })(),
  ),
);

self.addEventListener("notificationclick", (event) =>
  event.waitUntil(
    (async () => {
      event.notification.close();
      const data = event.notification.data || { line: "English0" };
      const windows = await appClients();
      const client =
        windows.find((w) => w.visibilityState === "visible") || windows[0];
      if (client) {
        await client.focus();
        client.postMessage(data);
      } else {
        await clients.openWindow(
          self.registration.scope +
            "?say=" +
            encodeURIComponent(data.line || "English0"),
        );
      }
    })(),
  ),
);
