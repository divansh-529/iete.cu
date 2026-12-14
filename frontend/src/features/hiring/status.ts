import type { ApplicationStatus, DriveStatus, RoundBrief } from "../../api/types";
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

/** Where the applicant is in the two interview rounds, in a few words, and which round to plan next. */
export function stage(rounds: RoundBrief[]): { text: string; tone: BadgeTone; plan: 1 | 2 | null } {
  const r1 = rounds.find((r) => r.round === 1);
  const r2 = rounds.find((r) => r.round === 2);
  const when = (r: RoundBrief) => new Date(r.starts_at).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  if (r2) {
    if (r2.status === "scheduled") return { text: `Round 2 · ${when(r2)}`, tone: "violet", plan: null };
    return r2.status === "passed" ? { text: "Passed both rounds", tone: "green", plan: null } : { text: "Not through round 2", tone: "red", plan: null };
  }
  if (r1) {
    if (r1.status === "scheduled") return { text: `Round 1 · ${when(r1)}`, tone: "violet", plan: null };
    return r1.status === "passed" ? { text: "Passed round 1 · plan round 2", tone: "blue", plan: 2 } : { text: "Not through round 1", tone: "red", plan: null };
  }
  return { text: "Round 1 to plan", tone: "slate", plan: 1 };
}
