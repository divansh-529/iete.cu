import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, errorMessage } from "../../api/client";
import type { HiringDrive, HiringQuestion, QuestionKind } from "../../api/types";
import { Alert, Button, Card, cx, Field, fromInputDateTime, Input, Select, Textarea, toInputDateTime } from "../../components/ui";
import { QUESTION_KINDS } from "./status";

const FIXED = ["Full name", "UID", "Email", "Mobile number", "Course / branch", "Year of study", "Current academic block"];

function newId() {
  return `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/** The Chairperson and Vice Chairperson design the form here. Everyone else sees it read-only. */
export function FormBuilder({ drive, editable }: { drive: HiringDrive; editable: boolean }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(drive.title);
  const [intro, setIntro] = useState(drive.intro ?? "");
  const [closesAt, setClosesAt] = useState(toInputDateTime(drive.closes_at));
  const [positions, setPositions] = useState(drive.positions);
  const [newPosition, setNewPosition] = useState("");
  const [questions, setQuestions] = useState<HiringQuestion[]>(drive.questions);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const change = (i: number, patch: Partial<HiringQuestion>) => setQuestions(questions.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const move = (i: number, by: number) => {
    const next = [...questions];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    setQuestions(next);
  };
  const addPosition = () => {
    const p = newPosition.trim();
    if (p && !positions.includes(p)) setPositions([...positions, p]);
    setNewPosition("");
  };

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api(`/hiring/drives/${drive.id}`, { method: "PUT", body: {
        title, intro: intro || null, positions, closes_at: fromInputDateTime(closesAt),
        questions: questions.map((q) => ({ ...q, options: q.kind === "choice" || q.kind === "multi" ? q.options : [] })) } });
      qc.invalidateQueries({ queryKey: ["hiring"] });
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 pb-24">
      {drive.counts.total > 0 && editable && (
        <Alert tone="amber">{drive.counts.total} people have applied already. Their answers stay as they gave them, even if you change a question.</Alert>
      )}
      <Card title="About this hiring">
        <div className="space-y-4">
          <Field label="Title"><Input value={title} disabled={!editable} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Introduction" hint="Shown at the top of the form: who you are, what the roles involve, what happens after applying.">
            <Textarea rows={5} value={intro} disabled={!editable} maxLength={4000} onChange={(e) => setIntro(e.target.value)} />
          </Field>
          <Field label="Closes at (optional)" hint="After this, the link stops taking applications on its own.">
            <Input type="datetime-local" value={closesAt} disabled={!editable} onChange={(e) => setClosesAt(e.target.value)} className="max-w-xs" />
          </Field>
        </div>
      </Card>

      <Card title="Positions open">
        <div className="flex flex-wrap gap-2">
          {positions.map((p) => (
            <span key={p} className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-sm font-medium text-brand-800 ring-1 ring-brand-200">
              {p}
              {editable && <button onClick={() => setPositions(positions.filter((x) => x !== p))} aria-label={`Remove ${p}`} className="text-brand-500 hover:text-red-600">✕</button>}
            </span>
          ))}
          {!positions.length && <span className="text-sm text-slate-500">None: applicants won't be asked to choose a position.</span>}
        </div>
        {editable && (
          <div className="mt-3 flex max-w-md gap-2">
            <Input placeholder="Add a position, such as Event Manager" value={newPosition} maxLength={80}
                   onChange={(e) => setNewPosition(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addPosition(); } }} />
            <Button variant="secondary" onClick={addPosition}>Add</Button>
          </div>
        )}
      </Card>

      <Card title="Questions">
        <p className="mb-4 text-sm text-slate-500">
          Every form already asks for: <span className="font-medium text-slate-700">{FIXED.join(", ")}</span>
          {positions.length > 0 && ", and which positions they're applying for"}. Add your own questions below.
        </p>
        <ol className="space-y-3">
          {questions.map((q, i) => (
            <li key={q.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-start gap-3">
                <span className="mt-2.5 w-6 text-sm font-semibold text-slate-400">{i + 1}.</span>
                <div className="min-w-0 flex-1 space-y-3">
                  <Input value={q.label} disabled={!editable} placeholder="The question" maxLength={300} onChange={(e) => change(i, { label: e.target.value })} />
                  <div className="flex flex-wrap items-center gap-3">
                    <Select value={q.kind} disabled={!editable} onChange={(e) => change(i, { kind: e.target.value as QuestionKind })} className="w-56">
                      {QUESTION_KINDS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </Select>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={q.required} disabled={!editable} onChange={(e) => change(i, { required: e.target.checked })} className="size-4 accent-brand-600" />
                      Required
                    </label>
                  </div>
                  {(q.kind === "choice" || q.kind === "multi") && (
                    <Textarea rows={3} disabled={!editable} placeholder="One option per line" value={q.options.join("\n")}
                              onChange={(e) => change(i, { options: e.target.value.split("\n") })} />
                  )}
                  <Input value={q.help ?? ""} disabled={!editable} placeholder="Hint under the question (optional)" maxLength={300}
                         onChange={(e) => change(i, { help: e.target.value || null })} className="text-xs" />
                </div>
                {editable && (
                  <div className="flex gap-0.5">
                    <IconButton label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</IconButton>
                    <IconButton label="Move down" disabled={i === questions.length - 1} onClick={() => move(i, 1)}>↓</IconButton>
                    <IconButton label="Remove question" danger onClick={() => setQuestions(questions.filter((_, j) => j !== i))}>✕</IconButton>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
        {editable && (
          <Button variant="secondary" className="mt-4" onClick={() => setQuestions([...questions,
            { id: newId(), label: "", kind: "short", required: true, help: null, options: [] }])}>+ Add a question</Button>
        )}
      </Card>

      {editable && (
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
          {error && <span className="mr-auto text-sm text-red-700">{error}</span>}
          {saved && !error && <span className="mr-auto text-sm text-emerald-700">Saved ✓</span>}
          <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save the form"}</Button>
        </div>
      )}
    </div>
  );
}

function IconButton({ label, children, danger, ...props }: { label: string; danger?: boolean; children: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} {...props}
            className={cx("rounded-md px-2 py-1 text-sm disabled:opacity-30", danger ? "text-red-600 hover:bg-red-50" : "text-slate-500 hover:bg-slate-200")}>
      {children}
    </button>
  );
}
