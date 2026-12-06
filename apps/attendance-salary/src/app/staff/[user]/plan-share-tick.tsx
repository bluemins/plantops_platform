"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";

/**
 * "Can see Month plan" on Staff → person (owner only; migration 0017, owner 2026-12-06, mock-up
 * https://claude.ai/artifact/2K2gB5Lv3DxAt8nQv6BHWv). Saves at once, like "Can see own salary".
 */
export function PlanShareTick({ personId, name, shared }: { personId: string; name: string; shared: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(shared);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function change(next: boolean) {
    setBusy(true);
    setError(undefined);
    setOn(next);
    const r = await api("/api/plan/share", { body: { user_id: personId, shared: next } });
    setBusy(false);
    if (!r.ok) {
      setOn(!next);
      setError(r.error);
    }
    router.refresh();
  }

  return (
    <section className="space-y-1 rounded-2xl border border-slate-200 bg-white p-4">
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input type="checkbox" className="h-5 w-5 accent-(--brand)" checked={on} disabled={busy} onChange={(e) => change(e.target.checked)} />
        Can see Month plan
      </label>
      <p className="text-sm text-slate-700">
        {on
          ? `${name} sees everyone's weekly offs, leave and holidays from today on, and the On duty count. View only: no days gone by, no notes, no changes.`
          : `${name} doesn't see the Month plan.`}
      </p>
      {error && <ErrorText>{error}</ErrorText>}
    </section>
  );
}
