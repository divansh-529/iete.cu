import type { DocumentStatus } from "../../api/types";

export const DOCUMENT_STATUS: Record<DocumentStatus, [string, "slate" | "blue" | "green" | "amber" | "red"]> = {
  draft: ["Draft", "slate"], submitted: ["Waiting for review", "amber"], approved: ["Approved", "green"],
  rejected: ["Rejected", "red"], final: ["Final", "blue"], archived: ["Archived", "slate"],
};
