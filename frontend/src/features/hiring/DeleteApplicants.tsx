import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../api/client";
import { ReasonModal } from "../org/modals";

/** Only the Chairperson sees this. Deleted applications disappear everywhere, and the student can apply again. */
export function DeleteApplicantsModal({ people, onClose, onDone }: { people: { id: number; full_name: string }[]; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const names = people.slice(0, 5).map((p) => p.full_name).join(", ") + (people.length > 5 ? ` and ${people.length - 5} more` : "");
  return (
    <ReasonModal title={people.length === 1 ? `Delete ${people[0].full_name}'s application?` : `Delete ${people.length} applications?`}
                 submitLabel="Delete" danger label="Type DELETE to confirm"
                 warning={`${names}: the application, ratings and reviews are removed from the portal, and you can't bring them back here. Interviews still to come are cancelled and the interviewers are told. They can apply again while the form is open.`}
                 onClose={onClose}
                 onSubmit={async (text) => {
                   if (text.trim().toUpperCase() !== "DELETE") throw new ApiError(422, "CONFIRM", "Type DELETE to confirm.");
                   await api("/hiring/applications/delete", { method: "POST", body: { application_ids: people.map((p) => p.id) } });
                   onDone();
                   const gone = people.map((p) => p.id);
                   qc.invalidateQueries({ queryKey: ["hiring"], predicate: (q) => !(q.queryKey[1] === "applicant" && gone.includes(Number(q.queryKey[2]))) });
                 }} />
  );
}
