import type { EventStatus } from "../../api/types";

// The same names as the Badge tones in components/ui.tsx; kept here so this file has no React.
type Tone = "green" | "amber" | "red" | "slate" | "blue" | "violet";

export const EVENT_STATUS: Record<EventStatus, [string, Tone]> = {
  draft: ["Draft", "slate"],
  proposed: ["Proposed", "violet"],
  awaiting_approval: ["Awaiting approval", "amber"],
  approved: ["Approved", "green"],
  open_for_registration: ["Registration open", "green"],
  ongoing: ["Ongoing", "blue"],
  completed: ["Completed", "green"],
  cancelled: ["Cancelled", "red"],
  archived: ["Archived", "slate"],
};
