"use client";

// Books F1 forms (docs/FINANCIALS_PHASE_PLAN.md; mock-up https://claude.ai/artifact/QLq6ztGnmjQ7WMVxs477wc): the start date,
// + Other expense (with "Save anyway" after a look-alike warning, a bill copy, "repeat every month"), confirm a repeat,
// cancel an expense, add / change / switch off repeat expenses. Owner only; the server checks everything again.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import { PAID_FROM, PAID_FROM_LABEL, PL_GROUP_HINT, PL_GROUP_LABEL, PL_GROUPS, type PaidFrom, type PlGroup } from "@/lib/pl-groups";
import { CopyPicker, NO_COPY, sendCopy, type CopyPick } from "../purchases/bill-copy";

const field = "min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-(--brand) focus:outline-none focus:ring-2 focus:ring-(--brand-ring)";
const label = "mb-1 block text-sm font-medium text-slate-700";
const AMOUNT = /^\d{1,8}(\.\d{1,2})?$/;
const amountOk = (a: string) => AMOUNT.test(a.trim()) && Number(a) > 0;

function GroupSelect({ id, value, onChange, disabled }: { id: string; value: PlGroup; onChange: (g: PlGroup) => void; disabled?: boolean }) {
  return (
    <select id={id} className={field} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as PlGroup)}>
      {PL_GROUPS.map((g) => (
        <option key={g} value={g}>{PL_GROUP_LABEL[g]}</option>
      ))}
    </select>
  );
}

/** First visit: the date the books start (plant 001: 1 Apr 2026). */
export function StartDateForm({ current, today }: { current: string | null; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(!current);
  const [date, setDate] = useState(current ?? `${Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 4 ? 1 : 0)}-04-01`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!open)
    return (
      <button type="button" className="text-sm font-semibold text-(--brand)" onClick={() => setOpen(true)}>
        Change start date
      </button>
    );
  async function save() {
    setBusy(true);
    setError(undefined);
    const r = await api("/api/books/start", { body: { start_date: date } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setOpen(false);
    router.refresh();
  }
  return (
    <div className="space-y-2">
      <label htmlFor="books-start" className={label}>Books start on</label>
      <input id="books-start" type="date" className={field} value={date} max={today} onChange={(e) => setDate(e.target.value)} />
      <p className="text-xs text-slate-500">Usually the start of a financial year (1 April). Nothing before it is counted in the Profit &amp; Loss.</p>
      <div className="flex gap-2">
        <Button className="flex-1" disabled={busy || !date} onClick={save}>{busy ? "Saving…" : "Save start date"}</Button>
        {current && <button type="button" className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold" onClick={() => setOpen(false)}>Cancel</button>}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** + Other expense: paid from the bank / UPI / card (cash goes in the cash book). */
export type Account = { id: string; name: string; last4: string | null };
const accountLabel = (a: Account) => `${a.name}${a.last4 ? ` ··${a.last4}` : ""}`;

/** "Paid from: Bank" → pick one of the plant's accounts (F3-c); without accounts, the typed name as before. */
function AccountField({ id, accounts, accountId, setAccountId, name, setName }: { id: string; accounts: Account[]; accountId: string; setAccountId: (v: string) => void; name: string; setName: (v: string) => void }) {
  if (accounts.length)
    return (
      <div>
        <label htmlFor={id} className={label}>Bank account</label>
        <select id={id} className={field} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Not saying</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
        </select>
      </div>
    );
  return (
    <div>
      <label htmlFor={id} className={label}>Bank / account name <span className="font-normal text-slate-500">(optional)</span></label>
      <input id={id} className={field} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="SBI current" />
    </div>
  );
}

export function ExpenseForm({ today, start, accounts = [] }: { today: string; start: string; accounts?: Account[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [group, setGroup] = useState<PlGroup>("power");
  const [from, setFrom] = useState<PaidFrom | "cash">("bank");
  const [account, setAccount] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [paidTo, setPaidTo] = useState("");
  const [note, setNote] = useState("");
  const [repeat, setRepeat] = useState(false);
  const [repeatName, setRepeatName] = useState("");
  const [pick, setPick] = useState<CopyPick>(NO_COPY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [lookalike, setLookalike] = useState<string>();
  const [saved, setSaved] = useState<string>();

  if (!open)
    return (
      <div className="space-y-2">
        {saved && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{saved}</p>}
        <Button className="w-full" onClick={() => { setOpen(true); setSaved(undefined); }}>+ Other expense</Button>
      </div>
    );

  async function save(confirm = false) {
    setBusy(true);
    setError(undefined);
    setLookalike(undefined);
    const r = await api<{ id: string; ref: string }>("/api/books/expenses", {
      body: { spent_on: date, pl_group: group, amount: amount.trim(), paid_from: from, paid_from_name: from === "bank" && accountId ? null : account, bank_account_id: from === "bank" && accountId ? accountId : null, paid_to: paidTo, note, repeat: repeat ? { name: repeatName.trim() || paidTo.trim() || PL_GROUP_LABEL[group] } : null, confirm_duplicate: confirm },
    });
    if (!r.ok) {
      setBusy(false);
      if (r.status === 409) return setLookalike(r.error);
      return setError(r.error);
    }
    const err = pick.kind === "none" ? null : await sendCopy(r.data.id, pick, `/api/books/expenses/${r.data.id}/copies`, `${r.data.ref}`);
    setBusy(false);
    setSaved(err ? `Saved as ${r.data.ref}, but the bill copy didn't go through: ${err}` : `Saved as ${r.data.ref}.`);
    setOpen(false);
    setAmount("");
    setPaidTo("");
    setNote("");
    setRepeat(false);
    setRepeatName("");
    setPick(NO_COPY);
    router.refresh();
  }

  const cash = from === "cash";
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-bold">+ Other expense</h2>
      <p className="text-sm text-slate-600">Paid from the bank, UPI or card: electricity, rent, phone, insurance, EMI, licences.</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3">
        <div>
          <label htmlFor="oe-date" className={label}>Date</label>
          <input id="oe-date" type="date" className={field} value={date} min={start} max={today} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="oe-amount" className={label}>Amount ₹</label>
          <input id="oe-amount" inputMode="decimal" className={field} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 46850" />
        </div>
        <div>
          <label htmlFor="oe-group" className={label}>Group</label>
          <GroupSelect id="oe-group" value={group} onChange={setGroup} />
          <p className="mt-1 text-xs text-slate-500">{PL_GROUP_HINT[group]}</p>
        </div>
        <div>
          <label htmlFor="oe-from" className={label}>Paid from</label>
          <select id="oe-from" className={field} value={from} onChange={(e) => setFrom(e.target.value as PaidFrom | "cash")}>
            {PAID_FROM.map((p) => <option key={p} value={p}>{PAID_FROM_LABEL[p]}</option>)}
            <option value="cash">Cash</option>
          </select>
        </div>
        {from === "bank" ? (
          <AccountField id="oe-account" accounts={accounts} accountId={accountId} setAccountId={setAccountId} name={account} setName={setAccount} />
        ) : (
          <div>
            <label htmlFor="oe-account" className={label}>Account / card name <span className="font-normal text-slate-500">(optional)</span></label>
            <input id="oe-account" className={field} value={account} maxLength={60} onChange={(e) => setAccount(e.target.value)} />
          </div>
        )}
        <div>
          <label htmlFor="oe-to" className={label}>Paid to <span className="font-normal text-slate-500">(optional)</span></label>
          <input id="oe-to" className={field} value={paidTo} maxLength={100} onChange={(e) => setPaidTo(e.target.value)} placeholder="TPCODL (electricity)" />
        </div>
      </div>
      <div>
        <label htmlFor="oe-note" className={label}>Note <span className="font-normal text-slate-500">(optional)</span></label>
        <input id="oe-note" className={field} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
      </div>
      {cash && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Paid in cash? Enter it in the Cash book instead, so it isn&apos;t counted twice.</p>}
      <div>
        <p className={label}>Bill copy <span className="font-normal text-slate-500">(optional: a PDF or up to 3 photos)</span></p>
        <CopyPicker value={pick} onChange={setPick} disabled={busy} />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
        <span>Repeat every month (rent, internet, EMI): each month it waits under &quot;Due this month&quot; for one tap.</span>
      </label>
      {repeat && (
        <div>
          <label htmlFor="oe-repeat" className={label}>Name for the repeat</label>
          <input id="oe-repeat" className={field} value={repeatName} maxLength={60} onChange={(e) => setRepeatName(e.target.value)} placeholder="Rent" />
        </div>
      )}
      {lookalike && (
        <div className="space-y-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p>{lookalike}</p>
          <div className="flex gap-2">
            <button type="button" className="min-h-10 rounded-lg border border-amber-300 bg-white px-3 font-semibold" onClick={() => setLookalike(undefined)}>Go back</button>
            <button type="button" disabled={busy} className="min-h-10 rounded-lg bg-amber-700 px-3 font-semibold text-white" onClick={() => save(true)}>Save anyway</button>
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <Button className="flex-1" disabled={busy || cash || !amountOk(amount) || !date} onClick={() => save(false)}>{busy ? "Saving…" : "Save expense"}</Button>
        <button type="button" disabled={busy} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** Due this month: Confirm saves the month's entry (the amount can be changed first). */
export function ConfirmRepeat({ id, month, amount: initial, name }: { id: string; month: string; amount: string; name: string }) {
  const router = useRouter();
  const [amount, setAmount] = useState(initial);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [lookalike, setLookalike] = useState<string>();
  async function confirm(force = false) {
    setBusy(true);
    setError(undefined);
    setLookalike(undefined);
    const r = await api(`/api/books/repeats/${id}/confirm`, { body: { month, amount: amount.trim(), confirm_duplicate: force } });
    setBusy(false);
    if (!r.ok) return r.status === 409 && r.error?.endsWith("Save anyway?") ? setLookalike(r.error) : setError(r.error);
    router.refresh();
  }
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <span className="inline-flex items-center gap-2">
        {edit ? (
          <input aria-label={`${name} amount`} inputMode="decimal" className="min-h-10 w-28 rounded-lg border border-slate-300 px-2 text-right" value={amount} onChange={(e) => setAmount(e.target.value)} />
        ) : (
          <button type="button" className="text-xs font-semibold text-(--brand)" onClick={() => setEdit(true)}>Change amount</button>
        )}
        <button type="button" disabled={busy || !amountOk(amount)} className="min-h-10 rounded-lg bg-(--brand) px-3 text-sm font-semibold text-(--brand-contrast)" onClick={() => confirm(false)}>{busy ? "…" : "Confirm"}</button>
      </span>
      {lookalike && (
        <span className="max-w-xs text-right text-xs text-amber-900">
          {lookalike}{" "}
          <button type="button" className="font-semibold underline" onClick={() => confirm(true)}>Save anyway</button>
        </span>
      )}
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}

/** Owner: cancel an other expense with a reason (it stays, crossed out). */
export function CancelExpense({ id, refNo }: { id: string; refNo: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!open) return <button type="button" className="text-xs font-semibold text-slate-600 underline" onClick={() => setOpen(true)}>Cancel</button>;
  async function go() {
    setBusy(true);
    setError(undefined);
    const r = await api(`/api/books/expenses/${id}/cancel`, { body: { reason } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setOpen(false);
    router.refresh();
  }
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-slate-200 p-2">
      <label htmlFor={`cx-${id}`} className={label}>Why cancel {refNo}?</label>
      <input id={`cx-${id}`} className={field} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Entered twice" />
      <div className="flex gap-2">
        <button type="button" disabled={busy || reason.trim().length < 3} className="min-h-10 rounded-lg bg-red-700 px-3 text-sm font-semibold text-white disabled:opacity-50" onClick={go}>Cancel {refNo}</button>
        <button type="button" className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold" onClick={() => setOpen(false)}>Keep it</button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

type Repeat = { id: string; name: string; group: PlGroup; amount: string; paid_from: PaidFrom; paid_from_name: string | null; bank_account_id: string | null; paid_to: string | null; day: number; active: boolean };

/** Add a repeat expense, or change / switch off one (one form for both). */
export function RepeatForm({ repeat, accounts = [] }: { repeat?: Repeat; accounts?: Account[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(repeat?.name ?? "");
  const [group, setGroup] = useState<PlGroup>(repeat?.group ?? "rent");
  const [amount, setAmount] = useState(repeat?.amount ?? "");
  const [from, setFrom] = useState<PaidFrom>(repeat?.paid_from ?? "bank");
  const [account, setAccount] = useState(repeat?.paid_from_name ?? "");
  const [accountId, setAccountId] = useState(repeat ? (repeat.bank_account_id ?? "") : (accounts[0]?.id ?? ""));
  const [paidTo, setPaidTo] = useState(repeat?.paid_to ?? "");
  const [day, setDay] = useState(String(repeat?.day ?? 5));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const dayOk = /^\d{1,2}$/.test(day) && Number(day) >= 1 && Number(day) <= 28;
  if (!open)
    return repeat ? (
      <button type="button" className="text-xs font-semibold text-(--brand)" onClick={() => setOpen(true)}>Change</button>
    ) : (
      <button type="button" className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold" onClick={() => setOpen(true)}>+ Add</button>
    );
  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setError(undefined);
    const r = repeat ? await api(`/api/books/repeats/${repeat.id}`, { method: "PATCH", body }) : await api("/api/books/repeats", { body });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setOpen(false);
    router.refresh();
  }
  const bankPick = from === "bank" && accounts.length > 0;
  const body = { name: name.trim(), pl_group: group, amount: amount.trim(), paid_from: from, paid_from_name: bankPick && accountId ? null : account, bank_account_id: bankPick && accountId ? accountId : null, paid_to: paidTo, day: Number(day) };
  return (
    <div className="mt-2 w-full space-y-3 rounded-xl border border-slate-200 p-3">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
        <div>
          <label htmlFor={`rp-name-${repeat?.id ?? "new"}`} className={label}>Name</label>
          <input id={`rp-name-${repeat?.id ?? "new"}`} className={field} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Rent" />
        </div>
        <div>
          <label htmlFor={`rp-group-${repeat?.id ?? "new"}`} className={label}>Group</label>
          <GroupSelect id={`rp-group-${repeat?.id ?? "new"}`} value={group} onChange={setGroup} />
        </div>
        <div>
          <label htmlFor={`rp-amount-${repeat?.id ?? "new"}`} className={label}>Amount ₹</label>
          <input id={`rp-amount-${repeat?.id ?? "new"}`} inputMode="decimal" className={field} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`rp-day-${repeat?.id ?? "new"}`} className={label}>Day of the month (1–28)</label>
          <input id={`rp-day-${repeat?.id ?? "new"}`} inputMode="numeric" className={field} value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`rp-from-${repeat?.id ?? "new"}`} className={label}>Paid from</label>
          <select id={`rp-from-${repeat?.id ?? "new"}`} className={field} value={from} onChange={(e) => setFrom(e.target.value as PaidFrom)}>
            {PAID_FROM.map((p) => <option key={p} value={p}>{PAID_FROM_LABEL[p]}</option>)}
          </select>
        </div>
        {from === "bank" ? (
          <AccountField id={`rp-acc-${repeat?.id ?? "new"}`} accounts={accounts} accountId={accountId} setAccountId={setAccountId} name={account} setName={setAccount} />
        ) : (
          <div>
            <label htmlFor={`rp-acc-${repeat?.id ?? "new"}`} className={label}>Account <span className="font-normal text-slate-500">(optional)</span></label>
            <input id={`rp-acc-${repeat?.id ?? "new"}`} className={field} value={account} maxLength={60} onChange={(e) => setAccount(e.target.value)} />
          </div>
        )}
        <div>
          <label htmlFor={`rp-to-${repeat?.id ?? "new"}`} className={label}>Paid to <span className="font-normal text-slate-500">(optional)</span></label>
          <input id={`rp-to-${repeat?.id ?? "new"}`} className={field} value={paidTo} maxLength={100} onChange={(e) => setPaidTo(e.target.value)} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className="flex-1" disabled={busy || !name.trim() || !amountOk(amount) || !dayOk} onClick={() => send(body)}>{busy ? "Saving…" : repeat ? "Save changes" : "Add repeat expense"}</Button>
        {repeat && (
          <button type="button" disabled={busy} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold" onClick={() => send({ active: !repeat.active })}>
            {repeat.active ? "Switch off" : "Switch on"}
          </button>
        )}
        <button type="button" disabled={busy} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
