"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";

/** Clear one wrong pin, with a reason (the row stays on record: the existing clear). */
export function ClearPin({ customerId, name }: { customerId: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-red-700">
        Clear {name}&apos;s pin
      </button>
    );
  return (
    <div className="w-full space-y-2 rounded-xl border border-red-200 bg-red-50 p-3">
      <label className="block text-sm text-red-900" htmlFor={`why-${customerId}`}>Why clear {name}&apos;s pin? (it stays on record)</label>
      <input id={`why-${customerId}`} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="e.g. saved at the shop next door" className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base" />
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button
          className="bg-red-700 hover:bg-red-800"
          disabled={busy || reason.trim().length < 3}
          onClick={async () => {
            setBusy(true);
            setError(undefined);
            const r = await api(`/api/customers/${customerId}/location/clear`, { body: { reason } });
            setBusy(false);
            if (!r.ok) return setError(r.error);
            router.refresh();
          }}
        >
          Clear pin
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>Keep it</Button>
      </div>
    </div>
  );
}
