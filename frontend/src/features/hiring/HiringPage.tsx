import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { api, errorMessage } from "../../api/client";
import type { HiringAccess, HiringDrive } from "../../api/types";
import { Alert, Badge, Button, Empty, formatDate, PageHeader, Spinner } from "../../components/ui";
import { HiringAccessModal } from "./HiringAccess";
import { DRIVE_STATUS } from "./status";

// A new form starts from this, and the Chairperson or Vice Chairperson changes it before opening it.
const STARTER = {
  title: "Core Team Hiring",
  intro: "We're looking for students who want to build, organise and lead with the IETE Student Forum. "
    + "Fill in this form and choose the teams you'd like to join. Shortlisted students will be called for an interview.",
  positions: ["Graphic Designer", "Content Writer", "Social Media Team", "Videographer", "Photographer", "Technical Team",
              "Anchor / Host", "Public Relations"],
  questions: [
    { id: "why", label: "Why do you want to join the IETE Student Forum?", kind: "long", required: true, options: [] },
    { id: "skills", label: "What skills or experience would you bring?", kind: "long", required: true, options: [] },
    { id: "hours", label: "How many hours a week can you give?", kind: "choice", required: true,
      options: ["Less than 3", "3 to 6", "More than 6"] },
    { id: "work", label: "Link to your work (portfolio, GitHub, Instagram, Drive)", kind: "link", required: false, options: [] },
  ],
};

export function useHiringAccess() {
  return useQuery({ queryKey: ["hiring", "access"], queryFn: () => api<HiringAccess>("/hiring/access") });
}

/** Hiring forms for the core team. Each opens to its applicants. */
export function HiringPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const access = useHiringAccess();
  const drives = useQuery({ queryKey: ["hiring", "drives"], queryFn: () => api<HiringDrive[]>("/hiring/drives"),
                            enabled: !!access.data?.can_review });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [granting, setGranting] = useState(false);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const d = await api<HiringDrive>("/hiring/drives", { method: "POST", body: STARTER });
      qc.invalidateQueries({ queryKey: ["hiring"] });
      navigate(`/app/hiring/${d.id}?tab=form`);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  if (access.isLoading) return <Spinner />;
  if (!access.data?.can_review && access.data?.is_coordinator) return <Navigate to="/app/hiring/interviews" replace />;
  if (!access.data?.can_review) {
    return (<><PageHeader title="Hiring" /><Alert tone="amber">Hiring is for people who hold a position on the team.</Alert></>);
  }
  return (
    <>
      <PageHeader title="Hiring"
                  subtitle="Design a form, share its link, and review every applicant one by one: read their answers, interview them and hire."
                  actions={<div className="flex flex-wrap gap-2">
                    <Link to="/app/hiring/interviews" className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                      Interviews{access.data.is_coordinator && " · my applicants"}
                    </Link>
                    {access.data.can_grant && <Button variant="secondary" onClick={() => setGranting(true)}>Hiring access</Button>}
                    {access.data.can_manage && <Button onClick={create} disabled={busy}>+ New hiring form</Button>}
                  </div>} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {granting && <HiringAccessModal onClose={() => setGranting(false)} />}
      {drives.isLoading ? <Spinner /> : drives.error ? <Alert>{errorMessage(drives.error)}</Alert> : !drives.data?.length ? (
        <Empty>{access.data.can_manage ? "No hiring forms yet. Start one with “New hiring form”." : "No hiring forms yet."}</Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {drives.data.map((d) => (
            <Link key={d.id} to={`/app/hiring/${d.id}`}
                  className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold text-slate-900 group-hover:text-brand-700">{d.title}</h2>
                <Badge tone={DRIVE_STATUS[d.status][0]}>{DRIVE_STATUS[d.status][1]}</Badge>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {d.positions.length} position{d.positions.length === 1 ? "" : "s"} · started {formatDate(d.created_at, false)}
                {d.closes_at && ` · closes ${formatDate(d.closes_at)}`}
              </p>
              <div className="mt-5 grid grid-cols-4 gap-2 text-center">
                {([["total", "Applied"], ["shortlisted", "Shortlist"], ["interview", "Interview"], ["hired", "Hired"]] as const).map(([k, label]) => (
                  <div key={k} className="rounded-lg bg-slate-50 py-2">
                    <div className="text-xl font-semibold text-slate-900 tabular-nums">{d.counts[k]}</div>
                    <div className="text-[11px] text-slate-500">{label}</div>
                  </div>
                ))}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
