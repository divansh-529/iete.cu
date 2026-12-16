import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api, errorMessage } from "../../api/client";
import type { FreeTime, PanelPerson, PersonRef, PlannerApplicant, RoundPlanner, Stretch } from "../../api/types";
import { Alert, Button, Card, cx, Field, Input, Select, Spinner } from "../../components/ui";
import { PersonPicker } from "../org/PersonPicker";
import { DeciderSelect } from "./RoundRatings";
import { ROUND_PANEL } from "./status";
import {
  addDays, busyCells, CELLS, cellStart, dayText, dayWindow, freeCells, Legend, startOfDay, STEP, TimeGrid, timeText, toStretches,
} from "./TimeGrid";

const LENGTHS = [20, 40, 60];

/** The coordinator's planner: the applicant's free time beside each interviewer's, and where they all meet. */
export function PlanRoundPage() {
  const { id, key } = useParams();
  const [params] = useSearchParams();
  const round = params.get("round") === "2" ? 2 : 1;
  // One applicant, a new group (?ids=1,2,3), or a group already scheduled.
  const url = key ? `/hiring/groups/${key}/planner` : id ? `/hiring/applications/${id}/planner?round=${round}`
    : `/hiring/group-planner?applications=${params.get("ids") ?? ""}&round=${round}`;
  const plan = useQuery({ queryKey: ["hiring", "planner", url], queryFn: () => api<RoundPlanner>(url), gcTime: 0 });
  if (plan.isLoading) return <Spinner />;
  if (!plan.data) return <Alert>{errorMessage(plan.error)}</Alert>;
  return <Planner plan={plan.data} key={url} />;
}

function Planner({ plan }: { plan: RoundPlanner }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const current = plan.current;
  const { applicants } = plan;
  const single = applicants.length === 1 && !plan.group_key ? applicants[0] : null;
  const first = startOfDay(current ? new Date(current.starts_at) : new Date());
  const [weekStart, setWeekStart] = useState(first);
  const [day, setDay] = useState(first);
  const [panel, setPanel] = useState<PanelPerson[]>(plan.panel);
  const [chosen, setChosen] = useState<number | null>(current?.decider?.id ?? null);      // in charge of pass or fail
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState<number | null>(current ? Math.round((new Date(current.starts_at).getTime() - cellStart(first, 0).getTime()) / (STEP * 60_000)) : null);
  const [length, setLength] = useState(current ? Math.round((new Date(current.ends_at).getTime() - new Date(current.starts_at).getTime()) / 60_000) : 20);
  const [place, setPlace] = useState(current?.place ?? single?.interview_place ?? "");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const onPanel = (uid: number | null) => panel.find((p) => p.id === uid);
  const decider = onPanel(chosen) ?? onPanel(plan.default_deciders.find((uid) => onPanel(uid)) ?? null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const span = dayWindow(weekStart, 7);
  const ids = panel.map((p) => p.id).join(",");
  const applicantIds = applicants.map((a) => a.id).join(",");
  const freeKey = ["hiring", "free-time", applicantIds, ids, span.start];
  const free = useQuery({ queryKey: freeKey, queryFn: () => api<FreeTime>(
    `/hiring/free-time?start=${encodeURIComponent(span.start)}&end=${encodeURIComponent(span.end)}&users=${ids}&applications=${applicantIds}`) });

  const firstName = single ? single.full_name.split(" ")[0] : "the group";
  // The interview being moved doesn't stand in its own way.
  const others = <T extends Stretch & { round_id: number; group_key: string | null }>(busy: T[]) =>
    busy.filter((b) => b.round_id !== current?.id && !(plan.group_key && b.group_key === plan.group_key));
  const cellsFor = (d: Date) => {
    const f = free.data;
    const students = applicants.map((a) => ({ a, free: freeCells(f?.applicants[a.id]?.slots ?? [], d), busy: busyCells(others(f?.applicants[a.id]?.busy ?? []), d) }));
    const people = panel.map((p) => ({ p, free: freeCells(f?.users[p.id]?.slots ?? [], d), busy: busyCells(others(f?.users[p.id]?.busy ?? []), d) }));
    const match = Array.from({ length: CELLS }, (_, i) => [...students, ...people].every((x) => x.free[i] && !x.busy[i]));
    return { students, people, match };
  };
  const today = useMemo(() => free.data && cellsFor(day), [free.data, day, panel]);
  const pickCells = Math.ceil(length / STEP);

  async function saveApplicant(a: PlannerApplicant, bits: boolean[]) {
    setError(null);
    const w = dayWindow(day);
    // Show it at once; the server copy follows.
    qc.setQueryData<FreeTime>(freeKey, (old) => old && { ...old, applicants: { ...old.applicants, [a.id]: { busy: old.applicants[a.id]?.busy ?? [],
      slots: [...(old.applicants[a.id]?.slots ?? []).filter((s) => s.end <= w.start || s.start >= w.end), ...toStretches(bits, day)] } } });
    try {
      await api(`/hiring/applications/${a.id}/free-time`, { method: "PUT", body: { ...w, slots: toStretches(bits, day) } });
    } catch (e) {
      setError(errorMessage(e));
    }
    qc.invalidateQueries({ queryKey: ["hiring", "free-time"] });
  }

  async function schedule() {
    if (pick == null) return setError("Tap a time in the grid first.");
    if (!panel.length) return setError("Add at least one interviewer.");
    if (plan.can_set_decider && !decider) return setError("Choose who decides pass or fail, under Interviewers.");
    setBusy(true);
    setError(null);
    const start = cellStart(day, pick);
    try {
      const url = single ? `/hiring/applications/${single.id}/rounds` : plan.group_key ? `/hiring/groups/${plan.group_key}` : "/hiring/groups";
      const saved = await api<{ key?: string }>(url, { method: plan.group_key ? "PUT" : "POST", body: {
        ...(!single && !plan.group_key && { application_ids: applicants.map((a) => a.id) }),
        round: plan.round, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + length * 60_000).toISOString(),
        place, panel: panel.map((p) => p.id), decider_id: plan.can_set_decider ? decider?.id : null, note: note || null } });
      navigate(single ? `/app/hiring/applicants/${single.id}` : `/app/hiring/groups/${saved.key}`);
      qc.invalidateQueries({ queryKey: ["hiring"], predicate: (q) => q.queryKey[1] !== "planner" });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  const cells = pick == null ? [] : Array.from({ length: pickCells }, (_, k) => pick + k);
  const everyone = today ? [...today.students.map((x) => ({ ...x, name: x.a.full_name })), ...today.people.map((x) => ({ ...x, name: x.p.full_name }))] : [];
  const clashing = everyone.filter((x) => cells.some((i) => x.busy[i])).map((x) => x.name);
  const unmarked = everyone.filter((x) => !clashing.includes(x.name) && cells.some((i) => !x.free[i])).map((x) => x.name);
  const warnings = [
    cells.some((i) => i >= CELLS) && "The interview runs past 9 pm.",
    clashing.length > 0 && `In another interview then: ${clashing.join(", ")}.`,
    unmarked.length > 0 && `Not marked as free then: ${unmarked.join(", ")}. Check with them first.`,
  ].filter((w): w is string => !!w);

  return (
    <>
      <Link to={single ? `/app/hiring/applicants/${single.id}` : plan.group_key ? `/app/hiring/groups/${plan.group_key}` : "/app/hiring/interviews"} className="text-sm text-brand-700 hover:underline">
        ← {single ? single.full_name : plan.group_key ? "The group" : "Interviews"}
      </Link>
      <div className="mt-2 mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{current ? "Move" : "Plan"} round {plan.round} · {single ? single.full_name : `group of ${applicants.length}`}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Round {plan.round} is with {ROUND_PANEL[plan.round]}. {single
              ? <>Mark when {firstName} is free (call them on <a href={`tel:+91${single.phone}`} className="font-medium text-brand-700">{single.phone}</a>), then tap a blue time where everyone meets.</>
              : <>Everyone is interviewed together{plan.positions.length > 0 && ` for ${plan.positions.join(" or ")}`}. Tap any time; mark when each student is free if you want the portal to find one.</>}
          </p>
        </div>
      </div>

      {!single && (
        <Card title={`Students (${applicants.length})`} className="mb-5">
          <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {applicants.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3">
                <span className="truncate font-medium text-slate-900">{a.full_name}</span>
                <span className="flex shrink-0 gap-3">
                  <a href={`tel:+91${a.phone}`} className="font-medium text-brand-700 hover:underline">Call</a>
                  <a href={`https://wa.me/91${a.phone}`} target="_blank" rel="noopener noreferrer" className="font-medium text-emerald-700 hover:underline">WhatsApp</a>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="Interviewers">
        <div className="flex flex-wrap items-center gap-2">
          {panel.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-2 rounded-full bg-slate-100 py-1 pr-2 pl-3 text-sm">
              <span><span className="font-medium text-slate-900">{p.full_name}</span>{p.role && <span className="text-slate-500"> · {p.role}</span>}</span>
              <button type="button" onClick={() => setPanel(panel.filter((x) => x.id !== p.id))} aria-label={`Remove ${p.full_name}`} className="text-slate-400 hover:text-red-600">✕</button>
            </span>
          ))}
          {!panel.length && <span className="text-sm text-amber-700">No interviewers yet. Add them below.</span>}
          {!adding && <Button variant="ghost" onClick={() => setAdding(true)}>+ Add someone</Button>}
        </div>
        {plan.round === 1 && !panel.some((p) => p.role?.toLowerCase().includes("lead")) && (
          <p className="mt-2 text-xs text-amber-700">No team Lead matched “{plan.positions.join(", ") || "the position"}”. Add the Lead of the team they applied for.</p>
        )}
        {adding && (
          <div className="mt-3 max-w-md">
            <PersonPicker source="/hiring/people" value={null} exclude={panel.map((p) => p.id)} onChange={(p: PersonRef | null) => {
              if (p) setPanel([...panel, { ...p, role: null }]);
              setAdding(false);
            }} />
            <button type="button" className="mt-1 text-xs text-slate-500 hover:underline" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        )}
        {panel.length > 0 && (
          <div className="mt-4 max-w-md border-t border-slate-100 pt-4">
            {plan.can_set_decider ? (
              <Field label="Who decides pass or fail?" hint="Everyone rates out of 10 with remarks. Only this person passes or fails the applicant.">
                <DeciderSelect people={panel} value={decider ? String(decider.id) : ""} onChange={(v) => setChosen(v ? Number(v) : null)} />
              </Field>
            ) : (
              <p className="text-sm text-slate-600">Decides pass or fail: <strong className="text-slate-900">{decider?.full_name ?? "nobody yet"}</strong>. The Chairperson, Vice Chairperson or coordinator can change it.</p>
            )}
          </div>
        )}
      </Card>

      <div className="mt-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => { const w = addDays(weekStart, -7); setWeekStart(w); setDay(w); setPick(null); }}>←</Button>
          <div className="flex flex-1 gap-1.5 overflow-x-auto">
            {days.map((d) => {
              const n = free.data ? cellsFor(d).match.filter(Boolean).length : 0;
              const on = d.getTime() === day.getTime();
              return (
                <button key={d.toISOString()} type="button" onClick={() => { setDay(d); setPick(null); }}
                        className={cx("min-w-24 flex-1 rounded-lg border px-2 py-2 text-left transition",
                          on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 hover:border-slate-300")}>
                  <span className="block text-sm font-semibold">{dayText(d)}</span>
                  <span className={cx("block text-[11px]", on ? "text-white/80" : n ? "text-brand-700" : "text-slate-400")}>
                    {n ? `${n} slot${n > 1 ? "s" : ""} everyone free` : "no common time"}
                  </span>
                </button>
              );
            })}
          </div>
          <Button variant="secondary" onClick={() => { const w = addDays(weekStart, 7); setWeekStart(w); setDay(w); setPick(null); }}>→</Button>
        </div>

        {!today ? <Spinner /> : (
          <TimeGrid pick={pick} pickLength={pickCells} onPick={setPick} rows={[
            ...today.students.map((x) => ({ key: `a${x.a.id}`, label: x.a.full_name, sub: "Tap or drag to mark free", tone: "applicant" as const, editable: true,
              free: x.free, busy: x.busy, onChange: (bits: boolean[]) => saveApplicant(x.a, bits) })),
            ...today.people.map((x) => ({ key: `u${x.p.id}`, label: x.p.full_name, sub: x.p.role, free: x.free, busy: x.busy })),
            { key: "match", label: "Everyone free", sub: "Tap a time to choose it", tone: "match" as const, free: today.match },
          ]} />
        )}
        <div className="mt-3"><Legend /></div>
        <p className="mt-2 text-xs text-slate-500">Interviewers mark their own free time under Hiring → Interviews → My free time. You can still choose a time they haven't marked, after checking with them.</p>
      </div>

      <Card title="The interview" className="mt-5">
        {error && <div className="mb-4"><Alert>{error}</Alert></div>}
        <div className="grid gap-4 md:grid-cols-[1fr_10rem_1fr]">
          <Field label="When">
            <div className={cx("rounded-md border px-3 py-2 text-sm", pick == null ? "border-dashed border-slate-300 text-slate-400" : "border-slate-300 font-medium text-slate-900")}>
              {pick == null ? "Tap a time in the grid" : `${dayText(day, true)}, ${timeText(cellStart(day, pick))} – ${timeText(new Date(cellStart(day, pick).getTime() + length * 60_000))}`}
            </div>
          </Field>
          <Field label="How long">
            <Select value={length} onChange={(e) => setLength(Number(e.target.value))}>
              {LENGTHS.map((m) => <option key={m} value={m}>{m} minutes</option>)}
            </Select>
          </Field>
          <Field label="Where"><Input value={place} maxLength={200} placeholder="C1 Seminar Hall, or a Google Meet link" onChange={(e) => setPlace(e.target.value)} /></Field>
        </div>
        <div className="mt-4"><Field label="Note for the interviewers (optional)"><Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></Field></div>
        {pick != null && (warnings.length
          ? <div className="mt-4"><Alert tone="amber">{warnings.map((w) => <div key={w}>{w}</div>)}</Alert></div>
          : <div className="mt-4"><Alert tone="green">Everyone is free then ✓</Alert></div>)}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          <span className="mr-auto text-xs text-slate-500">The interviewers get a notification, and it goes on everyone's interview schedule. Tell {single ? firstName : "the students"} yourself.</span>
          <Button onClick={schedule} disabled={busy || pick == null || place.trim().length < 2}>
            {busy ? "Saving…" : current ? `Move round ${plan.round}` : `Schedule round ${plan.round}`}
          </Button>
        </div>
      </Card>
    </>
  );
}
