import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/client";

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
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription())
      ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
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
