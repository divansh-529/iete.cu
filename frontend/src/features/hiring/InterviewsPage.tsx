import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, errorMessage } from "../../api/client";
import type { ApplicantSummary, FreeTime, MyApplicant, ScheduledRound } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Alert, Badge, Button, cx, Empty, PageHeader, Spinner, Tabs } from "../../components/ui";
import { initials } from "./DrivePage";
import { GroupButton } from "./GroupPage";
import { useHiringAccess } from "./HiringPage";
import { ROUND_BADGE, stage } from "./status";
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
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<ApplicantSummary[]>([]);
  if (rows.isLoading) return <Spinner />;
  if (rows.error) return <Alert>{errorMessage(rows.error)}</Alert>;
  const all = rows.data ?? [];
  const open = (a: MyApplicant) => !["hired", "rejected", "selected"].includes(a.status);
  const groups = [
    ["To plan", all.filter((a) => open(a) && stage(a.rounds, a.status).plan)],
    ["Scheduled", all.filter((a) => open(a) && !stage(a.rounds, a.status).plan)],
    ["Done", all.filter((a) => !open(a))],
  ] as const;
  if (!all.length) return <Empty>Nobody is assigned to you yet.</Empty>;
  return (
    <div className="space-y-8">
      {groups[0][1].length > 1 && (
        <div className={cx("flex flex-wrap items-center gap-3", picking && "sticky top-2 z-10 rounded-xl border border-brand-200 bg-brand-50/95 px-4 py-3 shadow-sm backdrop-blur")}>
          {picking && <span className="text-sm font-medium text-brand-900">{chosen.length ? `${chosen.length} chosen` : "Tap 2 to 6 students to interview together"}</span>}
          <Button variant="secondary" className="ml-auto" onClick={() => { setPicking(!picking); setChosen([]); }}>{picking ? "Stop choosing" : "Plan a group interview"}</Button>
          {picking && <GroupButton chosen={chosen} />}
        </div>
      )}
      {groups.map(([title, list]) => list.length > 0 && (
        <section key={title}>
          <h2 className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">{title} · {list.length}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((a) => {
              const s = stage(a.rounds, a.status);
              const pick = picking && !!s.plan && open(a);
              const on = chosen.some((x) => x.id === a.id);
              return (
                <li key={a.id} className={cx("relative flex flex-col rounded-xl border bg-white p-4 shadow-sm", on ? "border-brand-500 ring-2 ring-brand-500" : "border-slate-200")}>
                  {pick && <button type="button" aria-label={`Choose ${a.full_name}`} aria-pressed={on} onClick={() => setChosen(on ? chosen.filter((x) => x.id !== a.id) : [...chosen, a])}
                                   className="absolute inset-0 z-[1] cursor-pointer rounded-xl"><span className={cx("absolute -top-2 -left-2 flex size-6 items-center justify-center rounded-full border-2 text-xs font-bold",
                                     on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white")}>{on && "✓"}</span></button>}
                  <Link to={`/app/hiring/applicants/${a.id}`} className="group flex items-start gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">{initials(a.full_name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-slate-900 group-hover:text-brand-700">{a.full_name}</span>
                      <span className={cx("block truncate text-xs", !a.preferences.length && a.positions.length > 1 ? "text-amber-700" : "text-slate-500")}>
                        {a.preferences.length ? `Top choice: ${a.preferences.join(", ")}` : a.positions.length > 1 ? `${a.positions.length} positions · call to set top choice` : a.positions.join(", ") || a.drive_title}
                      </span>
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
  // Students interviewed together are one entry.
  const groups = new Map<string, ScheduledRound[]>();
  for (const r of list) {
    const key = r.group_key ? `${r.group_key} ${r.starts_at}` : `${r.id}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
    .map((d) => [d, [...groups.values()].filter(([r]) => startOfDay(new Date(r.starts_at)).getTime() === d.getTime())] as const);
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
                {items.map((g, i) => {
                  const r = g.find((x) => x.status === "scheduled") ?? g[0];
                  const toRate = g.filter((x) => x.can_rate && !x.my_rating).length;
                  const coordinators = [...new Set(g.map((x) => x.coordinator?.full_name).filter(Boolean))].join(", ");
                  const mine = r.panel.some((p) => p.id === me?.user.id);
                  return (
                    <li key={r.id} className={cx("flex gap-x-3 px-4 py-3 sm:gap-x-6", i > 0 && "border-t border-slate-100", mine && "bg-brand-50/50")}>
                      <div className="w-20 shrink-0 sm:w-32">
                        <div className="font-semibold text-slate-900 tabular-nums">{timeText(r.starts_at)}</div>
                        <div className="text-xs text-slate-500">to {timeText(r.ends_at)}</div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link to={r.group_key ? `/app/hiring/groups/${r.group_key}` : `/app/hiring/applicants/${r.application_id}`} className="font-semibold text-slate-900 hover:text-brand-700">{g.map((x) => x.name).join(", ")}</Link>
                          {g.length > 1 && <Badge tone="slate">Group of {g.length}</Badge>}
                          <Badge tone={r.round === 2 ? "violet" : "blue"}>Round {r.round}</Badge>
                          {r.status !== "scheduled" && (g.length > 1 ? <Badge tone="green">Decided</Badge> : <Badge tone={ROUND_BADGE[r.status][0]}>{ROUND_BADGE[r.status][1]}</Badge>)}
                          {toRate ? <Badge tone="amber">{g.length > 1 ? `${toRate} to rate` : "Your rating needed"}</Badge> : mine && <Badge tone="amber">You interview</Badge>}
                        </div>
                        <div className="mt-0.5 text-sm text-slate-600">{r.positions.filter((p) => g.every((x) => x.positions.includes(p))).join(", ")} · {r.place}</div>
                        <div className="mt-1 text-xs text-slate-500">
                          With {r.panel.map((p) => p.full_name + (p.role ? ` (${p.role})` : "")).join(", ")}
                          {r.decider && <> · in charge {r.decider.full_name}</>}
                          {coordinators && <> · coordinator {coordinators}</>}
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
