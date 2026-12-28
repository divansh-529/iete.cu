import type { AppNotification, DocumentStatus, EventStatus } from "../../api/types";
import { relativeTime } from "../../lib/time";
import { DOCUMENT_STATUS } from "../documents/statusLabels";
import { EVENT_STATUS } from "../events/statusLabels";

/** One applicant, or the whole group they are interviewed with. */
const who = (p: Record<string, unknown>) => (p.group ? `a group of ${p.count} (${p.name} and others)` : String(p.name));
const interview = (p: Record<string, unknown>) => (p.group ? `/app/hiring/groups/${p.group}` : `/app/hiring/applicants/${p.application_id}`);

/** The words and the link for a notification: used by the bell list and by phone notifications (sw.ts). No React here. */
export function describe(n: Pick<AppNotification, "kind" | "payload">): { text: string; to: string } {
  const p = n.payload as Record<string, string>;
  const task = `/app/tasks/${p.task_id}`;
  const event = `/app/events/${p.event_id}`;
  switch (n.kind) {
    case "task.assigned": return { text: `${p.by} assigned you “${p.title}”`, to: task };
    case "task.submitted": return { text: `${p.by} submitted “${p.title}” for your review`, to: task };
    case "task.reviewed": return {
      text: p.outcome === "accepted" ? `${p.by} accepted your work on “${p.title}” ✓`
        : p.outcome === "rejected" ? `${p.by} rejected “${p.title}”` : `${p.by} asked for changes on “${p.title}”`, to: task };
    case "task.reopened": return { text: `${p.by} reopened “${p.title}”`, to: task };
    case "task.comment": return { text: `${p.by} commented on “${p.title}”: ${p.excerpt}`, to: task };
    case "task.due_soon": return { text: `“${p.title}” is due ${relativeTime(p.due_at)}`, to: task };
    case "event.status": return { text: `${p.by} moved “${p.name}” to ${EVENT_STATUS[p.to_status as EventStatus]?.[0] ?? p.to_status}`
                                    + (p.remarks ? `: “${p.remarks}”` : ""), to: event };
    case "event.needs_review": return { text: `${p.by} proposed “${p.name}”. It needs your review.`, to: event };
    case "event.needs_approval": return { text: `“${p.name}” is waiting for your approval`, to: event };
    case "event.team_added": return { text: `${p.by} added you to “${p.name}” as ${p.event_role}`, to: event };
    case "document.submitted": return { text: `${p.by} submitted “${p.title}” for your review`, to: `/app/documents?open=${p.document_id}` };
    case "document.reviewed": return { text: `${p.by} marked “${p.title}” as ${DOCUMENT_STATUS[p.to_status as DocumentStatus]?.[0] ?? p.to_status}`
                                         + (p.remarks ? `: “${p.remarks}”` : ""), to: `/app/documents?open=${p.document_id}` };
    case "expense.submitted": return { text: `${p.by} submitted ${p.code} (₹${p.amount}): ${p.purpose}. Please verify it.`, to: `/app/finance?tab=to_act&open=${p.transaction_id}` };
    case "expense.verified": return { text: `${p.by} verified ${p.code} (₹${p.amount}). It needs your approval.`, to: `/app/finance?tab=to_act&open=${p.transaction_id}` };
    case "expense.approved": return { text: `${p.by} approved your ${p.entry ?? "expense"} ${p.code} (₹${p.amount}) ✓`, to: `/app/finance?tab=mine&open=${p.transaction_id}` };
    case "expense.rejected": return { text: `${p.by} rejected your ${p.entry ?? "expense"} ${p.code}: “${p.reason}”`, to: `/app/finance?tab=mine&open=${p.transaction_id}` };
    case "entry.waiting": return { text: `${p.by} recorded ${p.code} (₹${p.amount}): ${p.purpose}. It needs your approval.`, to: `/app/finance?tab=to_act&open=${p.transaction_id}` };
    case "appeal.submitted": return { text: `${p.by} appealed the rejection of ${p.code} (₹${p.amount})`, to: `/app/finance?tab=appeals&open=${p.transaction_id}` };
    case "appeal.comment": return { text: `${p.by} commented on the appeal for ${p.code}`, to: `/app/finance?tab=appeals&open=${p.transaction_id}` };
    case "appeal.approved": return { text: `${p.by} approved your appeal for ${p.code} (₹${p.amount}) ✓`, to: `/app/finance?tab=appeals&open=${p.transaction_id}` };
    case "appeal.rejected": return { text: `${p.by} rejected your appeal for ${p.code}: “${p.reason}”`, to: `/app/finance?tab=appeals&open=${p.transaction_id}` };
    case "transaction.reversed": return { text: `${p.by} reversed ${p.code}: “${p.reason}”`, to: `/app/finance?tab=mine&open=${p.transaction_id}` };
    case "hiring.interview": return { text: `${p.by} asked you to interview ${p.name} on ${new Date(p.at as string).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} at ${p.place}`, to: `/app/hiring/applicants/${p.application_id}` };
    case "hiring.coordinator": return { text: Number(p.count) > 1 ? `${p.by} made you the interview coordinator for ${p.count} applicants` : `${p.by} made you the interview coordinator for ${p.name}`, to: Number(p.count) > 1 ? "/app/hiring/interviews" : `/app/hiring/applicants/${p.application_id}` };
    case "hiring.round": return { text: `${p.by} ${p.rescheduled ? "moved" : "scheduled"} round ${p.round} with ${who(p)} to ${new Date(p.at as string).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} at ${p.place}${p.in_charge ? ". You decide pass or fail." : ""}`, to: interview(p) };
    case "hiring.round_charge": return { text: `${p.by} put you in charge of round ${p.round} with ${who(p)}: you decide pass or fail`, to: interview(p) };
    case "hiring.round_rated": return { text: `All ratings are in for ${who(p)}, round ${p.round}. Your decision is next.`, to: interview(p) };
    case "hiring.round_cancelled": return { text: `${p.by} cancelled round ${p.round} with ${who(p)} (${new Date(p.at as string).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })})`, to: p.group || p.deleted ? "/app/hiring/interviews?tab=schedule" : interview(p) };
    case "hiring.round_result": return { text: p.result === "selected" ? `${p.name} was selected in round ${p.round} (${p.by})` : p.result === "passed" ? `${p.name} passed round ${p.round} (${p.by})${Number(p.round) === 1 ? ": plan round 2" : ""}` : `${p.name} is not through round ${p.round} (${p.by})`, to: `/app/hiring/applicants/${p.application_id}` };
    case "hiring.access": return { text: p.granted ? `${p.by} gave you the same hiring access as the Vice Chairperson` : `${p.by} took back your extra hiring access`, to: "/app/hiring" };
    case "hiring.round_sit_in": return { text: `${p.by} sits in on round ${p.round} with ${who(p)}${p.in_charge ? " and decides pass or fail" : ""}`, to: interview(p) };
    case "tracker.assigned": return { text: `${p.by} asked you to carry “${p.title}” for signatures`, to: `/app/tracker/${p.document_id}` };
    case "tracker.updated": return { text: p.done ? `“${p.title}” has every signature ✓` : `“${p.title}”: ${p.step} ${({ submitted: "has it now", signed: "signed ✓", returned: "returned it with changes", rejected: "rejected it" } as Record<string, string>)[p.status as string] ?? p.status} (${p.by})`, to: `/app/tracker/${p.document_id}` };
    case "tracker.handover": return { text: `${p.by} wants to hand you “${p.title}” for the next signatures. Accept it to take over.`, to: `/app/tracker/${p.document_id}` };
    case "tracker.handover_answered": return { text: p.accepted ? `${p.by} accepted “${p.title}” and carries it now` : `${p.by} couldn't take “${p.title}”: “${p.reason}”`, to: `/app/tracker/${p.document_id}` };
    case "tracker.cancelled": return { text: `${p.by} cancelled tracking of “${p.title}”: “${p.reason}”`, to: `/app/tracker/${p.document_id}` };
    case "score.round_opened": return { text: `Scoring is open: “${p.title}”. Please give your scores.`, to: "/app/scores?tab=score" };
    case "score.published": return { text: `“${p.title}” score cards are published. See yours.`, to: "/app/scores?tab=mine" };
    case "account.proposed": return { text: `${p.by} proposed ${p.name} for ${p.department}. Waiting for your approval.`, to: "/app/recruitment" };
    case "account.approved": return { text: `${p.by} approved ${p.name}. Their account is active.`, to: "/app/recruitment?tab=decided" };
    case "account.rejected": return { text: `${p.by} didn't approve ${p.name}: “${p.remarks}”`, to: "/app/recruitment?tab=decided" };
    case "push.test": return { text: "Notifications are on for this phone ✓", to: "/app" };
    default: return { text: "You have a new notification", to: "/app" };
  }
}
