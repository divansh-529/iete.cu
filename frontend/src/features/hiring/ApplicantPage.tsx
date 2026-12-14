import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { api, ApiError, errorMessage } from "../../api/client";
import type { ApplicantDetail, ApplicationStatus, Department, PersonRef, Position } from "../../api/types";
import { Alert, Badge, Button, Card, cx, Field, formatDate, fromInputDateTime, Input, Select, Spinner, Textarea } from "../../components/ui";
import { FormModal } from "../org/modals";
import { PersonPicker } from "../org/PersonPicker";
import { initials, Stars } from "./DrivePage";
import { APPLICANT_STATUS } from "./status";

const NOTE_LABEL: Record<string, string> = { review: "reviewed", interview: "scheduled an interview", hired: "hired" };

/** One applicant's card, opened: every detail and answer, the reviews, and what happens next. */
export function ApplicantPage() {
  const id = Number(useParams().id);
  const qc = useQueryClient();
  const a = useQuery({ queryKey: ["hiring", "applicant", id], queryFn: () => api<ApplicantDetail>(`/hiring/applications/${id}`) });
  const [modal, setModal] = useState<"interview" | "hire" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (a.isLoading) return <Spinner />;
  if (a.error || !a.data) return <Alert>{errorMessage(a.error)}</Alert>;
  const p = a.data;
  const order: number[] = JSON.parse(sessionStorage.getItem(`hiring-order-${p.drive_id}`) ?? "[]");
  const at = order.indexOf(p.id);
  const prev = at > 0 ? order[at - 1] : null;
  const next = at >= 0 && at < order.length - 1 ? order[at + 1] : null;
  const done = p.status === "hired";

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
        <Link to={`/app/hiring/${p.drive_id}`} className="text-sm text-brand-700 hover:underline">← {p.drive_title}</Link>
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
          <Card title="Next step">
            {done ? (
              <Alert tone="green">Hired. Their account is in <Link to="/app/recruitment" className="font-semibold underline">Recruitment</Link>, waiting for approval as usual.</Alert>
            ) : (
              <div className="space-y-2">
                {p.status === "applied" && <Button className="w-full" onClick={() => move("shortlisted")}>Shortlist</Button>}
                <Button className="w-full" variant={p.status === "shortlisted" ? "primary" : "secondary"} onClick={() => setModal("interview")}>
                  {p.interview_at ? "Change the interview" : "Schedule an interview"}
                </Button>
                {p.status !== "selected" && p.status !== "rejected" && <Button className="w-full" variant={p.status === "interview" ? "primary" : "secondary"} onClick={() => move("selected")}>Select</Button>}
                {p.can_hire && <Button className="w-full" onClick={() => setModal("hire")}>Hire into a department</Button>}
                {p.status === "selected" && !p.can_hire && <p className="text-xs text-slate-500">A department Lead or a leader hires selected applicants.</p>}
                {p.status !== "rejected"
                  ? <Button className="w-full" variant="ghost" onClick={() => setModal("reject")}>Not selected</Button>
                  : <Button className="w-full" variant="secondary" onClick={() => move("shortlisted")}>Reconsider (back to shortlist)</Button>}
              </div>
            )}
            {p.interview_at && (
              <div className="mt-4 rounded-lg bg-violet-50 p-3 text-sm text-violet-900">
                <div className="font-semibold">Interview · {formatDate(p.interview_at)}</div>
                <div>{p.interview_place}{p.interviewer && ` · with ${p.interviewer.full_name}`}</div>
              </div>
            )}
          </Card>
          <Card title="History">
            <ol className="space-y-3 border-l-2 border-slate-100 pl-4 text-sm">
              <li className="relative"><Dot />Applied <span className="block text-xs text-slate-400">{formatDate(p.created_at)}</span></li>
              {p.notes.filter((n) => n.kind !== "review").map((n) => (
                <li key={n.id} className="relative">
                  <Dot />
                  <span className="font-medium">{n.by.full_name}</span>{" "}
                  {n.kind === "status" ? <>moved to <strong>{APPLICANT_STATUS[n.status as ApplicationStatus]?.[1] ?? n.status}</strong></> : NOTE_LABEL[n.kind]}
                  {n.note && <span className="block text-slate-600">“{n.note}”</span>}
                  <span className="block text-xs text-slate-400">{formatDate(n.at)}</span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      {modal === "interview" && <InterviewModal applicant={p} onClose={() => setModal(null)} onSaved={refresh} />}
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
    <Card title={`Reviews${reviews.length ? ` (${reviews.length})` : ""}`}>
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
        <Textarea placeholder="Your review: how did the interview go, what stood out?" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
        <div className="flex justify-end"><Button onClick={submit} disabled={busy || note.trim().length < 2}>Add review</Button></div>
      </div>
    </Card>
  );
}

function InterviewModal({ applicant, onClose, onSaved }: { applicant: ApplicantDetail; onClose: () => void; onSaved: (d: ApplicantDetail) => void }) {
  const [at, setAt] = useState("");
  const [place, setPlace] = useState(applicant.interview_place ?? "");
  const [person, setPerson] = useState<PersonRef | null>(applicant.interviewer);
  const [note, setNote] = useState("");
  return (
    <FormModal title={`Interview · ${applicant.full_name}`} submitLabel="Save interview" onClose={onClose}
               onSubmit={async () => {
                 const when = fromInputDateTime(at);
                 if (!when) throw new ApiError(422, "DATE_REQUIRED", "Choose the date and time.");
                 onSaved(await api<ApplicantDetail>(`/hiring/applications/${applicant.id}/interview`, { method: "POST",
                   body: { at: when, place, interviewer_id: person?.id ?? null, note: note || null } }));
               }}>
      <Field label="Date and time"><Input type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} /></Field>
      <Field label="Where"><Input required minLength={2} maxLength={200} value={place} placeholder="C1 Seminar Hall, or a Google Meet link" onChange={(e) => setPlace(e.target.value)} /></Field>
      <Field group label="Who takes it (optional)" hint="They get a notification."><PersonPicker value={person} onChange={setPerson} autoFocus={false} /></Field>
      <Field label="Note (optional)"><Input maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <p className="text-xs text-slate-500">Tell {applicant.full_name} yourself, by call or WhatsApp on {applicant.phone}.</p>
    </FormModal>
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
