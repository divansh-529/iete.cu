import { useState } from "react";
import { api, errorMessage } from "../../api/client";
import type { ApplicantDetail } from "../../api/types";
import { Alert, Button, Card, cx } from "../../components/ui";

/** The positions on an applicant's card: the top 2 their coordinator set, first, then the rest they applied for. */
export function PositionChips({ positions, preferences }: { positions: string[]; preferences: string[] }) {
  if (!positions.length) return null;
  const rest = positions.filter((p) => !preferences.includes(p));
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {preferences.map((p, i) => (
        <span key={p} className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800 ring-1 ring-brand-200">{i + 1}. {p}</span>
      ))}
      {rest.map((p) => <span key={p} className={cx("rounded-md px-2 py-0.5 text-xs", preferences.length ? "bg-slate-50 text-slate-400" : "bg-slate-100 text-slate-700")}>{p}</span>)}
      {!preferences.length && positions.length > 2 && <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Top 2 to set</span>}
    </div>
  );
}

/** The coordinator calls the student and sets the two positions they want most, in order. */
export function PreferencesCard({ applicant: p, onSaved }: { applicant: ApplicantDetail; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string[]>(p.preferences);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (p.positions.length < 2 && !p.preferences.length) return null;
  const canEdit = p.can_schedule && p.status !== "hired";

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

  function tap(pos: string) {
    setPicked((was) => (was.includes(pos) ? was.filter((x) => x !== pos) : was.length < 2 ? [...was, pos] : [was[0], pos]));
  }

  return (
    <Card title="Top 2 preferences">
      {!editing ? (
        <>
          {p.preferences.length ? (
            <ol className="space-y-1.5">
              {p.preferences.map((pos, i) => (
                <li key={pos} className="flex items-center gap-2 text-sm font-medium text-slate-900">
                  <span className="flex size-6 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>{pos}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate-600">
              Applied for {p.positions.length} positions. {canEdit ? "Call them and ask which two they want most, in order." : "Their coordinator hasn't set their top 2 yet."}
            </p>
          )}
          {canEdit && (
            <Button className="mt-3 w-full" variant={p.preferences.length ? "secondary" : "primary"} onClick={() => { setPicked(p.preferences); setEditing(true); }}>
              {p.preferences.length ? "Change top 2" : "Set top 2"}
            </Button>
          )}
        </>
      ) : (
        <>
          <p className="mb-3 text-xs text-slate-500">Tap their first choice, then their second. What they applied for stays on their application.</p>
          <div className="space-y-2">
            {p.positions.map((pos) => {
              const n = picked.indexOf(pos);
              return (
                <button key={pos} type="button" onClick={() => tap(pos)}
                        className={cx("flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition",
                          n >= 0 ? "border-brand-500 bg-brand-50 font-medium text-brand-900 ring-1 ring-brand-500" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300")}>
                  <span className={cx("flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
                    n >= 0 ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 text-transparent")}>{n >= 0 ? n + 1 : "·"}</span>
                  {pos}
                </button>
              );
            })}
          </div>
          {error && <div className="mt-3"><Alert>{error}</Alert></div>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={busy || !picked.length} onClick={() => save(picked)}>Save top {picked.length || 2}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
            {p.preferences.length > 0 && <Button variant="ghost" className="ml-auto text-slate-500" disabled={busy} onClick={() => save([])}>Clear</Button>}
          </div>
        </>
      )}
    </Card>
  );
}
