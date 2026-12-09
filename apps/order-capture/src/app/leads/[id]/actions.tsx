"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText, TextField } from "@plantops/ui";
import { api } from "@/lib/api";
import { NOT_REASON_TEXT, type LeadStatus } from "@/lib/leads";
import type { LeadNotReason } from "@/server/schema";

const REASONS = Object.entries(NOT_REASON_TEXT) as [LeadNotReason, string][];

/** A note, Not interested (with a quick reason) and Open again. The server checks every rule again. */
export function LeadActions({ id, status }: { id: string; status: LeadStatus }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [reason, setReason] = useState<LeadNotReason | null>(null);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function send(body: Record<string, unknown>, after?: () => void) {
    setBusy(true);
    setError(undefined);
    const r = await api(`/api/leads/${id}`, { body }).catch(() => null);
    setBusy(false);
    if (!r) return setError("Not saved: no connection. Check the internet and try again.");
    if (!r.ok) {
      setError(r.error);
      if (r.status === 409) router.refresh();
      return;
    }
    after?.();
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <section aria-label="Add a note" className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <TextField label="Add a note (e.g. called, no answer)" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
        <Button variant="secondary" disabled={busy || !note.trim()} onClick={() => send({ kind: "note", text: note }, () => setNote(""))}>
          Save note
        </Button>
      </section>

      {status === "waiting" && (
        <section id="not" aria-label="Not interested" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <p className="font-semibold">Not interested</p>
          <div className="flex flex-wrap gap-2">
            {REASONS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={reason === k}
                onClick={() => setReason(k)}
                className={`min-h-11 rounded-full px-3 text-sm ${reason === k ? "bg-(--brand) text-(--brand-contrast)" : "border border-slate-300 bg-white text-slate-700"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <TextField label={reason === "other" ? "Why? (needed for Other)" : "A few words (optional)"} value={why} maxLength={300} onChange={(e) => setWhy(e.target.value)} />
          <Button variant="secondary" disabled={busy || !reason || (reason === "other" && !why.trim())} onClick={() => send({ kind: "not_interested", reason, ...(why.trim() ? { text: why } : {}) })}>
            Save as not interested
          </Button>
        </section>
      )}

      {status === "not_interested" && (
        <Button variant="secondary" disabled={busy} onClick={() => send({ kind: "reopen" })}>
          Open again (back to Waiting)
        </Button>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
