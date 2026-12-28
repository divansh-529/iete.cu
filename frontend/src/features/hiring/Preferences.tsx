import { useState } from "react";
import { api, errorMessage } from "../../api/client";
import type { ApplicantDetail } from "../../api/types";
import { Alert, Button, Card, cx } from "../../components/ui";

/** The positions on an applicant's card: the top choice their coordinator set, first, then the rest they applied for. */
export function PositionChips({ positions, preferences }: { positions: string[]; preferences: string[] }) {
  if (!positions.length) return null;
  const rest = positions.filter((p) => !preferences.includes(p));
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {preferences.map((p) => (
        <span key={p} className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800 ring-1 ring-brand-200">★ {p}</span>
      ))}
      {rest.map((p) => <span key={p} className={cx("rounded-md px-2 py-0.5 text-xs", preferences.length ? "bg-slate-50 text-slate-400" : "bg-slate-100 text-slate-700")}>{p}</span>)}
      {!preferences.length && positions.length > 1 && <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Top choice to set</span>}
    </div>
  );
}

/** The coordinator calls the student and sets the one position they want most. */
export function PreferencesCard({ applicant: p, onSaved }: { applicant: ApplicantDetail; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string | null>(p.preferences[0] ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (p.positions.length < 2 && !p.preferences.length) return null;
  const canEdit = p.can_schedule && p.status !== "hired";
  const top = p.preferences[0];

  async function save(list: string[]) {
    setBusy(true);
    setError(null);
    try {
      await api(`/hiring/applications/${p.id}/preferences`, { method: "PUT", body: { preferences: list } });
      setEditing(false);
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Top choice">
      {!editing ? (
        <>
          {top ? (
            <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
              <span className="flex size-6 items-center justify-center rounded-full bg-brand-600 text-xs text-white">★</span>{top}
            </p>
          ) : (
            <p className="text-sm text-slate-600">
              Applied for {p.positions.length} positions. {canEdit ? "Call them and ask which one they want most." : "Their coordinator hasn't set their top choice yet."}
            </p>
          )}
          {canEdit && (
            <Button className="mt-3 w-full" variant={top ? "secondary" : "primary"} onClick={() => { setPicked(top ?? null); setEditing(true); }}>
              {top ? "Change top choice" : "Set top choice"}
            </Button>
          )}
        </>
      ) : (
        <>
          <p className="mb-3 text-xs text-slate-500">Tap the one they want most. What they applied for stays on their application.</p>
          <div className="space-y-2">
            {p.positions.map((pos) => {
              const on = picked === pos;
              return (
                <button key={pos} type="button" onClick={() => setPicked(pos)}
                        className={cx("flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition",
                          on ? "border-brand-500 bg-brand-50 font-medium text-brand-900 ring-1 ring-brand-500" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300")}>
                  <span className={cx("flex size-6 shrink-0 items-center justify-center rounded-full border text-xs",
                    on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 text-transparent")}>★</span>
                  {pos}
                </button>
              );
            })}
          </div>
          {error && <div className="mt-3"><Alert>{error}</Alert></div>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={busy || !picked} onClick={() => picked && save([picked])}>Save</Button>
            <Button variant="ghost" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
            {top && <Button variant="ghost" className="ml-auto text-slate-500" disabled={busy} onClick={() => save([])}>Clear</Button>}
          </div>
        </>
      )}
    </Card>
  );
}
