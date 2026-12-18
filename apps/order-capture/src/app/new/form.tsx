"use client";

import { useEffect, useRef, useState } from "react";
import { Button, ErrorText, TextField } from "@plantops/ui";
import { normalisePhone } from "@plantops/module-kit/phone";
import { usePlaceBox } from "../place-box";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import { NOTE_MAX } from "@/lib/note";
import { NAME_MAX, PLACE_MAX } from "@/lib/upload";
import type { LeadPrefill } from "@/server/leads";
import type { OrderCopy } from "@/server/order-copy";
import type { SavedOrder } from "@/server/orders";
import type { RateView } from "@/server/rates";
import { FreeTag } from "../parts";
import { freeUnitsOf, LinesEditor, linesBody, linesProblem, plainRate, totalOf, unitsOf, type EditLine } from "../lines-editor";

type Lookup = {
  phone: string;
  customer: { id: string; name: string; place: string; active: boolean } | null;
  last_order_at: string | null;
  last_rates: Record<string, string>;
  /** the brands this customer buys ([] = every brand) */
  brands: string[];
  /** a free box the shop asked for with Drop points, not on an order yet */
  reward_asked: { id: string; label: string; points: number } | null;
  /** their pending order: no second order while one is pending (owner, 2026-11-13); change it instead */
  pending_order: { id: string; ref: string; created_at: string } | null;
  /** dues written off for this customer: a warning only (owner, 2026-11-20) */
  written_off?: { amount: string; on: string } | null;
};
type Match = { id: string; name: string; phone: string; place: string; active: boolean };
const spaced = (p: string) => `${p.slice(0, 5)} ${p.slice(5)}`;

let counter = 0;
/**
 * A one-time key for this order: the same key on every retry, so a double tap or a resend after a dropped connection
 * never makes two orders. Not crypto.randomUUID(): it doesn't exist on plain-http pages (phones on the Wi-Fi address).
 */
const newKey = () => `o${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}${(counter++).toString(36)}`;
const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }).format(new Date(iso));

/** The rate a new line starts with: their last rate for it, else the default rate, else empty. */
function startRate(skuId: string, products: RateView[], found: Lookup | null) {
  const last = found?.last_rates[skuId];
  if (last) return plainRate(last);
  const def = products.find((p) => p.sku_id === skuId)?.default_rate;
  return def ? plainRate(def) : "";
}

/** "Order again": the copied lines start with an empty rate; the customer lookup then gives them today's rate. */
const copiedLines = (copy: { lines: { sku_id: string; quantity: number }[] } | null | undefined): EditLine[] =>
  copy ? copy.lines.map((l) => ({ sku_id: l.sku_id, quantity: String(l.quantity), rate: "", edited: false })) : [];

export function OrderForm({
  products,
  ownerNotified,
  copy,
  copyFailed,
  lead,
  leadFailed,
}: {
  products: RateView[];
  ownerNotified: boolean;
  /** "Order again" from an old order (`?from=`); only the note "Copied from O-0123" is put in the note box */
  copy?: OrderCopy | null;
  copyFailed?: boolean;
  /** Make order from a WhatsApp lead (`?lead=`): its phone, name, place, boxes and a note */
  lead?: LeadPrefill | null;
  leadFailed?: boolean;
}) {
  const [key, setKey] = useState(newKey);
  const [from, setFrom] = useState(copy ?? null);
  const [fromLead, setFromLead] = useState(lead ?? null);
  const [phone, setPhone] = useState(copy ? spaced(copy.phone) : lead ? spaced(lead.phone) : "");
  const [found, setFound] = useState<Lookup | null>(null);
  const [looking, setLooking] = useState(false);
  const [name, setName] = useState(lead?.name ?? "");
  const placeBox = usePlaceBox(lead?.place ?? ""); // the new customer's place: suggested from the place list, asks once (G4 step 2)
  const place = placeBox.value;
  const setPlace = placeBox.setValue;
  const [lines, setLines] = useState<EditLine[]>(() => copiedLines(copy ?? lead));
  const [note, setNote] = useState(copy ? `Copied from ${copy.from_ref}` : (lead?.note ?? ""));
  const [addReward, setAddReward] = useState(true);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<SavedOrder>();
  const asked = useRef("");
  const [matches, setMatches] = useState<{ q: string; list: Match[]; more: boolean } | null>(null);
  const typedName = useRef("");

  // the box takes a name, a place or a phone: a full mobile number is looked up at once, anything else is searched
  const normal = normalisePhone(phone);
  const query = normal ? "" : phone.trim();

  useEffect(() => {
    if (query.length < 2) {
      setMatches(null);
      return;
    }
    const t = setTimeout(async () => {
      const r = await api<{ customers: Match[]; more: boolean }>(`/api/customers/search?q=${encodeURIComponent(query)}`).catch(() => null);
      if (r?.ok) setMatches({ q: query, list: r.data.customers, more: r.data.more });
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  /** Remember a typed name that wasn't found, so the new-customer box starts with it once the number is typed. */
  useEffect(() => {
    if (matches && matches.list.length === 0 && /[^\d\s+()-]/.test(matches.q)) typedName.current = matches.q;
  }, [matches]);

  function pick(m: Match) {
    setPhone(spaced(m.phone));
    setMatches(null);
  }

  // look the phone up as soon as it is a valid mobile number
  useEffect(() => {
    if (!normal) {
      asked.current = "";
      setFound(null);
      return;
    }
    if (asked.current === normal) return;
    asked.current = normal;
    void lookup(normal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normal]);

  async function lookup(p: string) {
    setLooking(true);
    const r = await api<Lookup>(`/api/customers/lookup?phone=${encodeURIComponent(p)}`).catch(() => null);
    setLooking(false);
    if (!r?.ok || asked.current !== p) return;
    setFound(r.data);
    if (!r.data.customer && typedName.current) setName((n) => n || typedName.current);
    // lines whose rate nobody typed take this customer's last rates
    setLines((ls) => ls.map((l) => (l.edited ? l : { ...l, rate: startRate(l.sku_id, products, r.data) })));
  }

  async function switchOn() {
    if (!found?.customer) return;
    const r = await api(`/api/customers/${found.customer.id}`, { method: "PATCH", body: { active: true } });
    if (!r.ok) return setError(r.error);
    asked.current = "";
    await lookup(found.phone);
    asked.current = found.phone;
  }

  const total = totalOf(lines);
  const units = unitsOf(lines, products);
  const free = freeUnitsOf(lines, products);
  const isNew = Boolean(normal && found && !found.customer);
  const off = Boolean(found?.customer && !found.customer.active);
  const pending = found?.customer?.active ? found.pending_order : null;

  function problem(): string | null {
    if (!normal) return "Pick the customer from the list, or enter their 10-digit mobile number";
    if (!found) return "Checking the customer…";
    if (off) return `${found.customer!.name} is switched off. Switch them back on first.`;
    if (pending) return `${found.customer!.name} already has order ${pending.ref} pending. Change that order instead.`;
    if (isNew && (name.trim().length < 2 || place.trim().length < 2)) return "Enter the new customer's name and place";
    return linesProblem(lines, products);
  }

  async function save() {
    const p = problem();
    if (p) return setError(p);
    const newPlace = isNew ? await placeBox.confirm() : place;
    if (newPlace === null) return;
    setBusy(true);
    setError(undefined);
    const body = {
      request_key: key,
      customer: { phone, ...(isNew ? { name, place: newPlace } : {}) },
      lines: linesBody(lines),
      ...(note.trim() ? { note } : {}),
      ...(found?.reward_asked && addReward ? { reward_id: found.reward_asked.id } : {}),
      ...(fromLead ? { lead_id: fromLead.id } : {}),
    };
    const r = await api<SavedOrder>("/api/orders", { body }).catch(() => null);
    setBusy(false);
    if (!r) return setError("Not saved: no connection. Check the internet and press Save again.");
    if (!r.ok) return setError(r.error);
    setSaved(r.data);
  }

  function again() {
    setKey(newKey());
    setFrom(null);
    setFromLead(null);
    setPhone("");
    setFound(null);
    asked.current = "";
    setMatches(null);
    typedName.current = "";
    setName("");
    setPlace("");
    setLines([]);
    setNote("");
    setAddReward(true);
    setError(undefined);
    setSaved(undefined);
    window.scrollTo(0, 0);
  }

  if (saved) return <SavedView order={saved} onNew={again} ownerNotified={ownerNotified && saved.created} />;

  return (
    <div className="space-y-4">
      {from && (
        <div className="space-y-1 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
          <p className="font-bold">
            Copied from {from.from_ref} ({day(from.from_at)})
          </p>
          <p>Rates are today&apos;s rates. Check the quantities, then Save. It gets its own new order number.</p>
          {from.skipped.length > 0 && <p className="font-semibold text-amber-900">Not copied: {from.skipped.join(", ")}</p>}
        </div>
      )}
      {fromLead && (
        <div className="space-y-1 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
          <p className="font-bold">
            From WhatsApp lead {fromLead.ref} ({fromLead.when})
          </p>
          <p>Check the boxes with the customer, then Save. The lead then shows this order.</p>
          {fromLead.skipped.length > 0 && <p className="font-semibold text-amber-900">Not filled in (not a product here): {fromLead.skipped.join(", ")}</p>}
        </div>
      )}
      {leadFailed && !fromLead && !saved && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">That WhatsApp lead was not found. Enter the order here.</p>
      )}
      {copyFailed && !from && !saved && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">That order can&apos;t be copied (cancelled or not found). Enter the order here.</p>
      )}
      <label className="block">
        <span className="mb-1 block text-sm font-semibold">Customer name or phone</span>
        <input
          className="min-h-14 w-full rounded-xl border-2 border-(--brand) bg-white px-4 text-xl tracking-wide focus:outline-none focus:ring-2 focus:ring-(--brand-ring)"
          type="search"
          autoComplete="off"
          placeholder="Name, place or 98765 43210"
          value={phone}
          maxLength={NAME_MAX}
          onChange={(e) => setPhone(e.target.value)}
        />
      </label>
      {phone.replace(/\D/g, "").length >= 10 && !normal && <p className="text-sm text-amber-800">Enter a 10-digit mobile number</p>}
      {looking && <p className="text-sm text-slate-500">Checking…</p>}

      {matches && matches.q === query && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {matches.list.map((m) => (
            <button key={m.id} type="button" onClick={() => pick(m)} className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-slate-100 px-4 py-2 text-left last:border-b-0 hover:bg-slate-50">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{m.name}</span>
                <span className="block truncate text-sm text-slate-600">
                  {m.place}
                  {!m.active && " · switched off"}
                </span>
              </span>
              <span className="shrink-0 text-sm text-slate-500">{spaced(m.phone)}</span>
            </button>
          ))}
          {matches.more && <p className="px-4 py-2 text-sm text-slate-500">More customers match: type more of the name.</p>}
          {matches.list.length === 0 && <p className="px-4 py-3 text-sm text-slate-600">No customer matches “{matches.q}”. For a new customer, type their 10-digit mobile number.</p>}
        </div>
      )}

      {found?.customer && found.customer.active && (
        <div className="flex gap-3 rounded-xl border border-green-300 bg-green-50 px-4 py-3">
          <span aria-hidden="true" className="text-xl text-green-700">
            ✓
          </span>
          <div>
            <p className="text-lg font-semibold">{found.customer.name}</p>
            <p className="text-sm text-slate-600">
              {found.customer.place} · {found.last_order_at ? `last order ${day(found.last_order_at)}` : "no orders yet"}
            </p>
          </div>
        </div>
      )}
      {found?.customer && found.written_off && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <b>₹{Number(found.written_off.amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b> of this customer&apos;s bills was written off ({day(found.written_off.on)}). You can still take the order; ask for cash on delivery.
        </p>
      )}
      {pending && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
          <p className="font-semibold">
            Order {pending.ref} is still pending ({day(pending.created_at)})
          </p>
          <p className="text-sm text-slate-700">A customer can have only one pending order. Add the extra boxes to that order.</p>
          <a href={`/o/${pending.id}/change`} className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white font-semibold text-(--brand)">
            Change {pending.ref}
          </a>
        </div>
      )}
      {found?.customer?.active && found.reward_asked && (
        <label className="flex gap-3 rounded-xl border border-violet-300 bg-violet-50 px-4 py-3">
          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={addReward} onChange={(e) => setAddReward(e.target.checked)} />
          <span>
            <span className="block font-semibold">🎁 Free box asked: {found.reward_asked.label} × 1</span>
            <span className="block text-sm text-slate-700">Points reward from the customer app. Add to this order (not charged, not on the bill).</span>
          </span>
        </label>
      )}
      {off && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
          <p className="font-semibold">{found!.customer!.name} is switched off</p>
          <p className="text-sm text-slate-700">{found!.customer!.place}. Switch them back on to take an order.</p>
          <Button variant="secondary" onClick={switchOn}>
            Switch back on
          </Button>
        </div>
      )}
      {isNew && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <p className="font-semibold">New customer: not in your list yet</p>
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} autoComplete="off" />
          {placeBox.field({ label: "Place", id: "new-customer-place", maxLength: PLACE_MAX })}
          <p className="text-sm text-slate-500">Saved to your customer list with this order.</p>
        </div>
      )}

      <p className="pt-1 text-sm font-semibold">Products</p>
      <LinesEditor
        products={products}
        lines={lines}
        onChange={setLines}
        startRate={(skuId) => startRate(skuId, products, found)}
        customer={found?.customer ? { brands: found.brands ?? [], lastRates: found.last_rates } : undefined}
        hint={(l, p) => {
          const last = found?.last_rates[l.sku_id];
          const text = last ? `Their last rate: ${money(last)}` : p.default_rate ? "Default rate" : "No default rate: type the rate";
          // "Order again": say when today's rate differs from the copied order's
          const old = !l.free && from?.lines.find((x) => x.sku_id === l.sku_id)?.old_rate;
          return old && Number(old) !== Number(l.rate || NaN) ? `${text} · was ${money(old)} on ${from!.from_ref}` : text;
        }}
      />

      <label className="block pt-1">
        <span className="text-sm font-semibold">
          Note for this order <span className="font-normal text-slate-500">(optional)</span>
        </span>
        <textarea
          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 focus:border-(--brand) focus:outline-none focus:ring-2 focus:ring-(--brand-ring)"
          rows={3}
          maxLength={NOTE_MAX}
          placeholder="e.g. deliver after 4 pm, call before coming"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <span className="block text-sm text-slate-500">Can't be changed after saving. More notes can be added to the order later.</span>
      </label>

      <div className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white px-4 pt-3 pb-4">
        <div className="mx-auto max-w-3xl space-y-2">
          <ErrorText>{error}</ErrorText>
          <div className="flex items-baseline justify-between">
            <span className="text-slate-600">Total{units ? ` · ${units}` : ""}</span>
            <span className="text-2xl font-bold">{money(total)}</span>
          </div>
          {free && <p className="text-sm font-semibold text-green-800">{free}</p>}
          <Button className="w-full min-h-14 text-lg" onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save order"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** "Order O-0042 saved" with what was saved (mock-up "Order saved"). */
function SavedView({ order, onNew, ownerNotified }: { order: SavedOrder; onNew: () => void; ownerNotified: boolean }) {
  return (
    <div className="space-y-5 text-center">
      <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-green-100 text-4xl text-green-800" aria-hidden="true">
        ✓
      </div>
      <h2 className="text-2xl font-bold">Order {order.ref} saved</h2>
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-left">
        <p className="text-lg font-semibold">
          {order.customer.name}, {order.customer.place}
        </p>
        {order.lines.map((l) => (
          <div key={`${l.sku_id}:${l.free}`} className="flex justify-between gap-3">
            <span>
              {l.product} · {l.quantity.toLocaleString("en-IN")} {l.unit} {l.free ? <FreeTag /> : `× ${money(l.rate)}`}
            </span>
            <span className="shrink-0">{money(l.total)}</span>
          </div>
        ))}
        <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold">
          <span>Total</span>
          <span>{money(order.total)}</span>
        </div>
        {order.rewards.map((r) => (
          <p key={r.label} className="rounded-lg bg-violet-50 px-3 py-2 text-violet-950">
            🎁 Points reward: {r.label} × 1 free
          </p>
        ))}
        {order.note && <p className="rounded-lg bg-amber-50 px-3 py-2 whitespace-pre-line break-words text-amber-950">📝 {order.note}</p>}
      </div>
      {ownerNotified && <p className="text-sm text-slate-500">The owner has been notified.</p>}
      <div className="space-y-3">
        <Button className="w-full min-h-14 text-lg" onClick={onNew}>
          New order
        </Button>
        <a href="/" className="flex min-h-12 w-full items-center justify-center rounded-xl border border-slate-300 bg-white font-semibold text-(--brand)">
          Home
        </a>
      </div>
    </div>
  );
}
