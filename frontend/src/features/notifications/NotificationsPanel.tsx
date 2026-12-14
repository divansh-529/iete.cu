import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate } from "react-router";
import { api } from "../../api/client";
import type { NotificationPage } from "../../api/types";
import { cx, Empty, relativeTime } from "../../components/ui";
import { describe } from "./describe";

/** Unread count for the sidebar; the portal checks every minute. */
export function useNotifications(enabled = true) {
  return useQuery({ queryKey: ["notifications"], queryFn: () => api<NotificationPage>("/notifications"),
                    refetchInterval: 60_000, refetchIntervalInBackground: false, staleTime: 30_000, enabled });
}


export function NotificationsPanel({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data } = useNotifications();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function markRead(ids?: number[]) {
    await api("/notifications/read", { method: "POST", body: { ids: ids ?? null } });
    qc.invalidateQueries({ queryKey: ["notifications"] });
  }

  return (
    <div className="fixed inset-0 z-40" onMouseDown={onClose}>
      <aside role="dialog" aria-label="Notifications" onMouseDown={(e) => e.stopPropagation()}
             className="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col border-l border-slate-200 bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">Notifications</h2>
          <div className="flex items-center gap-2">
            {!!data?.unread && <button className="text-xs font-medium text-brand-600 hover:underline" onClick={() => markRead()}>Mark all read</button>}
            <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">✕</button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">
          {!data?.items.length ? <div className="p-5"><Empty>You're all caught up.</Empty></div> : (
            <ul className="divide-y divide-slate-100">
              {data.items.map((n) => {
                const { text, to } = describe(n);
                return (
                  <li key={n.id}>
                    <button className={cx("flex w-full gap-3 px-5 py-3 text-left text-sm hover:bg-slate-50", !n.read_at && "bg-brand-50/50")}
                            onClick={() => { if (!n.read_at) markRead([n.id]); onClose(); navigate(to); }}>
                      <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-brand-600")} />
                      <span>
                        <span className="block text-slate-800">{text}</span>
                        <span className="text-xs text-slate-400">{relativeTime(n.created_at)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
