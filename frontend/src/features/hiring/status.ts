import type { ApplicationStatus, DriveStatus } from "../../api/types";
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
