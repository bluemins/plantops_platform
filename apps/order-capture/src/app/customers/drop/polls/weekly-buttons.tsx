"use client";

import { useState } from "react";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";

type Body = { on: boolean } | { key: string; skip: boolean };

/** Owner: one change to the weekly polls (on / off, skip / use a question). */
export function WeeklyButton({ body, label, name, main = false, confirm }: { body: Body; label: string; name?: string; main?: boolean; confirm?: string }) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function save() {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    setError(undefined);
    const r = await api("/api/drop/polls/weekly", { body }).catch(() => null);
    if (r?.ok) return window.location.reload();
    setBusy(false);
    setError(r ? r.error : "Not saved: no connection. Check the internet and try again.");
  }
  return (
    <div>
      <Button variant={main ? "primary" : "secondary"} className="w-full" aria-label={name ? `${label}: ${name}` : undefined} disabled={busy} onClick={save}>
        {busy ? "Saving…" : label}
      </Button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
