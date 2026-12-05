"use client";

// Many bills at once (owner 2026-12-05; mock-up 3): tick bills without a salesperson, then "Use each suggestion" or one
// person, one reason for the batch. Only the salesperson changes; each bill gets its own history line.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { NoSalespersonBill } from "@/server/bill-edit";

const field = "min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-(--brand) focus:outline-none focus:ring-2 focus:ring-(--brand-ring)";
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const WHY = { customer: "their other bills", order: "took the order" } as const;

export function BulkSalesperson({ bills, people }: { bills: NoSalespersonBill[]; people: { id: string; name: string }[] }) {
  const router = useRouter();
  const [ticked, setTicked] = useState<string[]>([]);
  const [how, setHow] = useState<"suggested" | "one">("suggested");
  const [person, setPerson] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const [busy, setBusy] = useState(false);
  const pick = ticked.map((id) => bills.find((b) => b.id === id)!).filter(Boolean);
  const noSuggestion = pick.filter((b) => !b.suggestion).length;
  const willSave = how === "one" ? (person ? pick.length : 0) : pick.length - noSuggestion;
  const toggle = (id: string) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  async function save() {
    setError(undefined);
    setDone(undefined);
    const list = pick
      .map((b) => ({ id: b.id, salesperson_id: how === "one" ? person : b.suggestion?.id ?? "" }))
      .filter((x) => x.salesperson_id);
    if (!list.length) return setError(how === "one" ? "Pick the person." : "None of the ticked bills has a suggestion: pick one person instead.");
    if (reason.trim().length < 3) return setError("Why? At least 3 characters.");
    setBusy(true);
    const r = await api<{ done: string[]; skipped: { number: string; why: string }[] }>("/api/bills/salesperson", { body: { bills: list, reason: reason.trim() } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setDone(`Saved ${r.data.done.length} bill${r.data.done.length === 1 ? "" : "s"}.${r.data.skipped.length ? ` Skipped: ${r.data.skipped.map((s) => `${s.number} (${s.why})`).join(", ")}.` : ""}`);
    setTicked([]);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-slate-600">{ticked.length} of {bills.length} ticked</span>
        <span className="flex gap-3">
          <button className="min-h-10 font-semibold text-(--brand)" onClick={() => setTicked(bills.map((b) => b.id))}>Select all shown</button>
          {ticked.length > 0 && <button className="min-h-10 font-semibold text-slate-600" onClick={() => setTicked([])}>Clear</button>}
        </span>
      </div>
      <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
        {bills.map((b) => (
          <li key={b.id}>
            <label className="flex cursor-pointer items-start gap-3 px-4 py-3">
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={ticked.includes(b.id)} onChange={() => toggle(b.id)} />
              <span className="min-w-0 flex-1">
                <span className="block break-words"><a href={`/bills/${b.id}`} className="font-semibold">{b.number}</a> {b.name}</span>
                <span className="block text-xs text-slate-500">
                  {day(b.bill_date)} ·{" "}
                  {b.suggestion ? <span className="font-semibold text-(--brand)">Suggested: {b.suggestion.name} ({WHY[b.suggestion.why]})</span> : "no suggestion"}
                </span>
              </span>
              <span className="shrink-0 font-semibold">{money(b.total)}</span>
            </label>
          </li>
        ))}
      </ul>
      {ticked.length > 0 && (
        <div className="sticky bottom-0 space-y-3 rounded-2xl border-t-2 border-(--brand) bg-white p-4 shadow-lg">
          <p className="font-semibold">Set salesperson for the {ticked.length} ticked</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant={how === "suggested" ? "primary" : "secondary"} onClick={() => setHow("suggested")}>Use each suggestion</Button>
            <Button variant={how === "one" ? "primary" : "secondary"} onClick={() => setHow("one")}>One person</Button>
          </div>
          {how === "one" ? (
            <select className={field} value={person} onChange={(e) => setPerson(e.target.value)}>
              <option value="" disabled>Pick…</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          ) : (
            noSuggestion > 0 && <p className="text-sm text-amber-800">{noSuggestion} ticked bill{noSuggestion === 1 ? " has" : "s have"} no suggestion and will be left out. Use “One person” for them.</p>
          )}
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Why? <span className="text-red-600">*</span></span>
            <input className={field} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="e.g. November bills were saved without a salesperson" />
          </label>
          <ErrorText>{error}</ErrorText>
          <Button className="w-full" disabled={busy || !willSave || reason.trim().length < 3} onClick={save}>
            {busy ? "Saving…" : `Save ${willSave} bill${willSave === 1 ? "" : "s"}`}
          </Button>
          <p className="text-xs text-slate-500">Only the salesperson changes here. Each bill gets its own line in its timeline; owners get one bell for the batch.</p>
        </div>
      )}
      {done && <p className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-900">{done}</p>}
    </div>
  );
}
