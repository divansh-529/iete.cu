import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, errorMessage } from "../../api/client";
import type { ApplicantSummary, GroupInterview, GroupStudent } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Alert, Badge, Button, cx, Spinner } from "../../components/ui";
import { DeciderModal, DecisionButtons, RoundRatings, SitInButton } from "./RoundRatings";
import { groupProblem, ROUND_BADGE } from "./status";
import { dayText, timeText } from "./TimeGrid";

/** Plans a group interview for the chosen applicants, or says why they can't be interviewed together. */
export function GroupButton({ chosen }: { chosen: ApplicantSummary[] }) {
  const navigate = useNavigate();
  const { round, problem } = groupProblem(chosen);
  return (
    <>
      <Button disabled={!!problem} onClick={() => navigate(`/app/hiring/groups/plan?ids=${chosen.map((a) => a.id).join(",")}&round=${round}`)}>Group interview</Button>
      {problem && chosen.length > 0 && <span className="basis-full text-xs text-slate-600">Group interview: {problem}</span>}
    </>
  );
}

/** One group interview: the students side by side, each with their own rating and result. */
export function GroupPage() {
  const { key } = useParams();
  const { me } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const group = useQuery({ queryKey: ["hiring", "group", key], queryFn: () => api<GroupInterview>(`/hiring/groups/${key}`) });
  const [charging, setCharging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (group.isLoading) return <Spinner />;
  if (!group.data) return <Alert>{errorMessage(group.error)}</Alert>;
  const g = group.data;
  const r = g.current;
  const live = r.status === "scheduled";
  const refresh = () => { qc.invalidateQueries({ queryKey: ["hiring"] }); };
  const iRate = g.students.some((s) => s.round.can_rate);
  const toRate = g.students.filter((s) => s.round.can_rate && !s.round.my_rating).length;

  async function act(path: string, after: () => void) {
    setError(null);
    try {
      await api(path, { method: "POST" });
      after();
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const cancelAll = () => {
    if (!confirm("Cancel this group interview for everyone not decided yet? The interviewers are told.")) return;
    const anyDecided = g.students.some((s) => s.round.status !== "scheduled");
    act(`/hiring/groups/${g.key}/cancel`, () => { if (!anyDecided) navigate("/app/hiring/interviews?tab=schedule"); });
  };
  const takeOut = (s: GroupStudent) => {
    if (!confirm(`Take ${s.full_name} out of this group? Their round ${g.round} is cancelled and can be planned again.`)) return;
    act(`/hiring/rounds/${s.round.id}/cancel`, () => { if (g.students.length === 1) navigate("/app/hiring/interviews?tab=schedule"); });
  };

  return (
    <>
      <Link to="/app/hiring/interviews?tab=schedule" className="text-sm text-brand-700 hover:underline">← Interview schedule</Link>
      <section className="mt-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold text-slate-900">Group interview</h1>
          <Badge tone={g.round === 2 ? "violet" : "blue"}>Round {g.round}</Badge>
          <Badge tone="slate">{g.students.length} student{g.students.length === 1 ? "" : "s"}</Badge>
        </div>
        <p className="mt-1 text-sm text-slate-500">{g.positions.join(", ") || g.drive_title}</p>
        <div className="mt-3 text-sm text-slate-700">
          <div className="font-medium text-slate-900">{dayText(r.starts_at, true)}, {timeText(r.starts_at)} – {timeText(r.ends_at)}</div>
          <div>{r.place}</div>
          <div className="mt-1 text-slate-500">With {r.panel.map((p) => p.full_name + (p.role ? ` (${p.role})` : "")).join(", ")}</div>
          {live && (
            <div className="mt-1 flex flex-wrap gap-x-2">
              <span className="text-slate-500">In charge:</span>
              <span className={cx("font-medium", r.decider ? "text-slate-900" : "text-amber-700")}>{r.decider?.full_name ?? "Not chosen yet"}{r.decider?.id === me?.user.id && " (you)"}</span>
              {r.can_set_decider && <button type="button" onClick={() => setCharging(true)} className="font-medium text-brand-700 hover:underline">Change</button>}
            </div>
          )}
        </div>
        {error && <div className="mt-3"><Alert>{error}</Alert></div>}
        {live && (g.can_schedule || r.can_sit_in) && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <SitInButton round={r} onSaved={refresh} />
            {g.can_schedule && <Link to={`/app/hiring/groups/${g.key}/plan`} className="rounded-lg px-2 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50">Move the group</Link>}
            {g.can_schedule && <button type="button" onClick={cancelAll} className="rounded-lg px-2 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50">Cancel the group</button>}
          </div>
        )}
      </section>

      <nav aria-label="Students in this group" className="sticky top-0 z-10 -mx-1 my-4 flex gap-2 overflow-x-auto bg-slate-50/95 px-1 py-2 backdrop-blur">
        {g.students.map((s) => {
          const ok = s.round.status !== "scheduled" || (iRate && !!s.round.my_rating);
          return (
            <button key={s.id} type="button" onClick={() => document.getElementById(`student-${s.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                    className={cx("shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium", ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-300 bg-white text-slate-700")}>
              {s.full_name.split(" ")[0]}{ok && " ✓"}
            </button>
          );
        })}
      </nav>
      {toRate > 0 && <p className="mb-4 text-sm font-medium text-amber-700">{toRate} student{toRate > 1 ? "s" : ""} left for you to rate.</p>}

      <ul className="grid items-start gap-5 lg:grid-cols-2">
        {g.students.map((s) => {
          const x = s.round;
          const closed = s.status === "hired" || s.status === "rejected";
          const [tone, text] = ROUND_BADGE[x.status];
          return (
            <li key={s.id} id={`student-${s.id}`} className={cx("scroll-mt-16 rounded-xl border bg-white p-4 shadow-sm", x.status === "scheduled" ? "border-violet-200" : "border-slate-200")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-slate-900">{s.full_name}</h2>
                  <p className="text-xs text-slate-500">{s.uid} · {s.course} · {s.year} year{s.block && ` · Block ${s.block}`}</p>
                  <Link to={`/app/hiring/applicants/${s.id}`} className="text-sm font-medium text-brand-700 hover:underline">Read the application</Link>
                </div>
                <Badge tone={tone}>{x.status === "passed" && s.status === "selected" ? "Selected" : text}</Badge>
              </div>
              {x.decided_by && <p className="mt-2 text-xs text-slate-500">Decided by {x.decided_by.full_name}{x.result_note && <>: “{x.result_note}”</>}</p>}
              <RoundRatings round={x} closed={closed} onSaved={refresh} />
              {x.status === "scheduled" && !closed && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <DecisionButtons round={x} name={s.full_name} onSaved={refresh} />
                  {g.can_schedule && <button type="button" onClick={() => takeOut(s)} className="ml-auto rounded-lg px-2 py-1.5 text-sm text-slate-500 hover:bg-slate-100">Take out</button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {charging && <DeciderModal round={r} onClose={() => setCharging(false)} onSaved={refresh} />}
    </>
  );
}
