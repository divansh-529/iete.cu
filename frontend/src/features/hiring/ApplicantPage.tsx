import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { api, ApiError, errorMessage } from "../../api/client";
import type { ApplicantDetail, ApplicationStatus, Department, InterviewRound, PersonRef, Position } from "../../api/types";
import { Alert, Badge, Button, Card, cx, Field, formatDate, Input, Select, Spinner, Textarea } from "../../components/ui";
import { FormModal } from "../org/modals";
import { PersonPicker } from "../org/PersonPicker";
import { initials, Stars } from "./DrivePage";
import { useHiringAccess } from "./HiringPage";
import { DeciderModal, missingRatings, RatingList, RoundRatings } from "./RoundRatings";
import { APPLICANT_STATUS, ROUND_PANEL } from "./status";
import { dayText, timeText } from "./TimeGrid";

const NOTE_LABEL: Record<string, string> = { review: "reviewed", interview: "scheduled an interview", hired: "hired" };

/** One applicant's card, opened: every detail and answer, the reviews, and what happens next. */
export function ApplicantPage() {
  const id = Number(useParams().id);
  const qc = useQueryClient();
  const a = useQuery({ queryKey: ["hiring", "applicant", id], queryFn: () => api<ApplicantDetail>(`/hiring/applications/${id}`) });
  const access = useHiringAccess();
  const [modal, setModal] = useState<"hire" | "reject" | "coordinator" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (a.isLoading) return <Spinner />;
  if (a.error || !a.data) return <Alert>{errorMessage(a.error)}</Alert>;
  const p = a.data;
  const order: number[] = JSON.parse(sessionStorage.getItem(`hiring-order-${p.drive_id}`) ?? "[]");
  const at = order.indexOf(p.id);
  const prev = at > 0 ? order[at - 1] : null;
  const next = at >= 0 && at < order.length - 1 ? order[at + 1] : null;
  const done = p.status === "hired";
  const reviewer = !!access.data?.can_review;

  const refresh = (data?: ApplicantDetail) => {
    if (data) qc.setQueryData(["hiring", "applicant", id], data);
    qc.invalidateQueries({ queryKey: ["hiring"] });
  };
  async function move(status: ApplicationStatus, note?: string) {
    setError(null);
    try {
      refresh(await api<ApplicantDetail>(`/hiring/applications/${id}/status`, { method: "POST", body: { status, note: note ?? null } }));
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const whatsapp = `https://wa.me/91${p.phone}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {reviewer ? <Link to={`/app/hiring/${p.drive_id}`} className="text-sm text-brand-700 hover:underline">← {p.drive_title}</Link>
                  : <Link to="/app/hiring/interviews" className="text-sm text-brand-700 hover:underline">← My applicants</Link>}
        {at >= 0 && (
          <div className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">{at + 1} of {order.length}</span>
            <NavButton to={prev} label="← Previous" />
            <NavButton to={next} label="Next →" />
          </div>
        )}
      </div>

      <section className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="h-20 bg-[linear-gradient(110deg,var(--color-brand-700),var(--color-brand-500))]" />
        <div className="flex flex-wrap items-end gap-4 px-6 pb-6">
          <span className="-mt-10 flex size-20 items-center justify-center rounded-2xl bg-white text-2xl font-bold text-brand-700 shadow-md ring-4 ring-white">
            {initials(p.full_name)}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold text-slate-900">{p.full_name}</h1>
            <p className="text-sm text-slate-500">UID {p.uid} · {p.course} · {p.year} year{p.block && ` · Block ${p.block}`} · applied {formatDate(p.created_at)}</p>
          </div>
          <div className="flex items-center gap-3">
            <Stars value={p.rating} />
            <Badge tone={APPLICANT_STATUS[p.status][0]}>{APPLICANT_STATUS[p.status][1]}</Badge>
          </div>
        </div>
        <div className="grid border-t border-slate-100 sm:grid-cols-3">
          <Contact label="Mobile" value={p.phone} href={`tel:+91${p.phone}`} extra={<a href={whatsapp} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-emerald-700 hover:underline">WhatsApp ↗</a>} />
          <Contact label="Email" value={p.email} href={`mailto:${p.email}`} />
          <Contact label="Applying for" value={p.positions.join(", ") || "—"} />
        </div>
      </section>

      {error && <div className="mt-4"><Alert>{error}</Alert></div>}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <Card title="Answers">
            {!p.answers.length ? <p className="text-sm text-slate-500">This form had no extra questions.</p> : (
              <dl className="space-y-5">
                {p.answers.map((ans) => (
                  <div key={ans.id}>
                    <dt className="text-sm font-medium text-slate-500">{ans.label}</dt>
                    <dd className="mt-1 whitespace-pre-wrap text-[15px] text-slate-900"><Answer value={ans.value} /></dd>
                  </div>
                ))}
              </dl>
            )}
          </Card>
          <Reviews applicant={p} onSaved={refresh} />
        </div>

        <div className="space-y-5">
          <Interviews applicant={p} onSaved={refresh} onCoordinator={() => setModal("coordinator")} />
          {reviewer && <Card title="Next step">
            {done ? (
              <Alert tone="green">Hired. Their account is in <Link to="/app/recruitment" className="font-semibold underline">Recruitment</Link>, waiting for approval as usual.</Alert>
            ) : (
              <div className="space-y-2">
                {p.status === "applied" && p.can_change_status && <Button className="w-full" onClick={() => move("shortlisted")}>Shortlist</Button>}
                {p.can_select && p.status !== "selected" && p.status !== "rejected" && <Button className="w-full" variant={p.status === "interview" ? "primary" : "secondary"} onClick={() => move("selected")}>Select</Button>}
                {p.can_hire && <Button className="w-full" onClick={() => setModal("hire")}>Hire into a department</Button>}
                {p.status === "selected" && !p.can_hire && <p className="text-xs text-slate-500">A department Lead or a leader hires selected applicants.</p>}
                {!p.can_change_status
                  ? p.status !== "selected" && <p className="text-sm text-slate-500">{p.status === "rejected" ? "Only the Chairperson or Vice Chairperson can reconsider this." : "The person in charge of each interview round passes or fails them."}</p>
                  : p.status !== "rejected"
                  ? <Button className="w-full" variant="ghost" onClick={() => setModal("reject")}>Not selected</Button>
                  : <Button className="w-full" variant="secondary" onClick={() => move("shortlisted")}>Reconsider (back to shortlist)</Button>}
              </div>
            )}
            {p.interview_at && !p.interview_rounds.length && (
              <div className="mt-4 rounded-lg bg-violet-50 p-3 text-sm text-violet-900">
                <div className="font-semibold">Interview · {formatDate(p.interview_at)}</div>
                <div>{p.interview_place}{p.interviewer && ` · with ${p.interviewer.full_name}`}</div>
              </div>
            )}
          </Card>}
          <Card title="History">
            <ol className="space-y-3 border-l-2 border-slate-100 pl-4 text-sm">
              <li className="relative"><Dot />Applied <span className="block text-xs text-slate-400">{formatDate(p.created_at)}</span></li>
              {p.notes.filter((n) => n.kind !== "review").map((n) => (
                <li key={n.id} className="relative">
                  <Dot />
                  <span className="font-medium">{n.by.full_name}</span>{" "}
                  {n.kind === "status" ? <>moved to <strong>{APPLICANT_STATUS[n.status as ApplicationStatus]?.[1] ?? n.status}</strong></>
                    : n.kind === "round" || n.kind === "coordinator" ? <span className="block text-slate-700">{n.note}</span> : NOTE_LABEL[n.kind]}
                  {n.note && n.kind !== "round" && n.kind !== "coordinator" && <span className="block text-slate-600">“{n.note}”</span>}
                  <span className="block text-xs text-slate-400">{formatDate(n.at)}</span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      {modal === "coordinator" && <CoordinatorModal applicant={p} onClose={() => setModal(null)} onSaved={() => refresh()} />}
      {modal === "hire" && <HireModal applicant={p} onClose={() => setModal(null)} onSaved={refresh} />}
      {modal === "reject" && (
        <RejectModal name={p.full_name} onClose={() => setModal(null)} onSubmit={(note) => move("rejected", note)} />
      )}
    </>
  );
}

function NavButton({ to, label }: { to: number | null; label: string }) {
  return to == null
    ? <span className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-300">{label}</span>
    : <Link to={`/app/hiring/applicants/${to}`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">{label}</Link>;
}

function Dot() {
  return <span className="absolute top-1.5 -left-[1.4rem] size-2.5 rounded-full bg-brand-500 ring-4 ring-white" />;
}

function Contact({ label, value, href, extra }: { label: string; value: string; href?: string; extra?: ReactNode }) {
  return (
    <div className="border-slate-100 px-6 py-4 sm:border-r last:border-r-0">
      <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</div>
      {href ? <a href={href} className="mt-0.5 block truncate font-medium text-brand-700 hover:underline">{value}</a>
            : <div className="mt-0.5 font-medium text-slate-900">{value}</div>}
      {extra}
    </div>
  );
}

function Answer({ value }: { value: string | string[] | null }) {
  if (value == null || (Array.isArray(value) && !value.length)) return <span className="text-slate-400">No answer</span>;
  if (Array.isArray(value)) return <>{value.join(", ")}</>;
  if (/^(https?:\/\/)?[\w-]+(\.[\w-]+)+\S*$/i.test(value) && !value.includes(" ")) {
    const href = value.startsWith("http") ? value : `https://${value}`;
    return <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-brand-700 underline">{value}</a>;
  }
  return <>{value}</>;
}

function Reviews({ applicant, onSaved }: { applicant: ApplicantDetail; onSaved: (d: ApplicantDetail) => void }) {
  const [note, setNote] = useState("");
  const [rating, setRating] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reviews = applicant.notes.filter((n) => n.kind === "review");
  async function submit() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<ApplicantDetail>(`/hiring/applications/${applicant.id}/reviews`, { method: "POST", body: { note, rating: rating || null } }));
      setNote("");
      setRating(0);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title={`Application reviews${reviews.length ? ` (${reviews.length})` : ""}`}>
      <ul className="space-y-4">
        {reviews.map((r) => (
          <li key={r.id} className="rounded-lg bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium text-slate-900">{r.by.full_name}</span>
              <span className="flex items-center gap-2"><Stars value={r.rating} /><span className="text-xs text-slate-400">{formatDate(r.at)}</span></span>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{r.note}</p>
          </li>
        ))}
      </ul>
      <div className={cx("space-y-3", reviews.length > 0 && "mt-5 border-t border-slate-100 pt-5")}>
        {error && <Alert>{error}</Alert>}
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`}
                    onClick={() => setRating(rating === n ? 0 : n)}
                    className={cx("text-2xl leading-none transition hover:scale-110", n <= rating ? "text-amber-500" : "text-slate-300")}>★</button>
          ))}
          <span className="ml-2 text-xs text-slate-500">{rating ? `${rating} of 5` : "Rating (optional)"}</span>
        </div>
        <Textarea placeholder="Your review of the application. The whole hiring team sees it." value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
        <div className="flex justify-end"><Button onClick={submit} disabled={busy || note.trim().length < 2}>Add review</Button></div>
      </div>
    </Card>
  );
}

function RejectModal({ name, onClose, onSubmit }: { name: string; onClose: () => void; onSubmit: (note: string) => Promise<void> }) {
  const [note, setNote] = useState("");
  return (
    <FormModal title={`Not selecting ${name}?`} submitLabel="Not selected" danger onClose={onClose} onSubmit={() => onSubmit(note)}>
      <Field label="Reason (only the team sees it)"><Textarea maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </FormModal>
  );
}

function HireModal({ applicant, onClose, onSaved }: { applicant: ApplicantDetail; onClose: () => void; onSaved: (d: ApplicantDetail) => void }) {
  const [dept, setDept] = useState("");
  const [position, setPosition] = useState("");
  const [note, setNote] = useState("");
  const departments = useQuery({ queryKey: ["departments", false], queryFn: () => api<Department[]>("/departments") });
  const positions = useQuery({ queryKey: ["positions", "dept", dept], enabled: !!dept,
                               queryFn: () => api<Position[]>(`/positions?department_id=${dept}`) });
  const open = (positions.data ?? []).filter((p) => p.status === "active" && p.holders.length < p.max_holders);
  return (
    <FormModal title={`Hire ${applicant.full_name}`} submitLabel="Hire and send for approval" onClose={onClose}
               onSubmit={async () => {
                 if (!dept) throw new ApiError(422, "DEPARTMENT_REQUIRED", "Choose a department.");
                 onSaved(await api<ApplicantDetail>(`/hiring/applications/${applicant.id}/hire`, { method: "POST",
                   body: { department_id: Number(dept), position_id: position ? Number(position) : null, note: note || null } }));
               }}>
      <Field label="Department">
        <Select required value={dept} onChange={(e) => { setDept(e.target.value); setPosition(""); }}>
          <option value="">Choose…</option>
          {departments.data?.filter((d) => d.status === "active").map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
      </Field>
      {dept && (
        <Field label="Position (optional)">
          <Select value={position} onChange={(e) => setPosition(e.target.value)}>
            <option value="">Member, no position</option>
            {open.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </Select>
        </Field>
      )}
      <Field label="Note for the approver (optional)"><Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <p className="text-xs text-slate-500">
        This proposes {applicant.full_name} ({applicant.email}) as a member. Once the Chairperson, Vice Chairperson or Secretary
        approves it in Recruitment, their account is created and they can sign in.
      </p>
    </FormModal>
  );
}

function Interviews({ applicant: p, onSaved, onCoordinator }: { applicant: ApplicantDetail; onSaved: (d: ApplicantDetail) => void; onCoordinator: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<{ round: InterviewRound; result: "passed" | "failed" } | null>(null);
  const [charging, setCharging] = useState<InterviewRound | null>(null);
  const r1 = p.interview_rounds.find((r) => r.round === 1);
  const r2 = p.interview_rounds.find((r) => r.round === 2);
  const closed = p.status === "hired" || p.status === "rejected";
  async function cancel(r: InterviewRound) {
    if (!confirm(`Cancel round ${r.round} on ${dayText(r.starts_at)} at ${timeText(r.starts_at)}? The interviewers are told.`)) return;
    setError(null);
    try {
      onSaved(await api<ApplicantDetail>(`/hiring/rounds/${r.id}/cancel`, { method: "POST" }));
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <Card title="Interviews">
      <div className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2.5">
        <div className="min-w-0 text-sm">
          <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">Coordinator</div>
          <div className={cx("truncate font-medium", p.coordinator ? "text-slate-900" : "text-amber-700")}>{p.coordinator?.full_name ?? "Not assigned yet"}</div>
        </div>
        {p.can_assign_coordinator && <Button variant="secondary" onClick={onCoordinator}>{p.coordinator ? "Change" : "Assign"}</Button>}
      </div>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <ol className="space-y-3">
        {([1, 2] as const).map((n) => {
          const r = n === 1 ? r1 : r2;
          const canPlan = p.can_schedule && !closed && !r && (n === 1 || r1?.status === "passed");
          return (
            <li key={n} className={cx("rounded-lg border p-3", r?.status === "scheduled" ? "border-violet-200 bg-violet-50/60" : "border-slate-200")}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">Round {n}</span>
                {r ? <Badge tone={r.status === "scheduled" ? "violet" : r.status === "passed" ? "green" : "red"}>
                       {r.status === "scheduled" ? "Scheduled" : r.status === "passed" ? "Passed" : "Not through"}</Badge>
                   : <span className="text-xs text-slate-400">{n === 2 && r1?.status !== "passed" ? "After round 1" : "Not planned"}</span>}
              </div>
              {r ? (
                <div className="mt-1.5 space-y-1 text-sm">
                  <div className="font-medium text-slate-800">{dayText(r.starts_at)}, {timeText(r.starts_at)} – {timeText(r.ends_at)}</div>
                  <div className="text-slate-600">{r.place}</div>
                  <div className="text-xs text-slate-500">With {r.panel.map((x) => x.full_name + (x.role ? ` (${x.role})` : "")).join(", ")}</div>
                  {r.status === "scheduled" && (
                    <div className="flex flex-wrap items-center gap-x-2 text-sm">
                      <span className="text-slate-500">In charge:</span>
                      <span className={cx("font-medium", r.decider ? "text-slate-900" : "text-amber-700")}>{r.decider?.full_name ?? "Not chosen yet"}</span>
                      {r.can_set_decider && !closed && <button type="button" onClick={() => setCharging(r)} className="font-medium text-brand-700 hover:underline">Change</button>}
                    </div>
                  )}
                  {r.status !== "scheduled" && r.decided_by && <div className="text-xs text-slate-500">{r.status === "passed" ? "Passed" : "Not passed"} by {r.decided_by.full_name}</div>}
                  {r.result_note && <div className="text-slate-700">“{r.result_note}”</div>}
                  {(r.status === "scheduled" || r.rated_by.length > 0 || !!r.ratings?.length) && <RoundRatings round={r} closed={closed} onSaved={onSaved} />}
                  {r.status === "scheduled" && !closed && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      {r.can_decide && <Button onClick={() => setDeciding({ round: r, result: "passed" })}>Passed ✓</Button>}
                      {r.can_decide && <Button variant="secondary" onClick={() => setDeciding({ round: r, result: "failed" })}>Not through</Button>}
                      {p.can_schedule && <Link to={`/app/hiring/applicants/${p.id}/plan?round=${n}`} className="rounded-lg px-2 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50">Move</Link>}
                      {p.can_schedule && <button type="button" onClick={() => cancel(r)} className="rounded-lg px-2 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50">Cancel</button>}
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-xs text-slate-500">With {ROUND_PANEL[n]}.</p>
              )}
              {canPlan && (
                <Link to={`/app/hiring/applicants/${p.id}/plan?round=${n}`}
                      className="mt-3 block rounded-lg bg-brand-600 px-3 py-2 text-center text-sm font-medium text-white hover:bg-brand-700">Plan round {n}</Link>
              )}
            </li>
          );
        })}
      </ol>
      {charging && <DeciderModal round={charging} onClose={() => setCharging(null)} onSaved={onSaved} />}
      {deciding && <DecideModal applicant={p} {...deciding} onClose={() => setDeciding(null)} onSaved={onSaved} />}
    </Card>
  );
}

function DecideModal({ applicant, round, result, onClose, onSaved }: {
  applicant: ApplicantDetail; round: InterviewRound; result: "passed" | "failed"; onClose: () => void; onSaved: (d: ApplicantDetail) => void;
}) {
  const [note, setNote] = useState("");
  const first = applicant.full_name.split(" ")[0];
  const missing = missingRatings(round);
  const outcome = result === "failed" ? `${first} is marked not selected.`
    : round.round === 1 ? `${first} goes on to round 2 with the Chairperson and Vice Chairperson, and the coordinator plans it.`
    : `${first} is selected, ready to be hired into a department.`;
  return (
    <FormModal title={result === "passed" ? `${first} passed round ${round.round}` : `${first} is not through round ${round.round}`}
               submitLabel={result === "passed" ? "Passed" : "Not through"} danger={result === "failed"} onClose={onClose}
               onSubmit={async () => onSaved(await api<ApplicantDetail>(`/hiring/rounds/${round.id}/result`, { method: "POST", body: { result, note: note || null } }))}>
      <p className="text-sm text-slate-600">{outcome}</p>
      {missing.length > 0 && <Alert tone="amber">No rating yet from {missing.map((x) => x.full_name).join(", ")}. Once you decide, they can't add one.</Alert>}
      {!!round.ratings?.length && (
        <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg bg-slate-50 p-3">
          <div className="text-sm font-medium text-slate-900">Average {round.average}/10</div>
          <RatingList round={round} />
        </div>
      )}
      <Field label="Note on the decision (optional, the whole hiring team sees it)"><Textarea maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </FormModal>
  );
}

function CoordinatorModal({ applicant, onClose, onSaved }: { applicant: ApplicantDetail; onClose: () => void; onSaved: () => void }) {
  const [person, setPerson] = useState<PersonRef | null>(applicant.coordinator);
  return (
    <FormModal title={`Coordinator for ${applicant.full_name}`} submitLabel="Save" onClose={onClose}
               onSubmit={async () => {
                 await api("/hiring/coordinators", { method: "POST", body: { application_ids: [applicant.id], coordinator_id: person?.id ?? null } });
                 onSaved();
               }}>
      <Field group label="Team member" hint="They're told, and see this applicant under Hiring → Interviews."><PersonPicker source="/hiring/people" value={person} onChange={setPerson} /></Field>
    </FormModal>
  );
}
