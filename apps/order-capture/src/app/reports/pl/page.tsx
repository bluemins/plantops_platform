import { redirect } from "next/navigation";
import type { PlRow } from "@/lib/pl";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { istToday } from "@/server/ledger";
import { profitAndLoss, readPlParams } from "@/server/pl";
import { requirePageUser } from "@/server/session";
import { BooksNav, longDay, monthLabel } from "../../books/parts";
import { Header } from "../../header";
import { PrintButton } from "../../ledger-forms";
import { BackLink } from "../../parts";

const cell = (v: bigint | null) => (v === null ? null : v < 0n ? `−${money(-v)}` : money(v));

/** Reports → Business Overview → Profit & Loss (Books F1). Owner; PlantOps support reads. */
export default async function ProfitAndLossPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePageUser("/reports/pl");
  if (!can(user, "books_view")) redirect("/");
  const sp = await searchParams;
  const today = istToday();
  const p = readPlParams(sp, today);
  const [plant, r] = await Promise.all([kit.branding(user.tenantId), profitAndLoss(user, p)]);
  const q = (over: Record<string, string>) => `/reports/pl?${new URLSearchParams({ period: p.period, month: p.month, ...over }).toString()}`;
  const chip = (on: boolean) => `flex min-h-10 items-center rounded-xl border px-3 text-sm ${on ? "border-(--brand) bg-(--brand) font-semibold text-(--brand-contrast)" : "border-slate-300 bg-white"}`;
  const csvHref = `/api/reports/pl?${new URLSearchParams({ period: p.period, month: p.month, from: p.from, to: p.to }).toString()}`;
  const pl = r.pl;

  const Row = ({ row, label, strong, muted, pct }: { row: PlRow; label?: string; strong?: boolean; muted?: boolean; pct?: (number | null)[] }) => (
    <tr className={`${strong ? "bg-slate-50 font-bold" : ""} ${muted ? "text-slate-500" : ""}`}>
      <th scope="row" className="sticky left-0 bg-inherit py-2 pr-3 text-left font-[inherit]">{label ?? row.label}</th>
      {row.values.map((v, i) => (
        <td key={i} className={`py-2 pl-3 text-right whitespace-nowrap ${v !== null && v < 0n ? "text-red-700" : ""}`}>
          {cell(v) ?? <span className="text-xs font-normal text-amber-800">{row.id === "salary" ? (pl?.trust.salary === "off" ? "not in PlantOps" : "not paid yet") : row.id === "opening_stock" || row.id === "closing_stock" ? "not counted" : "blank"}</span>}
          {pct?.[i] != null && <span className="ml-1 text-xs font-normal text-slate-500">{pct[i]}%</span>}
        </td>
      ))}
      <td className={`py-2 pl-3 text-right whitespace-nowrap ${row.total !== null && row.total < 0n ? "text-red-700" : ""}`}>{cell(row.total) ?? <span className="text-xs font-normal text-slate-500">—</span>}</td>
    </tr>
  );
  const Head = ({ text, cols }: { text: string; cols: number }) => (
    <tr><td colSpan={cols} className="pt-4 pb-1 text-xs font-bold tracking-wide text-slate-500 uppercase">{text}</td></tr>
  );
  const notes: string[] = [];
  if (pl) {
    if (pl.trust.salary === "unreachable") notes.push("Attendance didn't answer just now, so salary is blank. Open the page again in a minute.");
    if (pl.trust.salary === "off") notes.push("Attendance isn't switched on for your plant, so salary is not in this Profit & Loss: the profit is too high by your salary.");
    if (pl.trust.salary === "in" && pl.trust.salaryMissing.length)
      notes.push(`Salary not marked paid in Attendance for ${pl.trust.salaryMissing.map((m) => monthLabel(m)).join(", ")}: that month's profit is blank, not ₹0.`);
    if (pl.trust.unsorted > 0n) notes.push(`${pl.trust.unsortedNames.length} cost${pl.trust.unsortedNames.length === 1 ? "" : "s"} not sorted yet (${money(pl.trust.unsorted)}), shown under "Not sorted yet". Sort them on Books → Sort your costs.`);
    if (pl.trust.noPower.length) notes.push(`No Power cost for ${pl.trust.noPower.map((m) => monthLabel(m)).join(", ")}: is an electricity bill missing? Add it on Books.`);
    if (pl.trust.guessedLines) notes.push(`${pl.trust.guessedLines} Zoho purchase line${pl.trust.guessedLines === 1 ? "" : "s"} without an item counted by the name's guess.`);
    if (r.stock.state === "off") notes.push("Floor Stock isn't switched on: cost of goods = what you bought, not what you used.");
    else if (r.stock.state === "unreachable") notes.push("Floor Stock didn't answer just now: cost of goods = what you bought. Open the page again in a minute.");
    else if (pl.trust.stockNotKnown.length)
      notes.push(
        `Stock not known at both ends of ${pl.trust.stockNotKnown.map((m) => monthLabel(m)).join(", ")} (no count within 6 days of the month's start or end, or no opening stock typed): cost of goods there = what you bought, not what you used.`,
      );
    if (r.stock.unpriced.length) notes.push(`Counted items without a price are not in the stock value: ${r.stock.unpriced.slice(0, 8).join(", ")}${r.stock.unpriced.length > 8 ? "…" : ""}. Set them on Books → Stock prices.`);
    notes.push("Depreciation, loan interest and income tax come with Assets and Loans (F4, F5).");
  }
  const cols = (pl?.columns.length ?? 0) + 2;

  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <BackLink href="/reports?section=business">← Reports</BackLink>
      <BooksNav current="pl" />
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-xl font-bold">Profit &amp; Loss</h1>
          <span className="flex gap-2 print:hidden">
            {pl && <a href={csvHref} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">CSV</a>}
            {pl && <PrintButton />}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <a href={q({ period: "month", month: today.slice(0, 7) })} className={chip(p.period === "month")}>Month</a>
          <a href={q({ period: "quarter" })} className={chip(p.period === "quarter")}>Quarter</a>
          <a href={q({ period: "fy" })} className={chip(p.period === "fy")}>Financial year</a>
          <form method="get" action="/reports/pl" className="flex flex-wrap items-center gap-1.5">
            <input type="hidden" name="period" value="custom" />
            <label className="sr-only" htmlFor="pl-from">From</label>
            <input id="pl-from" type="date" name="from" defaultValue={p.from} max={today} className="min-h-10 rounded-xl border border-slate-300 px-2 text-sm" />
            <label className="sr-only" htmlFor="pl-to">To</label>
            <input id="pl-to" type="date" name="to" defaultValue={p.to} max={today} className="min-h-10 rounded-xl border border-slate-300 px-2 text-sm" />
            <button className={chip(p.period === "custom")}>Show</button>
          </form>
          {p.period === "month" && (
            <form method="get" action="/reports/pl" className="flex items-center gap-1.5">
              <input type="hidden" name="period" value="month" />
              <label className="sr-only" htmlFor="pl-month">Month</label>
              <input id="pl-month" type="month" name="month" defaultValue={p.month} max={today.slice(0, 7)} className="min-h-10 rounded-xl border border-slate-300 px-2 text-sm" />
              <button className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold">Show month</button>
            </form>
          )}
        </div>
        <p className="text-sm text-slate-600">
          {longDay(r.from)} to {longDay(r.to)}. Amounts before GST. A management report, not your CA&apos;s accounts.
          {r.clipped && r.start && ` Your books start on ${longDay(r.start)}, so nothing before it is counted.`}
        </p>
      </section>

      {!r.start ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Set the date your books start first, on <a href="/books" className="font-semibold underline">Books</a>.
        </p>
      ) : !pl ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">This period is before your books start ({longDay(r.start)}).</p>
      ) : (
        <>
          <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <h2 className="font-bold text-amber-900">Before you trust this</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-amber-900">
              {notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="overflow-x-auto">
              <table className="w-full min-w-max text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <th className="sticky left-0 bg-white py-2 text-left"><span className="sr-only">Line</span></th>
                    {pl.columns.map((c) => <th key={c.key} className="py-2 pl-3 text-right">{c.label}</th>)}
                    <th className="py-2 pl-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <Row row={pl.sales} label="Sales (after discounts)" strong />
                  <Head text="Cost of goods" cols={cols} />
                  {pl.trust.stockUsed.length > 0 && <Row row={pl.openingStock} label="Opening stock" />}
                  {pl.cogs.map((x) => <Row key={x.id} row={x} label={pl.trust.stockUsed.length ? `+ ${x.label} bought` : undefined} />)}
                  {pl.trust.stockUsed.length > 0 && <Row row={{ ...pl.closingStock, values: pl.closingStock.values.map((v) => (v === null ? null : -v)), total: pl.closingStock.total === null ? null : -pl.closingStock.total }} label="− Closing stock" />}
                  <Row row={pl.cogsTotal} label={pl.trust.stockUsed.length ? "Cost of goods (used)" : "Cost of goods"} />
                  <Row row={pl.gross} strong pct={pl.grossPct} />
                  <Head text="Running costs" cols={cols} />
                  {pl.running.filter((x) => x.id === "salary" || x.total !== 0n).map((x) => <Row key={x.id} row={x} />)}
                  <Row row={pl.runningTotal} label="Running costs total" strong />
                  <Row row={pl.profit} strong />
                  <tr><th scope="row" className="py-2 text-left font-normal text-slate-500">Depreciation</th><td colSpan={cols - 1} className="py-2 text-right text-slate-500">from Assets (F4)</td></tr>
                  <tr><th scope="row" className="py-2 text-left font-normal text-slate-500">Loan interest</th><td colSpan={cols - 1} className="py-2 text-right text-slate-500">from Loans (F5)</td></tr>
                  <tr><th scope="row" className="py-2 text-left font-normal text-slate-500">Income tax</th><td colSpan={cols - 1} className="py-2 text-right text-slate-500">from F5</td></tr>
                  <Head text="Money out that is not a cost" cols={cols} />
                  {pl.notCost.map((x) => <Row key={x.id} row={x} muted />)}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Sales: bills and van cash sales. Cost of goods and running costs: purchase bills, the cash book, van reports and Books → Other expenses, by the group set on Sort your costs. Salary: Attendance&apos;s paid months. Bad debts: dues written off.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
