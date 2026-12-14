import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../../api/client";

// Phone notifications through Web Push. The service worker (/sw.js, from sw/sw.ts) shows them;
// the backend sends them (backend/app/notifications/push.py).

const CHANGED = "push-changed";

export type PushState = "unsupported" | "off-on-server" | "blocked" | "off" | "on" | "loading";

export function pushSupported() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function registerServiceWorker() {
  if ("serviceWorker" in navigator && import.meta.env.PROD) {
    window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => undefined); });
  }
}

function toBytes(base64url: string) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Whether this phone or browser gets notifications, and turning them on or off. */
export function usePush() {
  const [state, setState] = useState<PushState>("loading");
  const [key, setKey] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!pushSupported()) return setState("unsupported");
    try {
      const info = await api<{ key: string | null; devices: number }>("/push/key");
      setKey(info.key);
      if (!info.key) return setState("off-on-server");
      if (Notification.permission === "denied") return setState("blocked");
      const sub = await currentSubscription();
      setState(sub && Notification.permission === "granted" ? "on" : "off");
    } catch {
      setState("unsupported");
    }
  }, []);

  useEffect(() => {
    void refresh();
    // The prompt at the top and the card on My account show the same switch.
    window.addEventListener(CHANGED, refresh);
    return () => window.removeEventListener(CHANGED, refresh);
  }, [refresh]);

  const turnOn = useCallback(async () => {
    if (!key) return;
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return setState(permission === "denied" ? "blocked" : "off");
    await navigator.serviceWorker.register("/sw.js");
    const reg = await navigator.serviceWorker.ready;
    const options = { userVisibleOnly: true, applicationServerKey: toBytes(key) };
    let sub: PushSubscription;
    try {
      sub = await reg.pushManager.subscribe(options);
    } catch {
      // A subscription left from an earlier try (or another key) blocks a new one: drop it and try once more.
      await (await reg.pushManager.getSubscription())?.unsubscribe().catch(() => undefined);
      sub = await reg.pushManager.subscribe(options);
    }
    const json = sub.toJSON();
    await api("/push/subscribe", { method: "POST", body: { endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth } });
    setState("on");
    window.dispatchEvent(new Event(CHANGED));
  }, [key]);

  const turnOff = useCallback(async () => {
    await forgetThisDevice();
    setState("off");
    window.dispatchEvent(new Event(CHANGED));
  }, []);

  return { state, turnOn, turnOff };
}

/** Stop notifications to this phone, such as when someone logs out of a shared phone. */
export async function forgetThisDevice() {
  if (!pushSupported()) return;
  const sub = await currentSubscription().catch(() => null);
  if (!sub) return;
  await api("/push/unsubscribe", { method: "POST", body: { endpoint: sub.endpoint } }).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

/** Why turning notifications on failed, in words a member can act on, with the phone's own error after it. */
export function pushError(e: unknown): string {
  if (!(e instanceof Error) || e instanceof ApiError) return "";
  const raw = `${e.name}: ${e.message}`;
  const hint = e.name === "NotAllowedError"
    ? "Notifications aren't allowed for the app. Open phone Settings → Apps → IETE Student Forum → Notifications, turn them on, then try again."
    : e.name === "AbortError" || /push service/i.test(e.message)
      ? "The phone's push service didn't answer. Check the internet connection and that Google Play services is up to date (Play Store → search \"Google Play services\" → Update), then try again."
      : e.name === "InvalidAccessError"
        ? "The server's push key isn't valid. Tell the Chairperson: check IETE_VAPID_PUBLIC_KEY on Render."
        : "Turning notifications on didn't work on this phone.";
  return `${hint} (${raw})`;
}
