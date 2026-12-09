import { Fragment } from "react";
import { redirect } from "next/navigation";
import { rupees } from "@/lib/ledger";
import { money } from "@/lib/money";
import { STOCK_GROUP_LABEL, STOCK_GROUPS } from "@/lib/stock-value";
import { can } from "@/server/access";
import { waitingCount } from "@/server/calls-tab";
import { kit } from "@/server/kit";
import { istToday } from "@/server/ledger";
import { requirePageUser } from "@/server/session";
import { stockValuePage } from "@/server/stock";
import { Header } from "../../../header";
import { SectionTabs } from "../../../parts";
import { BooksNav, longDay } from "../../parts";
import { OpeningStockForm } from "../stock-forms";

const card = "space-y-3 rounded-2xl border border-slate-200 bg-white p-4";
const lastMonthEnd = (today: string) => new Date(Date.parse(`${today.slice(0, 7)}-01T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const num = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

/** Books → Stock value (F2): quantity × price from a count, by group; the opening stock on the books' start date. */
export default async function StockValuePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePageUser("/books/stock/value");
  if (!can(user, "books_view")) redirect("/");
  const sp = await searchParams;
  const today = istToday();
  const [plant, v, waiting] = await Promise.all([kit.branding(user.tenantId), stockValuePage(user, sp.d ?? today, today), waitingCount(user)]);
  const edit = can(user, "books_edit");
  const lme = lastMonthEnd(today);
  const chip = (on: boolean) => `flex min-h-10 items-center rounded-xl border px-3 text-sm ${on ? "border-(--brand) bg-(--brand) font-semibold text-(--brand-contrast)" : "border-slate-300 bg-white"}`;

  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <SectionTabs leads={can(user, "leads_view")} books current="books" waiting={waiting} bills={can(user, "ledger_view")} purchases={can(user, "purchases_view")} cash={can(user, "cash_view")} calls={can(user, "calls_view")} />
      <BooksNav current="value" />
      <section className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-xl font-bold">Stock value</h1>
          {v.value && <a href={`/api/books/stock/csv?d=${v.day}`} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">CSV</a>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href="/books/stock/value" className={chip(v.day === today)}>Today</a>
          <a href={`/books/stock/value?d=${lme}`} className={chip(v.day === lme)}>{longDay(lme)}</a>
          <form method="get" action="/books/stock/value" className="flex items-center gap-1.5">
            <label className="sr-only" htmlFor="sv-day">Date</label>
            <input id="sv-day" type="date" name="d" defaultValue={v.day} max={today} className="min-h-10 rounded-xl border border-slate-300 px-2 text-sm" />
            <button className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold">Show</button>
          </form>
        </div>
        {v.value && (
          <p className="text-sm text-slate-600">
            {v.value.counted_on ? (
              <>Quantity × price, from the count of <b>{longDay(v.value.counted_on)}</b>{v.value.counted_on !== v.day ? ` (the last count on or before ${longDay(v.day)})` : ""}. Items with no price are left out and listed below.</>
            ) : (
              "No Floor Stock count on or before this date."
            )}
          </p>
        )}
      </section>

      {v.state !== "in" ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {v.state === "off" ? "Floor Stock isn't switched on for your plant." : "Floor Stock didn't answer just now. Open the page again in a minute."}
        </p>
      ) : (
        v.value && v.value.rows.length > 0 && (
          <section className={card}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-max text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <th className="py-2 text-left">Item</th>
                    <th className="py-2 pl-3 text-right">Counted</th>
                    <th className="py-2 pl-3 text-right">Price</th>
                    <th className="py-2 pl-3 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {STOCK_GROUPS.filter((g) => v.value!.rows.some((r) => r.group === g && r.value !== null)).map((g) => (
                    <Fragment key={g}>
                      <tr className="bg-slate-50 font-bold">
                        <td colSpan={3} className="py-2">{STOCK_GROUP_LABEL[g]}</td>
                        <td className="py-2 pl-3 text-right">{money(rupees(v.value!.totals[g]))}</td>
                      </tr>
                      {v.value!.rows.filter((r) => r.group === g && r.value !== null).map((r) => (
                        <tr key={r.item_id}>
                          <td className="py-2">{r.name}</td>
                          <td className="py-2 pl-3 text-right">{num(r.qty)} {r.unit}{r.second ? ` + ${num(r.second)}` : ""}</td>
                          <td className="py-2 pl-3 text-right">₹{num(r.per_unit!)}</td>
                          <td className="py-2 pl-3 text-right">{money(rupees(r.value!))}</td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan={3} className="py-2">Total stock value</td>
                    <td className="py-2 pl-3 text-right">{money(rupees(v.value.total))}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {v.value.unpriced.length > 0 && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Not valued (no price): {v.value.unpriced.map((r) => `${r.name} (${num(r.qty)} ${r.unit})`).join(", ")}. Set prices on <a href="/books/stock?f=none" className="font-semibold underline">Stock prices</a>.
              </p>
            )}
          </section>
        )
      )}

      {v.start && (
        <section className={card}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">Stock on {longDay(v.start)}</h2>
            <span className="rounded-full bg-(--brand-soft) px-3 py-1 text-xs font-semibold text-(--brand)">Estimate</span>
          </div>
          <p className="text-sm text-slate-600">
            The day your books start. If Floor Stock wasn&apos;t counting then, type what you think the stock was worth, by group. The Profit &amp; Loss uses it for the first month&apos;s cost of goods.
          </p>
          {edit ? (
            <OpeningStockForm start={v.start} current={v.opening ? Object.fromEntries(Object.entries(v.opening).map(([g, p]) => [g, p === 0n ? "" : rupees(p)])) : null} />
          ) : v.opening ? (
            <p className="text-sm">{STOCK_GROUPS.filter((g) => v.opening![g] > 0n).map((g) => `${STOCK_GROUP_LABEL[g]} ${money(rupees(v.opening![g]))}`).join(" · ")}</p>
          ) : (
            <p className="text-sm text-slate-600">Not typed yet.</p>
          )}
        </section>
      )}
    </div>
  );
}
