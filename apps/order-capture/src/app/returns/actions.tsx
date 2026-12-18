"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText, TextField } from "@plantops/ui";
import { api } from "@/lib/api";

/** One tap replaces the boxes as free boxes (pending order now, else the next one); or turn down with a reason the shop sees. */
export function ReturnActions({ id, boxes, unit }: { id: string; boxes: number; unit: string }) {
  const router = useRouter();
  const [n, setN] = useState(String(boxes));
  const [declining, setDeclining] = useState(false);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const qty = Number(n);
  const okQty = Number.isInteger(qty) && qty >= 1 && qty <= 200;

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setError(undefined);
    const r = await api(`/api/returns/${id}/decide`, { body }).catch(() => null);
    setBusy(false);
    if (!r) return setError("Not saved: no connection. Check the internet and try again.");
    if (!r.ok) {
      setError(r.error);
      if (r.status === 409) router.refresh();
      return;
    }
    router.refresh();
  }

  if (declining)
    return (
      <div className="space-y-2">
        <TextField label="Why not? (the shop sees this)" value={why} maxLength={200} onChange={(e) => setWhy(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy || why.trim().length < 3} onClick={() => send({ kind: "decline", reason: why })}>
            Turn down
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => setDeclining(false)}>
            Back
          </Button>
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
    );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm text-slate-700">
          Free {unit}
          <input
            inputMode="numeric"
            className="ml-2 h-11 w-20 rounded-xl border border-slate-300 px-3 text-center"
            value={n}
            onChange={(e) => setN(e.target.value.replace(/\D/g, ""))}
            aria-label={`Free ${unit} to replace`}
          />
        </label>
        <Button disabled={busy || !okQty} onClick={() => send({ kind: "replace", boxes: qty })}>
          Replace: add {okQty ? qty : ""} free
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => setDeclining(true)}>
          Turn down
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
