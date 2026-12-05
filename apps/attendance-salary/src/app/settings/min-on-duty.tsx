"use client";

import { useState } from "react";
import { Card, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import { MIN_ON_DUTY_MAX } from "@/lib/plan";

/**
 * Month plan "On duty" warning (docs/MONTH_PLAN_PHASE_PLAN.md MP3): a day planned with fewer people working than this
 * shows amber. Owner only; empty = no warning. Support sees it read-only.
 */
export function MinOnDutyCard({ initial, canEdit }: { initial: number | null; canEdit: boolean }) {
  const [value, setValue] = useState(initial == null ? "" : String(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState<string>();

  async function save() {
    const min = value.trim() === "" ? null : Number(value);
    if (min !== null && (!Number.isInteger(min) || min < 1 || min > MIN_ON_DUTY_MAX)) return setError(`A whole number from 1 to ${MIN_ON_DUTY_MAX}, or empty for no warning`);
    setBusy(true);
    setError(undefined);
    setSaved(undefined);
    const r = await api<{ min: number | null }>("/api/settings/min-on-duty", { method: "PUT", body: { min } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setValue(r.data.min == null ? "" : String(r.data.min));
    setSaved("Saved.");
  }

  return (
    <Card>
      <div className="space-y-3">
        <h2 className="text-lg font-bold">Month plan: minimum on duty</h2>
        <p className="text-sm text-slate-700">A day planned with fewer people working than this shows amber. Leave it empty for no warning.</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1 text-sm text-slate-700">
            <span className="block">People on duty</span>
            <input inputMode="numeric" value={value} disabled={!canEdit || busy} onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, ""))} className="min-h-11 w-24 rounded-xl border border-slate-300 px-3 text-base" />
          </label>
          {canEdit && (
            <button type="button" onClick={save} disabled={busy} className="min-h-11 rounded-xl bg-(--brand) px-4 font-semibold text-(--brand-contrast) disabled:opacity-50">
              Save
            </button>
          )}
        </div>
        {error && <ErrorText>{error}</ErrorText>}
        {saved && <p className="font-semibold text-emerald-700">{saved}</p>}
      </div>
    </Card>
  );
}
