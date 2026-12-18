import { useState } from "react";
import { call, type Deliveries } from "../api";
import { ProductIcon, WavingDrop, kindOf } from "../art";
import { day, month, num, rupees } from "../format";
import { useLoad } from "../load";
import { BrandHeader } from "../ui";
import { t } from "../text/en";
import { Status } from "./Status";

type Filter = "last3" | "all" | "unpaid";

/** Elite: every delivery of the last 12 months with its bill and what is still due (C3). */
export type Delivery = Deliveries["deliveries"][number];

export function DeliveriesScreen({ token, onEnded, report }: { token: string; onEnded: () => void; report?: (d: Delivery) => void }) {
  const { s, reload } = useLoad(() => call<Deliveries>("/api/app/v1/deliveries", { token }), onEnded);
  if (s.state !== "ready") return <Status s={s} retry={reload} />;
  return <DeliveriesView data={s.data} report={report} />;
}

const RETURN_PILL: Record<string, string> = { waiting: "bg-amber-100 text-amber-900", to_replace: "bg-soft text-link", replaced: "bg-good-soft text-good", declined: "bg-well text-ink" };

/** The YYYY-MM-DD three months before `today`. */
const threeMonthsBack = (today: string) => {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const back = new Date(Date.UTC(y, m - 4, Math.min(d, 28)));
  return back.toISOString().slice(0, 10);
};

const PILL: Record<string, string> = { paid: "bg-good-soft text-good", part_paid: "bg-amber-100 text-amber-900", not_paid: "bg-red-50 text-red-800" };

export function DeliveriesView({ data, report, today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()) }: { data: Deliveries; report?: (d: Delivery) => void; today?: string }) {
  const [filter, setFilter] = useState<Filter>("last3");
  const shown = data.deliveries.filter((d) => (filter === "last3" ? d.date >= threeMonthsBack(today) : filter === "unpaid" ? !d.bill || d.bill.state !== "paid" : true));
  const months = new Map<string, typeof shown>();
  for (const d of shown) months.set(d.date.slice(0, 7), [...(months.get(d.date.slice(0, 7)) ?? []), d]);
  const chip = (f: Filter, label: string) => (
    <button type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={`h-11 shrink-0 rounded-full px-4 text-sm font-bold ${filter === f ? "bg-brand text-on-brand" : "bg-white text-ink shadow-sm"}`}>
      {label}
    </button>
  );
  return (
    <>
      <BrandHeader className="h-[170px]" art={<WavingDrop className="absolute top-3 right-3 h-[92px] w-[82px]" />}>
        <div className="max-w-[230px] px-5 pt-4">
          <h1 className="font-display text-4xl leading-none font-extrabold">{t.deliveries.title}</h1>
          <p className="mt-1.5 text-[15px] leading-snug opacity-90">{t.deliveries.tagline}</p>
        </div>
      </BrandHeader>
      <div className="relative -mt-8 flex gap-2 overflow-x-auto px-4 pb-1">
        {chip("last3", t.deliveries.last3)}
        {chip("all", t.deliveries.all)}
        {chip("unpaid", t.deliveries.unpaid)}
      </div>
      {shown.length === 0 && <p className="card mx-4 mt-4 p-5 text-center text-sm text-muted">{t.deliveries.none}</p>}
      {[...months].map(([ym, list]) => (
        <section key={ym} className="mt-4">
          <h2 className="mx-5 mb-2 flex items-baseline justify-between font-display text-lg font-bold">
            {month(ym)}
            <span className="font-sans text-[13px] font-semibold text-muted">{t.deliveries.monthLine(list.length, num(list.reduce((s, d) => s + d.lines.reduce((x, l) => x + l.qty, 0), 0)))}</span>
          </h2>
          <div className="flex flex-col gap-3 px-4">
            {list.map((d, i) => (
              <div key={`${d.date}-${i}`} className="card flex flex-col gap-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-lg font-bold">{day(d.date)}</span>
                  {d.bill && (
                    <span className={`rounded-full px-2.5 py-1 text-[13px] font-bold ${PILL[d.bill.state]}`}>
                      {t.deliveries.states[d.bill.state]}
                      {d.bill.state === "part_paid" ? ` · ${t.deliveries.left(rupees(d.bill.due))}` : ""}
                    </span>
                  )}
                </div>
                <ul>
                  {d.lines.map((l) => (
                    <li key={l.product} className="flex items-center gap-3 py-1.5">
                      <ProductIcon kind={kindOf(l.size, l.unit)} />
                      <span className="flex-1 text-[15px] font-semibold">{l.product}</span>
                      <span className="text-right font-display text-base font-bold">
                        {num(l.qty)} {l.unit}
                        {l.free > 0 && <span className="ml-1.5 rounded-full bg-good-soft px-2 text-xs font-bold text-good">{t.home.free(l.free)}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="flex items-baseline justify-between border-t border-well pt-2 text-sm">
                  {d.bill ? (
                    <>
                      <span className="text-muted">
                        {t.deliveries.bill(d.bill.number)}
                        {d.bill.due_date && d.bill.state !== "paid" ? ` · ${t.deliveries.due(day(d.bill.due_date))}` : ""}
                      </span>
                      <span className="font-display text-base font-bold">{rupees(d.bill.total)}</span>
                    </>
                  ) : (
                    <span className="text-muted">{t.deliveries.noBill}</span>
                  )}
                </p>
                {(d.returns ?? []).map((x) => (
                  <p key={x.ref} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>{t.returns.line(x.ref, x.boxes, x.product)}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[13px] font-bold ${RETURN_PILL[x.state]}`}>
                      {t.returns.states[x.state]}
                      {x.state === "declined" && x.text ? `: ${x.text}` : ""}
                    </span>
                  </p>
                ))}
                {report && d.can_report && d.ref && d.lines.some((l) => l.sku_id && l.qty > 0 && !(d.returns ?? []).some((x) => x.sku_id === l.sku_id)) && (
                  <button type="button" onClick={() => report(d)} className="min-h-11 self-start font-bold text-link">
                    {t.returns.report} ›
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      <div className="h-6" />
    </>
  );
}
