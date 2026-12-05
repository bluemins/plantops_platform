"use client";

// Edit a saved bill's details, with a reason (owner 2026-12-05; mock-up 2): salesperson, vehicle, reference no., terms /
// due date, notes, private note. The money is locked. Changed boxes are outlined; only they are sent. The server checks
// everything again and refuses a stale page (409).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import { BILL_TERMS, dueFromTerms, TERMS_LABEL, type BillTerms } from "@/lib/ledger";
import type { BillEditForm } from "@/server/bill-edit";

const box = (changed: boolean) =>
  `min-h-12 w-full min-w-0 rounded-xl border bg-white px-3 text-base focus:border-(--brand) focus:outline-none focus:ring-2 focus:ring-(--brand-ring) ${changed ? "border-(--brand) ring-2 ring-(--brand-ring)" : "border-slate-300"}`;
const label = "mb-1 block text-sm font-medium text-slate-700";
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function EditDetails({ form }: { form: BillEditForm }) {
  const router = useRouter();
  const b = form.bill;
  const start = {
    salesperson_id: b.salesperson_id && form.people.some((p) => p.id === b.salesperson_id) ? b.salesperson_id : "",
    vehicle: b.vehicle ?? "",
    reference_no: b.reference_no ?? "",
    terms: (b.terms ?? "") as BillTerms | "",
    due_date: b.due_date ?? "",
    notes: b.notes ?? "",
    private_note: b.private_note ?? "",
  };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(start);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const changed = (k: keyof typeof start) => f[k] !== start[k];
  const any = (Object.keys(start) as (keyof typeof start)[]).some(changed);
  const set = (k: keyof typeof start) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function save() {
    setError(undefined);
    if (!any) return setError("Nothing changed.");
    if (reason.trim().length < 3) return setError("Why are you changing it? At least 3 characters.");
    const body: Record<string, unknown> = { edits_seen: b.edits, reason: reason.trim() };
    for (const k of Object.keys(start) as (keyof typeof start)[]) if (changed(k) && (k !== "salesperson_id" || f[k])) body[k] = f[k];
    setBusy(true);
    const r = await api(`/api/bills/${b.id}/edit`, { body });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setOpen(false);
    setReason("");
    router.refresh();
  }

  if (!open)
    return (
      <Button variant="secondary" className="w-full" onClick={() => { setF(start); setOpen(true); }}>
        ✎ Edit details
      </Button>
    );
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div>
        <h2 className="text-lg font-semibold">Edit {b.number}</h2>
        <p className="text-sm text-slate-500">Changed boxes are outlined. Leave the rest as they are.</p>
      </div>
      <label className="block">
        <span className={label}>Salesperson{form.people.length > 0 && <span className="text-red-600"> *</span>}</span>
        <select className={box(changed("salesperson_id"))} value={f.salesperson_id} onChange={set("salesperson_id")}>
          <option value="" disabled>{b.salesperson ? `${b.salesperson} (not on the list)` : "Pick…"}</option>
          {form.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {changed("salesperson_id") && <span className="mt-1 block text-xs text-slate-500">was {b.salesperson ?? "(none)"}</span>}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className={label}>Vehicle</span>
          <input className={box(changed("vehicle"))} value={f.vehicle} maxLength={30} onChange={set("vehicle")} list="edit-vehicles" autoCapitalize="characters" />
          <datalist id="edit-vehicles">{form.vehicles.map((v) => <option key={v} value={v} />)}</datalist>
        </label>
        <label className="block">
          <span className={label}>Reference no.</span>
          <input className={box(changed("reference_no"))} value={f.reference_no} maxLength={50} onChange={set("reference_no")} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className={label}>Terms</span>
          <select
            className={box(changed("terms"))}
            value={f.terms}
            onChange={(e) => {
              const t = e.target.value as BillTerms;
              setF({ ...f, terms: t, due_date: dueFromTerms(b.bill_date, t) });
            }}
          >
            {!b.terms && <option value="">—</option>}
            {BILL_TERMS.map((t) => <option key={t} value={t}>{TERMS_LABEL[t]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={label}>Due date</span>
          <input type="date" className={box(changed("due_date"))} min={b.bill_date} value={f.due_date} onChange={set("due_date")} />
        </label>
      </div>
      <label className="block">
        <span className={label}>Notes (printed on the bill)</span>
        <textarea className={`${box(changed("notes"))} py-2`} rows={2} maxLength={2000} value={f.notes} onChange={set("notes")} />
      </label>
      <label className="block">
        <span className={label}>Private note (staff only)</span>
        <input className={box(changed("private_note"))} maxLength={500} value={f.private_note} onChange={set("private_note")} />
      </label>
      <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-600">
        🔒 Amounts, products, GST and total can&apos;t be edited. To change them, cancel this bill and make it again.
      </p>
      <label className="block">
        <span className={label}>Why are you changing it? <span className="text-red-600">*</span></span>
        <textarea className={`${box(false)} py-2`} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. bindu took this order on her route" />
      </label>
      {b.zoho_sent && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          This GST bill has already gone to Zoho. Zoho keeps the old values: change them in Zoho too.
        </p>
      )}
      {changed("due_date") && f.due_date && <p className="text-sm text-slate-600">New due date: <b>{fmt(f.due_date)}</b></p>}
      <ErrorText>{error}</ErrorText>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
        <Button disabled={busy || !any || reason.trim().length < 3} onClick={save}>{busy ? "Saving…" : "Save changes"}</Button>
      </div>
    </div>
  );
}
