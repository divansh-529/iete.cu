import { useState } from "react";
import { api, errorMessage } from "../../api/client";
import { Alert, Button, Card } from "../../components/ui";
import { pushError, usePush } from "./push";

export const APK_URL = "/download/iete-student-forum.apk";
const DISMISSED = "push-prompt-dismissed";

/** Running inside the Android app or an installed web app, rather than a browser tab. */
export function inApp() {
  return window.matchMedia("(display-mode: standalone)").matches || document.referrer.startsWith("android-app://");
}

const onAndroid = () => /android/i.test(navigator.userAgent);

/** Shown once at the top of the portal until notifications are on, or the person says "Not now". */
export function PushPrompt() {
  const { state, turnOn } = usePush();
  const [hidden, setHidden] = useState(() => localStorage.getItem(DISMISSED) === "1");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const showApp = onAndroid() && !inApp();
  if (hidden || (state !== "off" && !showApp)) return null;
  const dismiss = () => { localStorage.setItem(DISMISSED, "1"); setHidden(true); };
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3">
      <span className="text-xl" aria-hidden>🔔</span>
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-semibold text-brand-900">{showApp ? "Get the IETE Student Forum app" : "Get notifications on this device"}</div>
        <div className="text-brand-800">
          {showApp ? "Install the Android app to get tasks, interviews and approvals as phone notifications."
                   : "Tasks, interviews and approvals pop up even when the portal is closed."}
        </div>
        {error && <div className="mt-1 text-red-700">{error}</div>}
      </div>
      {showApp ? <a href={APK_URL} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">Download the app</a>
        : <Button disabled={busy} onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await turnOn();
            } catch (e) {
              setError(pushError(e) || errorMessage(e));
            } finally {
              setBusy(false);
            }
          }}>Turn on</Button>}
      <button type="button" onClick={dismiss} className="text-sm font-medium text-brand-700 hover:underline">Not now</button>
    </div>
  );
}

/** On My account: notifications for this device, a test, and the Android app. */
export function PushCard() {
  const { state, turnOn, turnOff } = usePush();
  const [note, setNote] = useState<{ tone: "green" | "red" | "amber"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
      if (done) setNote({ tone: "green", text: done });
    } catch (e) {
      setNote({ tone: "red", text: pushError(e) || errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  const text: Record<typeof state, string> = {
    loading: "Checking…",
    unsupported: "This browser can't show notifications. Use the Android app, or Chrome.",
    "off-on-server": "Phone notifications aren't set up on the server yet.",
    blocked: "Notifications are blocked for this site. Allow them in the phone's or browser's settings for the app, then come back.",
    off: "Off on this device.",
    on: "On for this device ✓",
  };
  return (
    <Card title="Notifications on this device">
      <p className="text-sm text-slate-600">{text[state]}</p>
      {note && <div className="mt-3"><Alert tone={note.tone}>{note.text}</Alert></div>}
      <div className="mt-4 flex flex-wrap gap-2">
        {state === "off" && <Button disabled={busy} onClick={() => act(turnOn)}>Turn on</Button>}
        {state === "on" && (
          <>
            <Button disabled={busy} onClick={() => act(() => api("/push/test", { method: "POST" }), "Sent. It should pop up in a few seconds.")}>Send a test notification</Button>
            <Button variant="secondary" disabled={busy} onClick={() => act(turnOff)}>Turn off</Button>
          </>
        )}
      </div>
      {!inApp() && (
        <div className="mt-5 border-t border-slate-100 pt-4 text-sm text-slate-600">
          <span className="font-medium text-slate-900">Android app: </span>
          <a href={APK_URL} className="font-medium text-brand-700 hover:underline">download it here</a>.
          Open the file, allow “Install unknown apps” once if asked, then sign in and turn notifications on.
        </div>
      )}
    </Card>
  );
}
