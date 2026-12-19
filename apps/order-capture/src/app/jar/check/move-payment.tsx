"use client";

// Owner: move a whole payment to the customer's other account, with a reason.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";

export function MovePayment({ id, to, label }: { id: string; to: "sales" | "jar"; label: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function save() {
    setError(undefined);
    if (reason.trim().length < 3) return setError("Please give a reason, e.g. it was for 20 L jars");
    setBusy(true);
    const r = await api(`/api/payments/${id}/move`, { body: { to, reason: reason.trim() } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setOpen(false);
    router.refresh();
  }
  if (!open) return <button type="button" className="min-h-10 text-sm font-semibold text-(--brand)" onClick={() => setOpen(true)}>{label}…</button>;
  return (
    <div className="w-full space-y-2 rounded-xl border border-slate-200 p-3">
      <p className="text-sm">{label}. It then pays the oldest {to === "jar" ? "20 L dues" : "bills"}; the rest stays there as advance.</p>
      <input className="min-h-12 w-full min-w-0 rounded-xl border border-slate-300 px-3 text-base" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Reason" aria-label="Reason" />
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button onClick={save} disabled={busy}>{busy ? "Moving…" : "Move"}</Button>
        <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
      </div>
    </div>
  );
}
