self.addEventListener("push", (event) =>
  event.waitUntil(
    (async () => {
      const data = event.data.json();
      const windows = await clients.matchAll({ type: "window" });
      const active = windows.find((w) => w.visibilityState === "visible");
      if (active) active.postMessage(data);
      await self.registration.showNotification("Paani", {
        body: data.body,
        icon: new URL("192.png", self.registration.scope).href,
        tag: "paani",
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
      const data = event.notification.data;
      const [client] = await clients.matchAll({ type: "window" });
      if (client) {
        await client.focus();
        client.postMessage(data);
      } else
        await clients.openWindow(
          self.registration.scope + "?say=" + encodeURIComponent(data.line),
        );
    })(),
  ),
);
