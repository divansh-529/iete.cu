import type { EventStatus } from "../../api/types";
import { Badge } from "../../components/ui";
import { EVENT_STATUS } from "./statusLabels";

export { EVENT_STATUS };

export function EventStatusBadge({ status }: { status: string }) {
  const [label, tone] = EVENT_STATUS[status as EventStatus] ?? [status, "slate"];
  return <Badge tone={tone}>{label}</Badge>;
}

/** The approval path, shown as steps on the event page. */
export const APPROVAL_STEPS: [EventStatus, string][] = [
  ["draft", "Draft"], ["proposed", "Leadership review"], ["awaiting_approval", "Chairperson approval"],
  ["approved", "Approved"], ["ongoing", "Ongoing"], ["completed", "Completed"],
];
