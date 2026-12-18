"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import { BUSINESS_TYPES, BUSINESS_WORD, type BusinessType } from "@/lib/business-type";

const input = "h-11 w-full rounded-xl border border-slate-300 px-3";

/** Owner: a new scheme for one product, on customer-app orders of Standard shops. */
export function SchemeForm({ products, today }: { products: { id: string; name: string }[]; today: string }) {
  const router = useRouter();
  const [sku, setSku] = useState(products[0]?.id ?? "");
  const [every, setEvery] = useState("12");
  const [free, setFree] = useState("1");
  const [from, setFrom] = useState(today);
  const [till, setTill] = useState("");
  const [types, setTypes] = useState<BusinessType[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const e = Number(every);
  const f = Number(free);
  const ok = sku && e >= 1 && e <= 200 && f >= 1 && f <= 50 && from && till && till >= from && types.length > 0;

  async function save() {
    setBusy(true);
    setError(undefined);
    const r = await api("/api/schemes", { body: { sku_id: sku, every: e, free: f, starts_on: from, ends_on: till, customer_types: types } }).catch(() => null);
    setBusy(false);
    if (!r) return setError("Not saved: no connection. Check the internet and try again.");
    if (!r.ok) return setError(r.error);
    setTill("");
    setTypes([]);
    router.refresh();
  }

  return (
    <section aria-label="New scheme" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <p className="font-semibold">New scheme</p>
      <label className="block text-sm text-slate-700">
        Product
        <select className={input} value={sku} onChange={(x) => setSku(x.target.value)}>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend className="text-sm text-slate-700">For which customers (tick one or more)</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {BUSINESS_TYPES.map((t) => {
            const on = types.includes(t);
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                onClick={() => setTypes(on ? types.filter((x) => x !== t) : [...types, t])}
                className={`h-10 rounded-full border px-4 text-sm ${on ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-contrast)]" : "border-slate-300 bg-white"}`}
              >
                {on ? "✓ " : ""}
                {BUSINESS_WORD[t]}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm text-slate-700">
          Every … boxes
          <input inputMode="numeric" className={input} value={every} onChange={(x) => setEvery(x.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="text-sm text-slate-700">
          … free
          <input inputMode="numeric" className={input} value={free} onChange={(x) => setFree(x.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="text-sm text-slate-700">
          From
          <input type="date" className={input} value={from} onChange={(x) => setFrom(x.target.value)} />
        </label>
        <label className="text-sm text-slate-700">
          Last day
          <input type="date" className={input} value={till} min={from} onChange={(x) => setTill(x.target.value)} />
        </label>
      </div>
      {ok && (
        <p className="text-sm text-slate-600">
          A {types.map((t) => BUSINESS_WORD[t].toLowerCase()).join(" / ")} ordering {e * 2} boxes in the app gets {f * 2} free.
        </p>
      )}
      <Button disabled={busy || !ok} onClick={save}>
        Start scheme
      </Button>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

export function EndScheme({ id, product }: { id: string; product: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function end() {
    if (!confirm(`End the ${product} scheme now? Orders already saved keep their free boxes.`)) return;
    setBusy(true);
    const r = await api(`/api/schemes/${id}/end`, { body: {} }).catch(() => null);
    setBusy(false);
    if (!r || !r.ok) return setError(r ? r.error : "No connection");
    router.refresh();
  }
  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={end}>
        End now
      </Button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
