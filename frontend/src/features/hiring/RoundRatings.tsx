import { useState } from "react";
import { api, errorMessage } from "../../api/client";
import type { ApplicantDetail, InterviewRound, PersonRef } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Alert, Button, cx, Field, Select, Textarea } from "../../components/ui";
import { FormModal } from "../org/modals";
import { dayText, timeText } from "./TimeGrid";

/** The interviewers whose rating isn't in yet. */
export function missingRatings(r: InterviewRound) {
  return r.panel.filter((p) => !r.rated_by.includes(p.id));
}

/** A round's ratings: your own, and everyone's if you may see them (the server leaves them out otherwise). */
export function RoundRatings({ round: r, closed, onSaved }: { round: InterviewRound; closed: boolean; onSaved: (d: ApplicantDetail) => void }) {
  const [editing, setEditing] = useState(false);
  const canRate = r.can_rate && !closed;
  const missing = missingRatings(r);
  return (
    <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium text-slate-900">Ratings</span>
        <span className="text-xs text-slate-500">
          {r.rated_by.length} of {r.panel.length} given{r.average != null && <> · average <strong className="text-sm text-slate-900">{r.average}</strong>/10</>}
        </span>
      </div>
      {r.ratings ? <RatingList round={r} /> : r.my_rating && !editing && (
        <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
          <div className="flex items-center justify-between gap-2 text-sm"><span className="font-medium text-slate-900">Your rating</span><Score value={r.my_rating.rating} /></div>
          <p className="mt-1 text-sm break-words whitespace-pre-wrap text-slate-700">{r.my_rating.remarks}</p>
        </div>
      )}
      {missing.length > 0 && <p className="text-xs text-amber-700">Waiting for {missing.map((p) => p.full_name).join(", ")}</p>}
      {canRate && (editing || !r.my_rating
        ? <RatingForm round={r} onSaved={(d) => { setEditing(false); onSaved(d); }} onCancel={r.my_rating ? () => setEditing(false) : undefined} />
        : <button type="button" onClick={() => setEditing(true)} className="text-sm font-medium text-brand-700 hover:underline">Change my rating</button>)}
    </div>
  );
}

export function RatingList({ round: r }: { round: InterviewRound }) {
  return (
    <ul className="space-y-2">
      {r.ratings?.map((x) => (
        <li key={x.person.id} className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
          <div className="flex items-start justify-between gap-2 text-sm">
            <span className="min-w-0">
              <span className="font-medium text-slate-900">{x.person.full_name}</span>
              {x.person.role && <span className="block text-xs text-slate-500">{x.person.role}</span>}
            </span>
            <Score value={x.rating} />
          </div>
          <p className="mt-1 text-sm break-words whitespace-pre-wrap text-slate-700">{x.remarks}</p>
        </li>
      ))}
    </ul>
  );
}

function Score({ value }: { value: number }) {
  return <span className="shrink-0 rounded-md bg-brand-50 px-2 py-0.5 text-sm font-semibold text-brand-700 tabular-nums">{value}/10</span>;
}

function RatingForm({ round: r, onSaved, onCancel }: { round: InterviewRound; onSaved: (d: ApplicantDetail) => void; onCancel?: () => void }) {
  const [rating, setRating] = useState(r.my_rating?.rating ?? 0);
  const [remarks, setRemarks] = useState(r.my_rating?.remarks ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<ApplicantDetail>(`/hiring/rounds/${r.id}/rating`, { method: "PUT", body: { rating, remarks } }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3 rounded-lg bg-white p-3 ring-1 ring-slate-200">
      <div className="text-sm font-medium text-slate-900">Your rating out of 10</div>
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Rating out of 10">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} out of 10`} onClick={() => setRating(n)}
                  className={cx("h-10 rounded-lg border text-sm font-semibold tabular-nums transition",
                    rating === n ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-brand-500")}>{n}</button>
        ))}
      </div>
      <Textarea aria-label="Remarks" placeholder="Your remarks: how did it go, what stood out?" value={remarks} maxLength={2000} onChange={(e) => setRemarks(e.target.value)} />
      <p className="text-xs text-slate-500">Seen by the person in charge, the Chairperson, Vice Chairperson and Secretary, not by the other interviewers.</p>
      <div className="flex justify-end gap-2">
        {onCancel && <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>}
        <Button onClick={save} disabled={busy || !rating || remarks.trim().length < 2}>{busy ? "Saving…" : "Save rating"}</Button>
      </div>
    </div>
  );
}

/** Hand the pass or fail decision to another interviewer, such as when the Secretary is away. */
export function DeciderModal({ round: r, onClose, onSaved }: { round: InterviewRound; onClose: () => void; onSaved: (d: ApplicantDetail) => void }) {
  const [person, setPerson] = useState(r.decider ? String(r.decider.id) : "");
  return (
    <FormModal title={`Who is in charge of round ${r.round}?`} submitLabel="Save" onClose={onClose}
               onSubmit={async () => onSaved(await api<ApplicantDetail>(`/hiring/rounds/${r.id}/decider`, { method: "POST", body: { user_id: Number(person) } }))}>
      <Field label="Decides pass or fail"><DeciderSelect people={r.panel} value={person} onChange={setPerson} /></Field>
      <p className="text-sm text-slate-600">
        They see every interviewer's rating and remarks, and only they can pass or fail the applicant. To choose someone who isn't an
        interviewer yet, add them with Move first.
      </p>
    </FormModal>
  );
}

export function DeciderSelect({ people, value, onChange }: { people: (PersonRef & { role: string | null })[]; value: string; onChange: (v: string) => void }) {
  return (
    <Select required value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose…</option>
      {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.role ? ` · ${p.role}` : ""}</option>)}
    </Select>
  );
}

type Result = "passed" | "failed" | "selected";

/** Pass, fail or select on the spot: shown only to the person in charge. */
export function DecisionButtons({ round: r, name, onSaved }: { round: InterviewRound; name: string; onSaved: (d: ApplicantDetail) => void }) {
  const [result, setResult] = useState<Result | null>(null);
  if (!r.can_decide) return null;
  return (
    <>
      <Button onClick={() => setResult("passed")}>Passed ✓</Button>
      <Button variant="secondary" onClick={() => setResult("failed")}>Not through</Button>
      {r.can_select_now && <Button variant="secondary" onClick={() => setResult("selected")}>Select now · no round 2</Button>}
      {result && <DecideModal round={r} name={name} result={result} onClose={() => setResult(null)} onSaved={onSaved} />}
    </>
  );
}

function DecideModal({ round, name, result, onClose, onSaved }: {
  round: InterviewRound; name: string; result: Result; onClose: () => void; onSaved: (d: ApplicantDetail) => void;
}) {
  const [note, setNote] = useState("");
  const first = name.split(" ")[0];
  const missing = missingRatings(round);
  const title = { passed: `${first} passed round ${round.round}`, failed: `${first} is not through round ${round.round}`, selected: `Select ${first} now?` }[result];
  const outcome = result === "failed" ? `${first} is marked not selected.`
    : result === "passed" && round.round === 1 ? `${first} goes on to round 2 with the Chairperson and Vice Chairperson, and the coordinator plans it.`
    : `${first} is selected, ready to be hired into a department${result === "selected" ? ", with no round 2" : ""}.`;
  return (
    <FormModal title={title} submitLabel={{ passed: "Passed", failed: "Not through", selected: "Select" }[result]} danger={result === "failed"} onClose={onClose}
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

/** The Chairperson or Vice Chairperson joins round 1 as an interviewer, with its whole group. */
export function SitInButton({ round: r, onSaved }: { round: InterviewRound; onSaved: (d: ApplicantDetail) => void }) {
  const [open, setOpen] = useState(false);
  const { me } = useAuth();
  if (!r.can_sit_in) return null;
  const joined = r.panel.some((p) => p.id === me?.user.id);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>{joined ? "Take charge" : "Sit in"}</Button>
      {open && (
        <FormModal title={joined ? "Take charge of this interview?" : "Sit in on this interview?"} submitLabel={joined ? "Take charge" : "Sit in"} onClose={() => setOpen(false)}
                   onSubmit={async () => onSaved(await api<ApplicantDetail>(`/hiring/rounds/${r.id}/sit-in`, { method: "POST" }))}>
          <p className="text-sm text-slate-600">
            You join {r.group_size > 1 ? `the whole group of ${r.group_size}` : "as an interviewer"} on {dayText(r.starts_at)} at {timeText(r.starts_at)}. You rate, and you decide who passes
            instead of {r.decider?.full_name ?? "the others"}. You can also select someone there and then, with no round 2. If the Chairperson is already in charge, that stays. The interviewers are told.
          </p>
        </FormModal>
      )}
    </>
  );
}
