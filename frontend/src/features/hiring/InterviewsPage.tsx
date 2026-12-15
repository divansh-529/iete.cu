import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, errorMessage } from "../../api/client";
import type { FreeTime, MyApplicant, ScheduledRound } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Alert, Badge, Button, cx, Empty, PageHeader, Spinner, Tabs } from "../../components/ui";
import { initials } from "./DrivePage";
import { useHiringAccess } from "./HiringPage";
import { stage } from "./status";
import { addDays, busyCells, dayText, dayWindow, freeCells, Legend, startOfDay, TimeGrid, timeText, toStretches } from "./TimeGrid";

type Tab = "mine" | "schedule" | "free";

/** Interviews: the applicants a coordinator looks after, everyone's interview schedule, and your free time. */
export function InterviewsPage() {
  const access = useHiringAccess();
  const [params, setParams] = useSearchParams();
  if (access.isLoading) return <Spinner />;
  const acc = access.data;
  if (!acc || (!acc.can_review && !acc.is_coordinator)) {
    return <><PageHeader title="Interviews" /><Alert tone="amber">Interviews are for interviewers and coordinators.</Alert></>;
  }
  const tabs = [...(acc.is_coordinator ? [["mine", "My applicants"] as const] : []), ["schedule", "Schedule"] as const, ["free", "My free time"] as const];
  const tab = (tabs.find(([k]) => k === params.get("tab"))?.[0] ?? tabs[0][0]) as Tab;
  return (
    <>
      {acc.can_review && <Link to="/app/hiring" className="text-sm text-brand-700 hover:underline">← Hiring forms</Link>}
      <div className="mt-2">
        <PageHeader title="Interviews"
                    subtitle="Round 1: the team Lead, Secretary and Joint Secretary. Round 2: the Chairperson and Vice Chairperson. Everyone rates out of 10, and the person in charge passes or fails. Each applicant's coordinator finds a time that suits everyone." />
      </div>
      <Tabs tabs={tabs} value={tab} onChange={(t) => setParams({ tab: t })} />
      {tab === "mine" ? <MyApplicants /> : tab === "schedule" ? <Schedule /> : <MyFreeTime />}
    </>
  );
}

function MyApplicants() {
  const rows = useQuery({ queryKey: ["hiring", "mine"], queryFn: () => api<MyApplicant[]>("/hiring/my-applicants") });
  if (rows.isLoading) return <Spinner />;
  if (rows.error) return <Alert>{errorMessage(rows.error)}</Alert>;
  const all = rows.data ?? [];
  const open = (a: MyApplicant) => !["hired", "rejected", "selected"].includes(a.status);
  const groups = [
    ["To plan", all.filter((a) => open(a) && stage(a.rounds).plan)],
    ["Scheduled", all.filter((a) => open(a) && !stage(a.rounds).plan)],
    ["Done", all.filter((a) => !open(a))],
  ] as const;
  if (!all.length) return <Empty>Nobody is assigned to you yet.</Empty>;
  return (
    <div className="space-y-8">
      {groups.map(([title, list]) => list.length > 0 && (
        <section key={title}>
          <h2 className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">{title} · {list.length}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((a) => {
              const s = stage(a.rounds);
              return (
                <li key={a.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <Link to={`/app/hiring/applicants/${a.id}`} className="group flex items-start gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">{initials(a.full_name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-slate-900 group-hover:text-brand-700">{a.full_name}</span>
                      <span className="block truncate text-xs text-slate-500">{a.positions.join(", ") || a.drive_title}</span>
                    </span>
                  </Link>
                  <div className="mt-3"><Badge tone={s.tone}>{a.status === "selected" ? "Selected" : a.status === "hired" ? "Hired" : s.text}</Badge></div>
                  <div className="mt-auto flex items-center gap-3 pt-4 text-sm">
                    <a href={`tel:+91${a.phone}`} className="font-medium text-brand-700 hover:underline">Call</a>
                    <a href={`https://wa.me/91${a.phone}`} target="_blank" rel="noopener noreferrer" className="font-medium text-emerald-700 hover:underline">WhatsApp</a>
                    {s.plan && open(a) && (
                      <Link to={`/app/hiring/applicants/${a.id}/plan?round=${s.plan}`}
                            className="ml-auto rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">Plan round {s.plan}</Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function WeekNav({ start, onChange }: { start: Date; onChange: (d: Date) => void }) {
  return (
    <div className="flex items-center gap-2">
      <Button variant="secondary" onClick={() => onChange(addDays(start, -7))}>←</Button>
      <span className="min-w-48 text-center text-sm font-medium text-slate-700">{dayText(start)} – {dayText(addDays(start, 6))}</span>
      <Button variant="secondary" onClick={() => onChange(addDays(start, 7))}>→</Button>
      <Button variant="ghost" onClick={() => onChange(startOfDay(new Date()))}>Today</Button>
    </div>
  );
}

function Schedule() {
  const { me } = useAuth();
  const [start, setStart] = useState(() => startOfDay(new Date()));
  const [onlyMine, setOnlyMine] = useState(false);
  const span = dayWindow(start, 7);
  const rows = useQuery({ queryKey: ["hiring", "schedule", span.start],
                          queryFn: () => api<ScheduledRound[]>(`/hiring/schedule?start=${encodeURIComponent(span.start)}&end=${encodeURIComponent(span.end)}`) });
  const list = (rows.data ?? []).filter((r) => !onlyMine || r.panel.some((p) => p.id === me?.user.id) || r.coordinator?.id === me?.user.id);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
    .map((d) => [d, list.filter((r) => startOfDay(new Date(r.starts_at)).getTime() === d.getTime())] as const);
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <WeekNav start={start} onChange={setStart} />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} className="size-4 accent-brand-600" />
          Only interviews I'm part of
        </label>
      </div>
      {rows.isLoading ? <Spinner /> : rows.error ? <Alert>{errorMessage(rows.error)}</Alert> : !list.length ? (
        <Empty>No interviews this week.</Empty>
      ) : (
        <div className="space-y-6">
          {days.map(([d, items]) => items.length > 0 && (
            <section key={d.toISOString()}>
              <h2 className="mb-2 text-sm font-semibold text-slate-900">{dayText(d, true)} <span className="font-normal text-slate-400">· {items.length} interview{items.length > 1 ? "s" : ""}</span></h2>
              <ol className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                {items.map((r, i) => {
                  const mine = r.panel.some((p) => p.id === me?.user.id);
                  return (
                    <li key={r.id} className={cx("flex flex-wrap gap-x-6 gap-y-2 px-4 py-3", i > 0 && "border-t border-slate-100", mine && "bg-brand-50/50")}>
                      <div className="w-32 shrink-0">
                        <div className="font-semibold text-slate-900 tabular-nums">{timeText(r.starts_at)}</div>
                        <div className="text-xs text-slate-500">to {timeText(r.ends_at)}</div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link to={`/app/hiring/applicants/${r.application_id}`} className="font-semibold text-slate-900 hover:text-brand-700">{r.name}</Link>
                          <Badge tone={r.round === 2 ? "violet" : "blue"}>Round {r.round}</Badge>
                          {r.status !== "scheduled" && <Badge tone={r.status === "passed" ? "green" : "red"}>{r.status === "passed" ? "Passed" : "Not through"}</Badge>}
                          {r.can_rate && !r.my_rating ? <Badge tone="amber">Your rating needed</Badge> : mine && <Badge tone="amber">You interview</Badge>}
                        </div>
                        <div className="mt-0.5 text-sm text-slate-600">{r.positions.join(", ")} · {r.place}</div>
                        <div className="mt-1 text-xs text-slate-500">
                          With {r.panel.map((p) => p.full_name + (p.role ? ` (${p.role})` : "")).join(", ")}
                          {r.decider && <> · in charge {r.decider.full_name}</>}
                          {r.coordinator && <> · coordinator {r.coordinator.full_name}</>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function MyFreeTime() {
  const qc = useQueryClient();
  const { me } = useAuth();
  const [start, setStart] = useState(() => startOfDay(new Date()));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const span = dayWindow(start, 7);
  const key = ["hiring", "free-time", "me", span.start];
  const free = useQuery({ queryKey: key, enabled: !!me,
                          queryFn: () => api<FreeTime>(`/hiring/free-time?start=${encodeURIComponent(span.start)}&end=${encodeURIComponent(span.end)}&users=${me!.user.id}`) });
  const mine = free.data?.users[String(me?.user.id)];
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));

  async function save(day: Date, bits: boolean[]) {
    setError(null);
    setSaved(false);
    const w = dayWindow(day);
    qc.setQueryData<FreeTime>(key, (old) => old && me ? { ...old, users: { ...old.users, [me.user.id]: { busy: mine?.busy ?? [],
      slots: [...(mine?.slots ?? []).filter((s) => s.end <= w.start || s.start >= w.end), ...toStretches(bits, day)] } } } : old);
    try {
      await api("/hiring/free-time/me", { method: "PUT", body: { ...w, slots: toStretches(bits, day) } });
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e));
    }
    qc.invalidateQueries({ queryKey: ["hiring", "free-time"] });
  }

  return (
    <>
      <p className="mb-4 max-w-3xl text-sm text-slate-600">
        Mark when you can take interviews: press on a time and drag across. Coordinators see it while they plan, and pick times when
        you and the applicant are both free. It saves as you go.
      </p>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <WeekNav start={start} onChange={setStart} />
        <span className="text-sm">{error ? <span className="text-red-700">{error}</span> : saved && <span className="text-emerald-700">Saved ✓</span>}</span>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {free.isLoading || !free.data ? <Spinner /> : (
          <TimeGrid rows={days.map((d) => ({
            key: d.toISOString(), label: dayText(d), editable: true, free: freeCells(mine?.slots ?? [], d), busy: busyCells(mine?.busy ?? [], d),
            onChange: (bits: boolean[]) => save(d, bits),
          }))} />
        )}
        <div className="mt-3"><Legend /></div>
      </div>
    </>
  );
}
