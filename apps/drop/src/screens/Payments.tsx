import { ChevronRight } from "lucide-react";
import { call, type Payments } from "../api";
import { WavingDrop } from "../art";
import { day, rupees } from "../format";
import { useLoad } from "../load";
import { BrandHeader } from "../ui";
import { t } from "../text/en";
import { Status } from "./Status";

/** Elite: every payment of the last 12 months and the bills each one paid (C3). Never the payment's reference. */
export function PaymentsScreen({ token, onEnded, goStatement }: { token: string; onEnded: () => void; goStatement: () => void }) {
  const { s, reload } = useLoad(() => call<Payments>("/api/app/v1/payments", { token }), onEnded);
  if (s.state !== "ready") return <Status s={s} retry={reload} />;
  return <PaymentsView data={s.data} goStatement={goStatement} />;
}

export function PaymentsView({ data, goStatement, today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()) }: { data: Payments; goStatement: () => void; today?: string }) {
  const thisMonth = data.payments.filter((p) => p.date.slice(0, 7) === today.slice(0, 7)).reduce((s, p) => s + p.amount, 0);
  return (
    <>
      <BrandHeader className="h-[170px]" art={<WavingDrop className="absolute top-3 right-3 h-[92px] w-[82px]" />}>
        <div className="max-w-[230px] px-5 pt-4">
          <h1 className="font-display text-4xl leading-none font-extrabold">{t.payments.title}</h1>
          <p className="mt-1.5 text-[15px] leading-snug opacity-90">{t.payments.tagline}</p>
        </div>
      </BrandHeader>
      <div className="relative -mt-8 flex flex-col gap-3 px-4">
        <div className="card card-lift flex items-center justify-between gap-3 p-4">
          <span className="flex flex-col">
            <span className="text-[13px] font-semibold text-muted">{t.payments.thisMonth}</span>
            <span className="font-display text-[28px] leading-tight font-extrabold">{rupees(thisMonth)}</span>
          </span>
          <button type="button" onClick={goStatement} className="inline-flex h-11 items-center gap-1 rounded-full bg-soft px-4 font-bold text-link">
            {t.home.statement} <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
        {data.payments.length === 0 && <p className="card p-5 text-center text-sm text-muted">{t.payments.none}</p>}
        {data.payments.map((p) => (
          <div key={p.number} className="card flex flex-col gap-2 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm text-muted">
                {day(p.date)} · {p.number}
                {p.mode ? ` · ${p.mode}` : ""}
              </span>
              <span className="font-display text-xl font-extrabold">{rupees(p.amount)}</span>
            </div>
            {(p.bills.length > 0 || p.advance > 0) && (
              <div className="border-t border-well pt-2 text-sm">
                {p.bills.length > 0 && <p className="mb-1 text-[13px] font-semibold text-muted">{t.payments.paidFor}</p>}
                <ul className="flex flex-col gap-1">
                  {p.bills.map((b) => (
                    <li key={b.number} className="flex justify-between">
                      <span>{b.number}</span>
                      <span className="font-semibold">{rupees(b.amount)}</span>
                    </li>
                  ))}
                </ul>
                {p.advance > 0 && <p className="mt-1 text-muted">{t.payments.advance(rupees(p.advance))}</p>}
              </div>
            )}
          </div>
        ))}
        <p className="px-1 pb-6 text-center text-[13px] text-muted">{t.payments.foot}</p>
      </div>
    </>
  );
}
