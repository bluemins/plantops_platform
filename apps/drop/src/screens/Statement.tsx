import { useState } from "react";
import { ChevronLeft, Share2 } from "lucide-react";
import { call, type Statement } from "../api";
import { day, longDay, rupees } from "../format";
import { useLoad } from "../load";
import { shareStatement } from "../pdf";
import { outline } from "../ui";
import { t } from "../text/en";
import { Status } from "./Status";

type Range = { from: string; to: string };
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** This month (1st to today) and last month, by India date. */
export function ranges(today: string) {
  const [y, m] = today.split("-").map(Number) as [number, number];
  return {
    thisMonth: { from: `${today.slice(0, 7)}-01`, to: today },
    lastMonth: { from: ymd(new Date(Date.UTC(y, m - 2, 1))), to: ymd(new Date(Date.UTC(y, m - 1, 0))) },
  };
}

/** Elite: the statement (the same rows and running balance Sales keeps) for a month or dates, and Share as PDF (C3). */
export function StatementScreen({ token, onEnded, back, plant }: { token: string; onEnded: () => void; back: () => void; plant: string }) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const r = ranges(today);
  const [pick, setPick] = useState<"thisMonth" | "lastMonth" | "dates">("thisMonth");
  const [range, setRange] = useState<Range>(r.thisMonth);
  const [typed, setTyped] = useState<Range>(r.thisMonth);
  const chip = (id: typeof pick, label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} aria-pressed={pick === id} className={`h-11 shrink-0 rounded-full px-4 text-sm font-bold ${pick === id ? "bg-brand text-on-brand" : "bg-white text-ink shadow-sm"}`}>
      {label}
    </button>
  );
  const field = "h-12 w-full rounded-xl border border-line bg-white px-3 text-base";
  return (
    <div className="flex flex-col gap-3 px-4 pt-3">
      <button type="button" onClick={back} className="inline-flex h-11 items-center gap-1 self-start font-bold text-link">
        <ChevronLeft className="h-5 w-5" aria-hidden /> {t.statement.back}
      </button>
      <h1 className="font-display text-3xl leading-none font-extrabold">{t.statement.title}</h1>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {chip("thisMonth", t.statement.thisMonth, () => (setPick("thisMonth"), setRange(r.thisMonth)))}
        {chip("lastMonth", t.statement.lastMonth, () => (setPick("lastMonth"), setRange(r.lastMonth)))}
        {chip("dates", t.statement.pick, () => setPick("dates"))}
      </div>
      {pick === "dates" && (
        <form
          className="card grid grid-cols-2 gap-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.from && typed.to && typed.from <= typed.to && typed.to <= today) setRange(typed);
          }}
        >
          <label className="text-[13px] font-semibold text-muted">
            {t.statement.from}
            <input type="date" className={field} value={typed.from} max={today} onChange={(e) => setTyped({ ...typed, from: e.target.value })} />
          </label>
          <label className="text-[13px] font-semibold text-muted">
            {t.statement.to}
            <input type="date" className={field} value={typed.to} max={today} onChange={(e) => setTyped({ ...typed, to: e.target.value })} />
          </label>
          <button type="submit" className="col-span-2 h-11 rounded-[14px] bg-brand font-display text-[17px] font-bold text-on-brand" disabled={!typed.from || !typed.to || typed.from > typed.to}>
            {t.statement.show}
          </button>
        </form>
      )}
      <StatementData key={`${range.from}:${range.to}`} token={token} onEnded={onEnded} range={range} plant={plant} />
    </div>
  );
}

function StatementData({ token, onEnded, range, plant }: { token: string; onEnded: () => void; range: Range; plant: string }) {
  const { s, reload } = useLoad(() => call<Statement>(`/api/app/v1/statement?from=${range.from}&to=${range.to}`, { token }), onEnded);
  if (s.state !== "ready") return <Status s={s} retry={reload} />;
  return <StatementView st={s.data} plant={plant} />;
}

export function StatementView({ st, plant }: { st: Statement; plant: string }) {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const billed = st.rows.filter((r) => r.kind === "bill" || r.kind === "opening").reduce((s, r) => s + r.debit, 0);
  const paid = st.rows.filter((r) => r.kind === "payment").reduce((s, r) => s + r.credit, 0);
  return (
    <>
      <p className="text-sm text-muted">{st.shop}</p>
      <div className="card flex flex-col p-4">
        <p className="flex justify-between border-b border-well pb-2 text-sm">
          <span className="text-muted">
            {longDay(st.from)} · {t.statement.opening}
          </span>
          <span className="font-bold">{rupees(st.opening)}</span>
        </p>
        {st.rows.length === 0 && <p className="py-4 text-center text-sm text-muted">{t.statement.none}</p>}
        <ul>
          {st.rows.map((r, i) => (
            <li key={`${r.number}-${i}`} className="flex items-center justify-between gap-2 border-b border-well py-2.5 last:border-0">
              <span className="flex flex-col">
                <span className="text-[13px] text-muted">{day(r.date)}</span>
                <span className="text-[15px] font-semibold">
                  {t.statement.kinds[r.kind] ?? r.kind} {r.number}
                </span>
              </span>
              <span className="flex flex-col items-end">
                <span className={`text-[15px] font-bold ${r.credit ? "text-good" : ""}`}>{r.credit ? `−${rupees(r.credit)}` : `+${rupees(r.debit)}`}</span>
                <span className="text-[13px] text-muted">{rupees(r.balance)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="card flex flex-col gap-1 bg-soft p-4">
        <span className="text-[13px] font-semibold text-muted">{st.closing >= 0 ? t.statement.owesOn(day(st.to)) : t.statement.advanceOn(day(st.to))}</span>
        <span className="font-display text-[30px] leading-none font-extrabold">{rupees(Math.abs(st.closing))}</span>
        <span className="text-sm text-muted">{t.statement.billedPaid(rupees(billed), rupees(paid))}</span>
      </div>
      <button
        type="button"
        className={outline}
        disabled={busy}
        onClick={async () => {
          setFailed(false);
          setBusy(true);
          try {
            await shareStatement(st, plant);
          } catch (e) {
            // the shop closing the share sheet is not a failure
            if (!/cancel/i.test(String((e as Error)?.message ?? e))) setFailed(true);
          }
          setBusy(false);
        }}
      >
        <Share2 className="h-5 w-5" aria-hidden /> {t.statement.share}
      </button>
      {failed && <p className="text-center text-sm text-red-800">{t.statement.shareFailed}</p>}
      <p className="pb-6 text-center text-[13px] text-muted">{t.statement.shareNote}</p>
    </>
  );
}
