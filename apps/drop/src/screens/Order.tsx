import { useState } from "react";
import { CircleCheck, ChevronLeft, MessageCircle, Minus, Phone, Plus, Truck } from "lucide-react";
import { call, type Look, type OrderForm, type OrderSent, type WantedHalf } from "../api";
import { day, num, requestKey, telLink, waLink, wantedText, weekDay } from "../format";
import { useLoad } from "../load";
import { outline, smallGrey, solid } from "../ui";
import { t } from "../text/en";
import { Status } from "./Status";

type Support = Look["support"];

/**
 * 0.7: order from the app (Elite and Standard). Products and boxes only, never a price; a day + morning / afternoon /
 * any time. Sales saves it like a staff order (one pending order per shop, the same key twice = the same order).
 */
export function OrderScreen({ token, onEnded, back, again, support }: { token: string; onEnded: () => void; back: () => void; again: boolean; support: Support }) {
  const { s, reload } = useLoad(() => call<OrderForm>("/api/app/v1/order-form", { token }), onEnded);
  const [sent, setSent] = useState<OrderSent | null>(null);
  const top = (
    <button type="button" onClick={back} className="inline-flex h-11 items-center gap-1 self-start font-bold text-link">
      <ChevronLeft className="h-5 w-5" aria-hidden /> {t.order.back}
    </button>
  );
  if (sent) return <SentView sent={sent} back={back} />;
  if (s.state !== "ready") return <div className="flex flex-col px-4 pt-3">{top}<Status s={s} retry={reload} /></div>;
  if (s.data.pending) return <PendingView form={s.data} top={top} support={support} />;
  return (
    <OrderView
      form={s.data}
      again={again}
      top={top}
      send={async (body) => {
        const r = await call<OrderSent>("/api/app/v1/orders", { token, body });
        if (r.ok) return void setSent(r.data);
        if (r.status === 401) return void onEnded();
        if (r.code === "order_pending" || r.code === "not_offered") void reload();
        return r.code === "offline" ? t.common.offlineText : r.message || t.common.error;
      }}
    />
  );
}

export type OrderBody = { request_key: string; lines: { sku_id: string; quantity: number }[]; wanted_date: string; wanted_half: WantedHalf; note?: string };

export function OrderView({ form, again, top, send }: { form: OrderForm; again: boolean; top?: React.ReactNode; send: (b: OrderBody) => Promise<string | undefined> }) {
  const [qty, setQty] = useState<Record<string, number>>(() => {
    if (!again || !form.last) return {};
    const ids = new Set(form.products.map((p) => p.sku_id));
    return Object.fromEntries(Object.entries(form.last.boxes).filter(([id, n]) => ids.has(id) && n > 0).map(([id, n]) => [id, Math.min(n, form.max_qty)]));
  });
  const [date, setDate] = useState(form.days[0]?.date ?? "");
  const [half, setHalf] = useState<WantedHalf>("any");
  const [note, setNote] = useState("");
  const [key] = useState(requestKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (id: string, n: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(form.max_qty, Math.floor(n) || 0)) }));
  const total = Object.values(qty).reduce((a, b) => a + b, 0);
  const brands = [...new Set(form.products.map((p) => p.brand))];
  // 0.8: the server adds the free boxes; shown here as they will be counted (per product, per full step)
  const schemeOf = new Map((form.schemes ?? []).map((x) => [x.sku_id, x]));
  const chip = (on: boolean) => `h-11 shrink-0 rounded-full px-4 text-sm font-bold ${on ? "bg-brand text-on-brand" : "bg-white text-ink shadow-sm"}`;

  const submit = async () => {
    if (total === 0) return setError(t.order.nothing);
    if (!date) return setError(t.order.pickDay);
    setBusy(true);
    setError(null);
    const lines = form.products.filter((p) => (qty[p.sku_id] ?? 0) > 0).map((p) => ({ sku_id: p.sku_id, quantity: qty[p.sku_id]! }));
    const err = await send({ request_key: key, lines, wanted_date: date, wanted_half: half, ...(note.trim() ? { note: note.trim() } : {}) });
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <div className="flex flex-col gap-3 px-4 pt-3 pb-6">
      {top}
      <h1 className="font-display text-3xl font-extrabold">{t.order.title}</h1>
      {form.products.length === 0 ? (
        <p className="card p-5 text-center text-sm text-muted">{t.order.noProducts}</p>
      ) : (
        <>
          {form.last && (
            <button type="button" className={`${smallGrey} h-11 self-start px-4 text-[15px]`} onClick={() => setQty(Object.fromEntries(Object.entries(form.last!.boxes).map(([id, n]) => [id, Math.min(n, form.max_qty)])))}>
              {t.order.again(day(form.last.date))}
            </button>
          )}
          <h2 className="mt-1 font-display text-xl font-bold">{t.order.products}</h2>
          {brands.map((b) => (
            <div key={b} className="card flex flex-col p-3">
              {brands.length > 1 && <p className="px-1 pb-1 text-[13px] font-bold text-muted">{b}</p>}
              {form.products
                .filter((p) => p.brand === b)
                .map((p) => {
                  const n = qty[p.sku_id] ?? 0;
                  const sc = schemeOf.get(p.sku_id);
                  const free = sc ? Math.floor(n / sc.every) * sc.free : 0;
                  return (
                    <div key={p.sku_id} className="flex items-center gap-2 border-b border-well py-2 last:border-0">
                      <span className="flex flex-1 flex-col">
                        <span className="text-[15px] font-semibold">{p.name}</span>
                        <span className="text-[13px] text-muted">{p.pack}</span>
                        {sc && (
                          <span className="text-[13px] font-bold text-good">
                            {t.order.schemeHint(sc.every, sc.free)}
                            {free > 0 ? ` · ${t.order.freeNow(free)}` : ""}
                          </span>
                        )}
                      </span>
                      <button type="button" aria-label={t.order.less(p.name)} disabled={n === 0} onClick={() => set(p.sku_id, n - 1)} className="flex h-11 w-11 items-center justify-center rounded-full bg-well disabled:opacity-40">
                        <Minus className="h-5 w-5" aria-hidden />
                      </button>
                      <input
                        aria-label={p.name}
                        inputMode="numeric"
                        value={n === 0 ? "" : String(n)}
                        placeholder="0"
                        onChange={(e) => set(p.sku_id, Number(e.target.value.replace(/\D/g, "")))}
                        className="h-11 w-14 rounded-xl border border-line bg-white text-center font-display text-lg font-bold"
                      />
                      <button type="button" aria-label={t.order.more(p.name)} disabled={n >= form.max_qty} onClick={() => set(p.sku_id, n + 1)} className="flex h-11 w-11 items-center justify-center rounded-full bg-soft text-link disabled:opacity-40">
                        <Plus className="h-5 w-5" aria-hidden />
                      </button>
                    </div>
                  );
                })}
            </div>
          ))}

          <h2 className="mt-1 font-display text-xl font-bold">{t.order.when}</h2>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {form.days.map((d) => (
              <button key={d.date} type="button" aria-pressed={date === d.date} onClick={() => setDate(d.date)} className={chip(date === d.date)}>
                {d.tomorrow ? t.order.tomorrow : weekDay(d.date)}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            {form.halves.map((h) => (
              <button key={h} type="button" aria-pressed={half === h} onClick={() => setHalf(h)} className={chip(half === h)}>
                {t.order.halves[h]}
              </button>
            ))}
          </div>
          {!form.days[0]?.tomorrow && <p className="text-[13px] text-muted">{t.order.cutoff(form.cutoff)}</p>}

          <label className="mt-1 flex flex-col gap-1.5">
            <span className="text-sm font-semibold">{t.order.note}</span>
            <input value={note} maxLength={200} placeholder={t.order.notePlaceholder} onChange={(e) => setNote(e.target.value)} className="h-12 rounded-xl border border-line bg-white px-3 text-base" />
          </label>

          <p className="mt-1 text-center font-display text-lg font-bold">{t.order.total(num(total))}</p>
          {error && (
            <p role="alert" className="text-center text-sm font-semibold text-red-700">
              {error}
            </p>
          )}
          <button type="button" className={solid} disabled={busy || total === 0} onClick={submit}>
            <Truck className="h-5 w-5" aria-hidden /> {busy ? t.order.sending : t.order.send}
          </button>
          <p className="text-center text-[13px] text-muted">{t.order.priceNote}</p>
        </>
      )}
    </div>
  );
}

function Lines({ lines }: { lines: OrderSent["lines"] }) {
  return (
    <ul className="w-full">
      {lines.map((l) => (
        <li key={l.product} className="flex justify-between border-b border-well py-2 text-[15px] last:border-0">
          <span className="font-semibold">{l.product}</span>
          <span className="font-display font-bold">
            {num(l.qty)} {l.unit}
            {(l.free ?? 0) > 0 && <span className="ml-1.5 rounded-full bg-good-soft px-2 text-xs font-bold text-good">{t.home.free(l.free!)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function PendingView({ form, top, support }: { form: OrderForm; top?: React.ReactNode; support: Support }) {
  const p = form.pending!;
  const when = wantedText(p.wanted_date, p.wanted_half);
  return (
    <div className="flex flex-col gap-3 px-4 pt-3 pb-6">
      {top}
      <div className="card flex flex-col gap-2 p-5">
        <h1 className="font-display text-2xl font-bold">{t.order.pendingTitle}</h1>
        <p className="text-sm text-muted">{t.order.pendingText(p.ref)}</p>
        {when && <p className="text-sm font-semibold">{t.order.wants(when)}</p>}
        <Lines lines={p.lines} />
      </div>
      {support && (
        <div className="grid grid-cols-2 gap-3">
          <a href={telLink(support.phone)} className={outline}>
            <Phone className="h-5 w-5" aria-hidden /> {t.order.call}
          </a>
          <a href={waLink(support.phone)} className={solid}>
            <MessageCircle className="h-5 w-5" aria-hidden /> {t.order.whatsapp}
          </a>
        </div>
      )}
    </div>
  );
}

export function SentView({ sent, back }: { sent: OrderSent; back: () => void }) {
  return (
    <div className="flex flex-col gap-3 px-4 pt-6 pb-6">
      <div className="card flex flex-col items-center gap-2 p-5 text-center">
        <CircleCheck className="h-14 w-14 text-good" aria-hidden />
        <h1 className="font-display text-2xl font-bold">{t.order.sentTitle}</h1>
        <p className="text-sm text-muted">{sent.created ? t.order.sentText(sent.ref) : t.order.sentAgain(sent.ref)}</p>
        <p className="text-sm font-semibold">{t.order.wants(wantedText(sent.wanted_date, sent.wanted_half) ?? "")}</p>
        <Lines lines={sent.lines} />
      </div>
      <button type="button" className={solid} onClick={back}>
        {t.order.home}
      </button>
    </div>
  );
}
