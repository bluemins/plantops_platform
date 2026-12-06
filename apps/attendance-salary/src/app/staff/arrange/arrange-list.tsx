"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import { byNameAZ } from "@/lib/staff-order";

interface P {
  userId: string;
  name: string;
}

/** Staff → Arrange staff (owner): move people with ↑ / ↓, then Done saves the order for every Attendance list. */
export function ArrangeList({ initial }: { initial: P[] }) {
  const router = useRouter();
  const [people, setPeople] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= people.length) return;
    const next = [...people];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setPeople(next);
  };

  async function done() {
    setBusy(true);
    setError(undefined);
    const r = await api("/api/staff-order", { method: "POST", body: { user_ids: people.map((p) => p.userId) } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push("/staff");
    router.refresh();
  }

  const arrow = "flex size-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-lg text-(--brand) disabled:opacity-30";
  return (
    <div className="space-y-3">
      <Card>
        <ol>
          {people.map((p, i) => (
            <li key={p.userId} className="flex min-h-12 items-center gap-2 border-t border-slate-100 py-1 first:border-t-0">
              <span className="w-6 text-sm text-slate-500">{i + 1}</span>
              <span className="flex-1 font-semibold">{p.name}</span>
              <button type="button" aria-label={`Move ${p.name} up`} disabled={i === 0 || busy} onClick={() => move(i, -1)} className={arrow}>
                ↑
              </button>
              <button type="button" aria-label={`Move ${p.name} down`} disabled={i === people.length - 1 || busy} onClick={() => move(i, 1)} className={arrow}>
                ↓
              </button>
            </li>
          ))}
        </ol>
      </Card>
      {error && <ErrorText>{error}</ErrorText>}
      <div className="flex gap-2">
        <button type="button" onClick={done} disabled={busy} className="min-h-12 flex-1 rounded-xl bg-(--brand) font-semibold text-(--brand-contrast) disabled:opacity-50">
          Done
        </button>
        <a href="/staff" className="flex min-h-12 flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white font-semibold">
          Cancel
        </a>
      </div>
      <div className="text-center">
        <button type="button" disabled={busy} onClick={() => setPeople([...people].sort(byNameAZ))} className="min-h-11 px-3 font-semibold text-(--brand)">
          Usual order (A–Z)
        </button>
      </div>
    </div>
  );
}
