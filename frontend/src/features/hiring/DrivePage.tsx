import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api, ApiError, apiDownload, errorMessage } from "../../api/client";
import type { ApplicantSummary, HiringDrive, PersonRef } from "../../api/types";
import { Alert, Badge, Button, cx, Empty, Field, formatDate, Input, PageHeader, Select, Spinner, Tabs } from "../../components/ui";
import { FormModal, ReasonModal } from "../org/modals";
import { PersonPicker } from "../org/PersonPicker";
import { DeleteApplicantsModal } from "./DeleteApplicants";
import { FormBuilder } from "./FormBuilder";
import { GroupButton } from "./GroupPage";
import { useHiringAccess } from "./HiringPage";
import { PositionChips } from "./Preferences";
import { APPLICANT_STATUS, applyLink, DRIVE_STATUS, PIPELINE, stage } from "./status";

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

export function Stars({ value, className }: { value: number | null; className?: string }) {
  if (value == null) return null;
  return (
    <span className={cx("inline-flex items-center gap-1 text-xs font-medium text-amber-600", className)} title={`${value} out of 5`}>
      {"★".repeat(Math.round(value))}<span className="text-slate-300">{"★".repeat(5 - Math.round(value))}</span>
      <span className="text-slate-500">{value}</span>
    </span>
  );
}

/** One hiring form: its applicants as cards, the form itself, and its public link. */
export function DrivePage() {
  const id = Number(useParams().id);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const access = useHiringAccess();
  const drive = useQuery({ queryKey: ["hiring", "drive", id], queryFn: () => api<HiringDrive>(`/hiring/drives/${id}`) });
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const manage = !!access.data?.can_manage;
  const tabs = [["applicants", "Applicants"], ["form", manage ? "Design the form" : "The form"]] as const;
  const tab = params.get("tab") === "form" ? "form" : "applicants";

  if (drive.isLoading) return <Spinner />;
  if (drive.error || !drive.data) return <Alert>{errorMessage(drive.error)}</Alert>;
  const d = drive.data;

  async function download() {
    setError(null);
    setDownloading(true);
    try {
      await apiDownload(`/hiring/drives/${id}/export`, `${d.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Hiring"} Hiring.xlsx`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setDownloading(false);
    }
  }

  async function setStatus(status: HiringDrive["status"]) {
    setError(null);
    try {
      await api(`/hiring/drives/${id}/status`, { method: "POST", body: { status } });
      qc.invalidateQueries({ queryKey: ["hiring"] });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <>
      <Link to="/app/hiring" className="text-sm text-brand-700 hover:underline">← All hiring forms</Link>
      <div className="mt-2">
        <PageHeader title={d.title} subtitle={`${d.counts.total} applicant${d.counts.total === 1 ? "" : "s"} · started by ${d.created_by.full_name}`}
                    actions={<div className="flex flex-wrap items-center gap-2">
                      <Badge tone={DRIVE_STATUS[d.status][0]}>{DRIVE_STATUS[d.status][1]}</Badge>
                      {access.data?.can_export && <Button variant="secondary" disabled={downloading} onClick={download}>{downloading ? "Preparing…" : "Download Excel"}</Button>}
                      {manage && d.status !== "open" && <Button onClick={() => setStatus("open")}>{d.status === "draft" ? "Open for applications" : "Open again"}</Button>}
                      {manage && d.status === "open" && <Button variant="secondary" onClick={() => setStatus("closed")}>Close applications</Button>}
                      {manage && <Button variant="ghost" className="text-red-600" onClick={() => setDeleting(true)}>Delete this form</Button>}
                    </div>} />
      </div>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {d.status !== "draft" ? <ShareLink drive={d} /> : manage && (
        <div className="mb-5"><Alert tone="amber">This form is a draft, so nobody can open its link yet. Check the form, then press “Open for applications”.</Alert></div>
      )}
      <Tabs tabs={tabs} value={tab} onChange={(t) => setParams({ tab: t })} />
      {tab === "form" ? <FormBuilder drive={d} editable={manage} /> : <Applicants drive={d} canAssign={!!access.data?.can_assign} canDelete={!!access.data?.can_delete} />}
      {deleting && (
        <ReasonModal title="Delete this hiring form?" submitLabel="Delete" danger label="Type DELETE to confirm"
                     warning="The link stops working and the applicants are hidden. They stay in the database for the audit log."
                     onClose={() => setDeleting(false)}
                     onSubmit={async (text) => {
                       if (text.trim().toUpperCase() !== "DELETE") throw new ApiError(422, "CONFIRM", "Type DELETE to confirm.");
                       await api(`/hiring/drives/${id}`, { method: "DELETE" });
                       qc.invalidateQueries({ queryKey: ["hiring"] });
                       navigate("/app/hiring");
                     }} />
      )}
    </>
  );
}

function ShareLink({ drive }: { drive: HiringDrive }) {
  const [copied, setCopied] = useState(false);
  const link = applyLink(drive.slug);
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-3">
      <span className="text-sm font-medium text-brand-900">Share this link:</span>
      <code className="min-w-0 flex-1 truncate rounded-md bg-white px-2.5 py-1.5 text-sm text-slate-700 ring-1 ring-brand-200">{link}</code>
      <Button variant="secondary" onClick={() => { navigator.clipboard?.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
        {copied ? "Copied ✓" : "Copy link"}
      </Button>
      <a href={link} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-700 hover:underline">Open ↗</a>
      {drive.status === "closed" && <span className="basis-full text-xs text-slate-500">Closed: the page tells students it's no longer taking applications.</span>}
    </div>
  );
}

function Applicants({ drive, canAssign, canDelete }: { drive: HiringDrive; canAssign: boolean; canDelete: boolean }) {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "";
  const position = params.get("position") ?? "";
  const coordinator = params.get("coordinator") ?? "";
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<ApplicantSummary[]>([]);
  const [assigning, setAssigning] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [q, setQ] = useState("");
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  const query = new URLSearchParams({ ...(status && { status }), ...(position && { position }), ...(coordinator && { coordinator }),
                                      ...(q.trim() && { q: q.trim() }) }).toString();
  const rows = useQuery({ queryKey: ["hiring", "applicants", drive.id, query],
                          queryFn: () => api<ApplicantSummary[]>(`/hiring/drives/${drive.id}/applications?${query}`) });
  // Kept for the applicant page's "next" and "previous" buttons.
  useEffect(() => {
    if (rows.data) sessionStorage.setItem(`hiring-order-${drive.id}`, JSON.stringify(rows.data.map((r) => r.id)));
  }, [rows.data, drive.id]);
  return (
    <>
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        <Stage label="All" count={drive.counts.total} active={!status} onClick={() => set("status", "")} />
        {PIPELINE.map((s) => (
          <Stage key={s} label={APPLICANT_STATUS[s][1]} count={drive.counts[s]} active={status === s} onClick={() => set("status", s)} />
        ))}
      </div>
      <div className="mb-5 flex flex-wrap gap-2">
        <Input placeholder="Search name, UID, email, phone or block" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        {drive.positions.length > 0 && (
          <Select value={position} onChange={(e) => set("position", e.target.value)} className="w-56">
            <option value="">Every position</option>
            {drive.positions.map((p) => <option key={p}>{p}</option>)}
          </Select>
        )}
        <Select value={coordinator} onChange={(e) => set("coordinator", e.target.value)} className="w-56">
          <option value="">Any coordinator</option>
          <option value="none">No coordinator yet</option>
        </Select>
        {canAssign && (
          <Button variant={picking ? "primary" : "secondary"} className="ml-auto" onClick={() => { setPicking(!picking); setChosen([]); }}>
            {picking ? "Done choosing" : "Choose applicants"}
          </Button>
        )}
      </div>
      {picking && (
        <div className="sticky top-2 z-10 mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/95 px-4 py-3 shadow-sm backdrop-blur">
          <span className="text-sm font-medium text-brand-900">{chosen.length ? `${chosen.length} chosen` : "Tap applicants to choose them"}</span>
          <button type="button" className="text-sm text-brand-700 hover:underline" onClick={() => setChosen(rows.data ?? [])}>Choose all shown</button>
          {chosen.length > 0 && <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => setChosen([])}>Clear</button>}
          {canDelete && <Button variant="ghost" className="ml-auto text-red-600" disabled={!chosen.length} onClick={() => setDeleting(true)}>Delete applications</Button>}
          <Button variant="secondary" className={canDelete ? "" : "ml-auto"} disabled={!chosen.length} onClick={() => setAssigning(true)}>Assign a coordinator</Button>
          <GroupButton chosen={chosen} />
        </div>
      )}
      {rows.isLoading ? <Spinner /> : rows.error ? <Alert>{errorMessage(rows.error)}</Alert> : !rows.data?.length ? (
        <Empty>{drive.counts.total ? "Nobody here with these filters." : "No applications yet. Share the link to start receiving them."}</Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.data.map((a) => {
            const on = chosen.some((x) => x.id === a.id);
            const s = stage(a.rounds, a.status);
            return (
            <li key={a.id}>
              <Link to={`/app/hiring/applicants/${a.id}`}
                    onClick={(e) => { if (picking) { e.preventDefault(); setChosen(on ? chosen.filter((x) => x.id !== a.id) : [...chosen, a]); } }}
                    className={cx("group relative flex h-full flex-col rounded-xl border bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md",
                      on ? "border-brand-500 ring-2 ring-brand-500" : "border-slate-200 hover:border-brand-300")}>
                {picking && <span className={cx("absolute -top-2 -left-2 flex size-6 items-center justify-center rounded-full border-2 text-xs font-bold",
                  on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white")}>{on && "✓"}</span>}
                <div className="flex items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">{initials(a.full_name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-900 group-hover:text-brand-700">{a.full_name}</span>
                    <span className="block truncate text-xs text-slate-500">{a.uid} · {a.course} · {a.year} year{a.block && ` · Block ${a.block}`}</span>
                  </span>
                  <Badge tone={APPLICANT_STATUS[a.status][0]}>{APPLICANT_STATUS[a.status][1]}</Badge>
                </div>
                <PositionChips positions={a.positions} preferences={a.preferences} />
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {a.rounds.length > 0 && <span className="font-medium text-violet-700">{s.text}</span>}
                  <span className={a.coordinator ? "text-slate-500" : "text-amber-700"}>{a.coordinator ? `Coordinator: ${a.coordinator.full_name}` : "No coordinator yet"}</span>
                </div>
                <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-xs text-slate-500">
                  <span>{a.interview_at ? `Interview ${formatDate(a.interview_at)}` : `Applied ${formatDate(a.created_at, false)}`}</span>
                  {a.rating != null ? <Stars value={a.rating} /> : <span>{a.reviews ? `${a.reviews} review${a.reviews === 1 ? "" : "s"}` : "Not reviewed"}</span>}
                </div>
              </Link>
            </li>
            );
          })}
        </ul>
      )}
      {deleting && <DeleteApplicantsModal people={chosen} onClose={() => setDeleting(false)} onDone={() => { setChosen([]); setPicking(false); }} />}
      {assigning && <AssignModal ids={chosen.map((a) => a.id)} onClose={() => setAssigning(false)} onDone={() => { setChosen([]); setPicking(false); }} />}
    </>
  );
}

function Stage({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick}
            className={cx("flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition",
              active ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300")}>
      {label}<span className={cx("rounded-full px-1.5 text-xs tabular-nums", active ? "bg-white/20" : "bg-slate-100")}>{count}</span>
    </button>
  );
}

function AssignModal({ ids, onClose, onDone }: { ids: number[]; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const [person, setPerson] = useState<PersonRef | null>(null);
  return (
    <FormModal title={`Coordinator for ${ids.length} applicant${ids.length > 1 ? "s" : ""}`} submitLabel="Assign" onClose={onClose}
               onSubmit={async () => {
                 if (!person) throw new ApiError(422, "PERSON_REQUIRED", "Choose a team member.");
                 await api("/hiring/coordinators", { method: "POST", body: { application_ids: ids, coordinator_id: person.id } });
                 qc.invalidateQueries({ queryKey: ["hiring"] });
                 onDone();
               }}>
      <Field group label="Team member" hint="They're told, and see these applicants under Hiring → Interviews to plan their rounds.">
        <PersonPicker source="/hiring/people" value={person} onChange={setPerson} />
      </Field>
    </FormModal>
  );
}
