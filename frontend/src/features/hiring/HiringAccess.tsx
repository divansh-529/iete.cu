import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, errorMessage } from "../../api/client";
import type { HiringAccessList, PersonRef } from "../../api/types";
import { Alert, Button, formatDate, Modal, Spinner } from "../../components/ui";
import { PersonPicker } from "../org/PersonPicker";

/** The Chairperson gives chosen people, such as the Secretary or Joint Secretary, the same hiring access as the Vice Chairperson. */
export function HiringAccessModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["hiring", "managers"], queryFn: () => api<HiringAccessList>("/hiring/managers") });
  const [person, setPerson] = useState<PersonRef | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(path: string, method: "POST" | "DELETE", body?: object) {
    setBusy(true);
    setError(null);
    try {
      qc.setQueryData(["hiring", "managers"], await api<HiringAccessList>(path, { method, body }));
      setPerson(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const d = list.data;
  const taken = d ? [...d.by_position, ...d.managers.map((m) => m.person)].map((p) => p.id) : [];
  return (
    <Modal title="Hiring access" open onClose={onClose}>
      <p className="text-sm text-slate-600">
        Give someone the same hiring access as the Vice Chairperson: design forms, open every applicant, change any status,
        sit in on round 1 and select there, and see every rating. Deleting applications, downloading to Excel and giving access stay with you.
      </p>
      {list.isLoading ? <Spinner /> : list.error ? <div className="mt-4"><Alert>{errorMessage(list.error)}</Alert></div> : d && (
        <>
          <h3 className="mt-5 text-xs font-semibold tracking-wide text-slate-500 uppercase">By their position</h3>
          <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {d.by_position.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                <span className="font-medium text-slate-900">{p.full_name}</span><span className="text-xs text-slate-500">{p.role}</span>
              </li>
            ))}
          </ul>
          <h3 className="mt-5 text-xs font-semibold tracking-wide text-slate-500 uppercase">Given by you</h3>
          {!d.managers.length ? <p className="mt-2 text-sm text-slate-500">Nobody yet.</p> : (
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {d.managers.map((m) => (
                <li key={m.person.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-slate-900">{m.person.full_name}</span>
                    <span className="block text-xs text-slate-500">{[m.person.role, `since ${formatDate(m.granted_at, false)}`].filter(Boolean).join(" · ")}</span>
                  </span>
                  <Button variant="ghost" className="text-red-600" disabled={busy} onClick={() => change(`/hiring/managers/${m.person.id}`, "DELETE")}>Take back</Button>
                </li>
              ))}
            </ul>
          )}
          <h3 className="mt-5 text-xs font-semibold tracking-wide text-slate-500 uppercase">Give access</h3>
          <div className="mt-2 flex flex-wrap items-start gap-2">
            <div className="min-w-56 flex-1"><PersonPicker source="/hiring/people" value={person} exclude={taken} onChange={setPerson} /></div>
            <Button disabled={busy || !person} onClick={() => person && change("/hiring/managers", "POST", { user_id: person.id })}>Give access</Button>
          </div>
          <p className="mt-2 text-xs text-slate-500">They're told. You can take it back at any time.</p>
        </>
      )}
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
    </Modal>
  );
}
