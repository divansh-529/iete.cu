import type { ApplicantSummary, ApplicationStatus, DriveStatus, RoundBrief, RoundStatus } from "../../api/types";
import type { BadgeTone } from "../../components/ui";

export const APPLICANT_STATUS: Record<ApplicationStatus, [BadgeTone, string]> = {
  applied: ["slate", "New"],
  shortlisted: ["blue", "Shortlisted"],
  interview: ["violet", "Interview"],
  selected: ["green", "Selected"],
  rejected: ["red", "Not selected"],
  hired: ["green", "Hired"],
};

export const PIPELINE: ApplicationStatus[] = ["applied", "shortlisted", "interview", "selected", "hired", "rejected"];

export const DRIVE_STATUS: Record<DriveStatus, [BadgeTone, string]> = {
  draft: ["amber", "Draft"],
  open: ["green", "Taking applications"],
  closed: ["slate", "Closed"],
};

export const QUESTION_KINDS = [
  ["short", "Short answer"],
  ["long", "Paragraph"],
  ["choice", "Pick one"],
  ["multi", "Pick any"],
  ["link", "Link (portfolio, GitHub…)"],
] as const;

export function applyLink(slug: string) {
  return `${window.location.origin}/apply/${slug}`;
}

export const ROUND_PANEL = {
  1: "the team Lead, the Secretary and the Joint Secretary",
  2: "the Chairperson and the Vice Chairperson",
} as const;

export const ROUND_BADGE: Record<RoundStatus, [BadgeTone, string]> = {
  scheduled: ["violet", "Scheduled"],
  passed: ["green", "Passed"],
  failed: ["red", "Not through"],
};

export const GROUP_MAX = 6;

/** The positions to interview for: the top choice the coordinator set, else everything applied for. */
export function wanted(a: { positions: string[]; preferences: string[] }): string[] {
  return a.preferences.length ? a.preferences : a.positions;
}

/** Whether these applicants can be interviewed together, and in which round. The server checks it again. */
export function groupProblem(chosen: ApplicantSummary[]): { round: 1 | 2 | null; problem: string | null } {
  const plans = chosen.map((a) => (["hired", "rejected"].includes(a.status) ? null : stage(a.rounds, a.status).plan));
  const round = plans[0] ?? null;
  const not = chosen.find((_, i) => !plans[i]);
  const problem = chosen.length < 2 ? `choose 2 to ${GROUP_MAX} students.`
    : chosen.length > GROUP_MAX ? `at most ${GROUP_MAX} students at a time, and ${chosen.length} are chosen.`
    : not ? `${not.full_name} has no round to plan now.`
    : plans.some((p) => p !== round) ? "some are waiting for round 1 and others for round 2."
    : chosen.some((a) => wanted(a).length) && !wanted(chosen[0]).some((p) => chosen.every((a) => wanted(a).includes(p)))
      ? "they didn't all apply for the same position." : null;
  return { round, problem };
}

/** Where the applicant is in the two interview rounds, in a few words, and which round to plan next. */
export function stage(rounds: RoundBrief[], status?: ApplicationStatus): { text: string; tone: BadgeTone; plan: 1 | 2 | null } {
  const r1 = rounds.find((r) => r.round === 1);
  const r2 = rounds.find((r) => r.round === 2);
  const when = (r: RoundBrief) => new Date(r.starts_at).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  if (r2) {
    if (r2.status === "scheduled") return { text: `Round 2 · ${when(r2)}`, tone: "violet", plan: null };
    return r2.status === "passed" ? { text: "Passed both rounds", tone: "green", plan: null } : { text: "Not through round 2", tone: "red", plan: null };
  }
  if (r1) {
    if (r1.status === "scheduled") return { text: `Round 1 · ${when(r1)}`, tone: "violet", plan: null };
    if (r1.status === "passed" && (status === "selected" || status === "hired")) return { text: "Selected after round 1", tone: "green", plan: null };
    return r1.status === "passed" ? { text: "Passed round 1 · plan round 2", tone: "blue", plan: 2 } : { text: "Not through round 1", tone: "red", plan: null };
  }
  if (status === "selected") return { text: "Selected", tone: "green", plan: null };
  return { text: "Round 1 to plan", tone: "slate", plan: 1 };
}
