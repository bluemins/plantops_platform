"use client";

// Books F2 forms (mock-up https://claude.ai/artifact/Nh8jvz95zzVsGF2twyhhUH): link a purchase item to a Floor Stock item,
// "1 counted unit = N bought units", a typed price or the extra per box from a date, and the opening stock per group.
// Owner only; the server checks everything again.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";

const field = "min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-(--brand) focus:outline-none focus:ring-2 focus:ring-(--brand-ring)";
const small = "min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold";
const primary = "min-h-10 rounded-lg bg-(--brand) px-3 text-sm font-semibold text-(--brand-contrast) disabled:opacity-50";

function useSend() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function send(path: string, body: unknown, after?: () => void) {
    setBusy(true);
    setError(undefined);
    const r = await api(path, { body });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    after?.();
    router.refresh();
  }
  return { busy, error, send };
}

type PItem = { id: string; name: string; unit: string | null; stock_item_id: string | null };

/** Link a purchase item (the suggestion first), or unlink one. */
export function LinkPicker({ stockItemId, stockName, suggestion, choices, linked }: { stockItemId: string; stockName: string; suggestion: { id: string; name: string } | null; choices: PItem[]; linked: { id: string; name: string }[] }) {
  const { busy, error, send } = useSend();
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(suggestion?.id ?? "");
  const free = choices.filter((c) => !c.stock_item_id);
  return (
    <div className="space-y-2">
      {linked.map((l) => (
        <span key={l.id} className="mr-2 inline-flex items-center gap-2 text-xs">
          <span className="rounded-full bg-(--brand-soft) px-2 py-0.5 font-semibold text-(--brand)">{l.name}</span>
          <button type="button" disabled={busy} className="text-slate-600 underline" onClick={() => send("/api/books/stock/link", { purchase_item_id: l.id, stock_item_id: null })}>Unlink</button>
        </span>
      ))}
      {suggestion && !open && (
        <span className="flex flex-wrap items-center gap-2 text-sm">
          Suggested: <b>{suggestion.name}</b>
          <button type="button" disabled={busy} className={primary} onClick={() => send("/api/books/stock/link", { purchase_item_id: suggestion.id, stock_item_id: stockItemId })}>Link</button>
          <button type="button" className={small} onClick={() => setOpen(true)}>Other item</button>
        </span>
      )}
      {!suggestion && !open && (
        <button type="button" className={small} onClick={() => setOpen(true)}>{linked.length ? "+ Link another purchase item" : "Link a purchase item"}</button>
      )}
      {open && (
        <span className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`lk-${stockItemId}`}>Purchase item for {stockName}</label>
          <select id={`lk-${stockItemId}`} className={`${field} max-w-xs`} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Pick a purchase item…</option>
            {free.map((c) => <option key={c.id} value={c.id}>{c.name}{c.unit ? ` (${c.unit})` : ""}</option>)}
          </select>
          <button type="button" disabled={busy || !pick} className={primary} onClick={() => send("/api/books/stock/link", { purchase_item_id: pick, stock_item_id: stockItemId }, () => setOpen(false))}>Link</button>
          <button type="button" className={small} onClick={() => setOpen(false)}>Cancel</button>
        </span>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** "1 <counted unit> = how many <bought unit>?" when the units don't match. */
export function FactorForm({ purchaseItemId, countedUnit, boughtUnit }: { purchaseItemId: string; countedUnit: string; boughtUnit: string | null }) {
  const { busy, error, send } = useSend();
  const [n, setN] = useState("");
  const ok = /^\d{1,8}(\.\d{1,4})?$/.test(n.trim()) && Number(n) > 0;
  return (
    <div className="space-y-1">
      <span className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor={`f-${purchaseItemId}`}>1 {countedUnit} = how many {boughtUnit ?? "bought units"}?</label>
        <input id={`f-${purchaseItemId}`} inputMode="decimal" className={`${field} w-28`} value={n} onChange={(e) => setN(e.target.value)} />
        <button type="button" disabled={busy || !ok} className={primary} onClick={() => send("/api/books/stock/factor", { purchase_item_id: purchaseItemId, factor: n.trim() })}>Save</button>
      </span>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** A typed price per counted unit, or the extra per box, from a date (empty = none from that date). */
export function PriceForm({ stockItemId, kind, unit, today, current }: { stockItemId: string; kind: "typed" | "extra"; unit: string; today: string; current: number | null }) {
  const { busy, error, send } = useSend();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(current === null ? "" : String(current));
  const [from, setFrom] = useState(today);
  const ok = amount.trim() === "" || /^\d{1,8}(\.\d{1,4})?$/.test(amount.trim());
  if (!open)
    return (
      <button type="button" className="text-xs font-semibold text-(--brand)" onClick={() => setOpen(true)}>
        {kind === "extra" ? (current ? "Change extra per box" : "+ Extra per box (power, labour)") : current !== null ? "Change price" : "Type a price"}
      </button>
    );
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-2">
      <span className="flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col gap-1">
          {kind === "extra" ? "Extra per box ₹" : `Price per ${unit} ₹`}
          <input inputMode="decimal" className={`${field} w-32`} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={kind === "extra" ? "4.82" : "4200"} />
        </label>
        <label className="flex flex-col gap-1">
          From
          <input type="date" className={`${field} w-40`} value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <button type="button" disabled={busy || !ok} className={primary} onClick={() => send("/api/books/stock/price", { stock_item_id: stockItemId, kind, from_date: from, amount: amount.trim() || null }, () => setOpen(false))}>Save</button>
        <button type="button" className={small} onClick={() => setOpen(false)}>Cancel</button>
      </span>
      <p className="text-xs text-slate-500">Leave the amount empty to stop it from that date. Older values stay for older dates.</p>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

const GROUPS = [
  ["raw_material", "Raw material"],
  ["packing", "Packing"],
  ["consumables", "Consumables"],
  ["finished", "Finished goods"],
  ["other", "Other stock"],
] as const;

/** The stock on the books' start date, per group (an estimate: Floor Stock wasn't counting then). */
export function OpeningStockForm({ start, current }: { start: string; current: Record<string, string> | null }) {
  const { busy, error, send } = useSend();
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(GROUPS.map(([g]) => [g, current?.[g] ?? ""])));
  const [saved, setSaved] = useState(false);
  const ok = Object.values(vals).every((v) => v.trim() === "" || /^\d{1,10}(\.\d{1,2})?$/.test(v.replace(/,/g, "").trim()));
  const total = Object.values(vals).reduce((s, v) => s + (Number(v.replace(/,/g, "")) || 0), 0);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
        {GROUPS.map(([g, label]) => (
          <label key={g} className="flex flex-col gap-1 text-sm font-medium text-slate-700">
            {label} ₹
            <input inputMode="decimal" className={field} value={vals[g]} onChange={(e) => setVals((v) => ({ ...v, [g]: e.target.value }))} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-slate-600">Total ₹{total.toLocaleString("en-IN")} on {start}</span>
        <Button disabled={busy || !ok} onClick={() => send("/api/books/stock/opening", { values: Object.fromEntries(Object.entries(vals).map(([g, v]) => [g, v.replace(/,/g, "").trim() || "0"])) }, () => setSaved(true))}>
          {busy ? "Saving…" : "Save opening stock"}
        </Button>
      </div>
      {saved && <p className="text-sm text-green-800">Saved.</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
