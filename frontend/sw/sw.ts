/// <reference lib="webworker" />
// The portal's service worker, served at /sw.js (built by vite.sw.config.ts).
// - Shows each push from the backend (app/notifications/push.py) as a phone notification, with the
//   same words as the portal's bell list, and opens the right page when it is tapped.
// - Answers page loads from the network, with a small offline page when there is none, which also
//   lets Android install the portal as an app.
import { describe } from "../src/features/notifications/describe";

const sw = self as unknown as ServiceWorkerGlobalScope;
const TITLE = "IETE Student Forum";
const OFFLINE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline · ${TITLE}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#1f3fb0;color:#fff;text-align:center;padding:24px}
button{margin-top:16px;border:0;border-radius:10px;padding:12px 20px;font-size:16px;font-weight:600;color:#1f3fb0;background:#fff}</style></head>
<body><div><h1 style="font-size:22px">You're offline</h1><p>Connect to the internet to open the portal.</p>
<button onclick="location.reload()">Try again</button></div></body></html>`;

sw.addEventListener("install", () => { void sw.skipWaiting(); });
sw.addEventListener("activate", (event) => { event.waitUntil(sw.clients.claim()); });

sw.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;           // files and API calls go straight to the network
  event.respondWith(fetch(event.request).catch(() => new Response(OFFLINE, { headers: { "content-type": "text/html; charset=utf-8" } })));
});

sw.addEventListener("push", (event) => {
  let data: { kind?: string; payload?: Record<string, unknown> } = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    // An empty or unreadable push still shows something.
  }
  const { text, to } = describe({ kind: data.kind ?? "", payload: data.payload ?? {} });
  event.waitUntil(sw.registration.showNotification(TITLE, {
    body: text, icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", data: { url: to },
  }));
});

sw.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data?.url as string) || "/app", sw.location.origin).href;
  event.waitUntil((async () => {
    const open = await sw.clients.matchAll({ type: "window", includeUncontrolled: true });
    const tab = open.find((c) => new URL(c.url).origin === sw.location.origin) as WindowClient | undefined;
    if (tab) {
      await tab.focus();
      await tab.navigate(url).catch(() => undefined);
    } else {
      await sw.clients.openWindow(url);
    }
  })());
});
