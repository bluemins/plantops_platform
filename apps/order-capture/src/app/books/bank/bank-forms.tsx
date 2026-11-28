"use client";

// Books F3 forms (mock-up https://claude.ai/artifact/Nh8jvz95zzVsGF2twyhhUH): add a bank account, type a month-end
// balance from the statement (a second one for the same day needs a reason), add a statement copy, rename / switch off.
// Owner only; the server checks everything again.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import { CopyPicker, NO_COPY, sendCopy, type CopyPick } from "../../purchases/bill-copy";

const field = "min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-(--brand) focus:outline-none focus:ring-2 focus:ring-(--brand-ring)";
const label = "mb-1 block text-sm font-medium text-slate-700";
const BAL = /^-?\d{1,11}(\.\d{1,2})?$/;
const KINDS = [
  ["current", "Current account"],
  ["savings", "Savings account"],
  ["overdraft", "Overdraft"],
  ["cash_credit", "Cash credit"],
] as const;

export function AddAccount({ opening }: { opening: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [last4, setLast4] = useState("");
  const [kind, setKind] = useState<string>("current");
  const [bal, setBal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!open) return <button type="button" className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold" onClick={() => setOpen(true)}>+ Add account</button>;
  const ok = name.trim() && (last4 === "" || /^\d{4}$/.test(last4)) && (bal.trim() === "" || BAL.test(bal.replace(/,/g, "").trim()));
  async function save() {
    setBusy(true);
    setError(undefined);
    const r = await api("/api/books/bank", { body: { name: name.trim(), last4: last4 || null, kind, opening_balance: bal.replace(/,/g, "").trim() || null } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setOpen(false);
    router.refresh();
  }
  return (
    <div className="w-full space-y-3 rounded-xl border border-slate-200 p-3">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
        <div><label htmlFor="ba-name" className={label}>Name</label><input id="ba-name" className={field} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="SBI current" /></div>
        <div><label htmlFor="ba-last4" className={label}>Last 4 digits</label><input id="ba-last4" inputMode="numeric" className={field} value={last4} maxLength={4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))} placeholder="4417" /></div>
        <div>
          <label htmlFor="ba-kind" className={label}>Kind</label>
          <select id="ba-kind" className={field} value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </div>
        <div><label htmlFor="ba-bal" className={label}>Balance on {opening} ₹</label><input id="ba-bal" inputMode="decimal" className={field} value={bal} onChange={(e) => setBal(e.target.value)} placeholder="minus if you owe the bank" /></div>
      </div>
      <p className="text-xs text-slate-500">Only the last 4 digits are kept. The balance is from the statement, the day before your books start.</p>
      <div className="flex gap-2">
        <Button className="flex-1" disabled={busy || !ok} onClick={save}>{busy ? "Saving…" : "Add account"}</Button>
        <button type="button" className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** A month-end balance (+ optional statement copy); a day that already has one asks for a reason. */
export function BalanceForm({ accountId, days, typed }: { accountId: string; days: string[]; typed: Record<string, string> }) {
  const router = useRouter();
  const [day, setDay] = useState(days[0] ?? "");
  const [bal, setBal] = useState("");
  const [reason, setReason] = useState("");
  const [pick, setPick] = useState<CopyPick>(NO_COPY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const had = typed[day];
  const ok = day && BAL.test(bal.replace(/,/g, "").trim()) && (!had || reason.trim().length >= 3);
  async function save() {
    setBusy(true);
    setError(undefined);
    setDone(undefined);
    const r = await api<{ id: string | null; unchanged: boolean }>(`/api/books/bank/${accountId}/balances`, { body: { on_date: day, balance: bal.replace(/,/g, "").trim(), reason: had ? reason.trim() : null } });
    if (!r.ok) {
      setBusy(false);
      return setError(r.error);
    }
    const err = r.data.id && pick.kind !== "none" ? await sendCopy(r.data.id, pick, `/api/books/bank/balances/${r.data.id}/copies`, "The balance") : null;
    setBusy(false);
    setDone(r.data.unchanged ? "Same as before: nothing changed." : err ? `Saved, but the statement copy didn't go through: ${err}` : "Saved.");
    setBal("");
    setReason("");
    setPick(NO_COPY);
    router.refresh();
  }
  if (!days.length) return null;
  return (
    <div className="space-y-3 border-t border-slate-200 pt-3">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
        <div>
          <label htmlFor={`bd-${accountId}`} className={label}>Day</label>
          <select id={`bd-${accountId}`} className={field} value={day} onChange={(e) => setDay(e.target.value)}>
            {days.map((d) => <option key={d} value={d}>{d}{typed[d] ? " (correct it)" : ""}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`bb-${accountId}`} className={label}>Closing balance ₹</label>
          <input id={`bb-${accountId}`} inputMode="decimal" className={field} value={bal} onChange={(e) => setBal(e.target.value)} placeholder="from the statement" />
        </div>
      </div>
      {had && (
        <div>
          <label htmlFor={`br-${accountId}`} className={label}>It says ₹{had} now. Why correct it?</label>
          <input id={`br-${accountId}`} className={field} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Typing mistake" />
        </div>
      )}
      <div>
        <p className={label}>Statement copy <span className="font-normal text-slate-500">(optional)</span></p>
        <CopyPicker value={pick} onChange={setPick} disabled={busy} />
      </div>
      <Button className="w-full" disabled={busy || !ok} onClick={save}>{busy ? "Saving…" : "Save balance"}</Button>
      {done && <p className="text-sm text-green-800">{done}</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function AccountSwitch({ id, active, name }: { id: string; active: boolean; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function go() {
    setBusy(true);
    const r = await api(`/api/books/bank/${id}`, { method: "PATCH", body: { active: !active } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" disabled={busy} aria-label={`${active ? "Switch off" : "Switch on"} ${name}`} className="text-xs font-semibold text-slate-600 underline" onClick={go}>{active ? "Switch off" : "Switch on"}</button>
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
