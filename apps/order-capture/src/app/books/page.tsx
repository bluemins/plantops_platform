import { redirect } from "next/navigation";
import { PAID_FROM_LABEL, PL_GROUP_LABEL, type PaidFrom } from "@/lib/pl-groups";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { booksPage } from "@/server/books";
import { waitingCount } from "@/server/calls-tab";
import { kit } from "@/server/kit";
import { istToday } from "@/server/ledger";
import { requirePageUser } from "@/server/session";
import { Header } from "../header";
import { SectionTabs } from "../parts";
import { CancelExpense, ConfirmRepeat, ExpenseForm, RepeatForm, StartDateForm } from "./forms";
import { BooksNav, longDay, monthLabel, shortDay } from "./parts";

const card = "space-y-3 rounded-2xl border border-slate-200 bg-white p-4";
const addMonth = (m: string, n: number) => {
  const [y, mm] = m.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mm - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const paidFrom = (p: string, name: string | null) => `${PAID_FROM_LABEL[p as PaidFrom] ?? p}${name ? ` (${name})` : ""}`;

/** Books (F1): what's due this month, + Other expense, the month's other expenses, repeat expenses. Owner; support reads. */
export default async function BooksPageView({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePageUser("/books");
  if (!can(user, "books_view")) redirect("/");
  const sp = await searchParams;
  const today = istToday();
  const [plant, b, waiting] = await Promise.all([kit.branding(user.tenantId), booksPage(user, sp.m ?? today.slice(0, 7), today), waitingCount(user)]);
  const edit = can(user, "books_edit");
  const thisMonth = b.month === today.slice(0, 7);
  const next = addMonth(b.month, 1);

  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <SectionTabs leads={can(user, "leads_view")} books current="books" waiting={waiting} bills={can(user, "ledger_view")} purchases={can(user, "purchases_view")} cash={can(user, "cash_view")} calls={can(user, "calls_view")} />
      <BooksNav current="books" />

      <section className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-xl font-bold">Books</h1>
          {b.start && <span className="rounded-full bg-(--brand-soft) px-3 py-1 text-xs font-semibold text-(--brand)">Books start {longDay(b.start)}</span>}
        </div>
        <p className="text-sm text-slate-600">Costs PlantOps doesn&apos;t get from bills or the cash book. Only you see this page. Nothing here changes a bill, a payment or the cash book.</p>
        {edit ? <StartDateForm current={b.start} today={today} /> : !b.start && <p className="text-sm text-amber-900">The owner hasn&apos;t set the books start date yet.</p>}
      </section>

      {b.start && (
        <>
          {b.due.length > 0 && (
            <section className={card}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-bold">{thisMonth ? "Due this month" : `Repeat expenses for ${monthLabel(b.month)}`}</h2>
                {b.due.some((d) => !d.confirmed) && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">{b.due.filter((d) => !d.confirmed).length} to confirm</span>}
              </div>
              <ul className="divide-y divide-slate-100">
                {b.due.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0">
                      <b>{d.name}</b> · {PL_GROUP_LABEL[d.group]} · {paidFrom(d.paid_from, d.paid_from_name)} · {shortDay(d.day)}
                      <span className="block font-semibold">{money(d.amount)}</span>
                    </span>
                    {d.confirmed ? (
                      <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">Confirmed {d.confirmed}</span>
                    ) : edit ? (
                      <ConfirmRepeat id={d.id} month={b.month} amount={d.amount} name={d.name} />
                    ) : (
                      <span className="text-xs text-amber-900">Not confirmed</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {edit && <ExpenseForm today={today} start={b.start} accounts={b.accounts} />}

          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Other expenses: {monthLabel(b.month)}</h2>
              <span className="flex flex-wrap items-center gap-2 text-sm">
                <a href={`/books?m=${addMonth(b.month, -1)}`} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 font-semibold">‹ {monthLabel(addMonth(b.month, -1)).split(" ")[0]}</a>
                {!thisMonth && next <= today.slice(0, 7) && <a href={`/books?m=${next}`} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 font-semibold">{monthLabel(next).split(" ")[0]} ›</a>}
                <a href={`/api/books/csv?from=${b.month}-01&to=${today < `${next}-01` ? today : new Date(Date.parse(`${next}-01T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)}`} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 font-semibold">CSV</a>
              </span>
            </div>
            {b.expenses.length === 0 ? (
              <p className="text-sm text-slate-600">None in {monthLabel(b.month)}.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {b.expenses.map((e) => (
                  <li key={e.id} className="py-2 text-sm">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className={`min-w-0 ${e.cancelled ? "text-slate-500 line-through" : ""}`}>
                        <b>{e.ref}</b> {shortDay(e.spent_on)} · {PL_GROUP_LABEL[e.group]} · {paidFrom(e.paid_from, e.paid_from_name)}
                        {e.paid_to ? ` · ${e.paid_to}` : ""}
                        {e.repeat ? " · repeat" : ""}
                      </span>
                      <span className={`font-semibold ${e.cancelled ? "text-slate-500 line-through" : ""}`}>{money(e.amount)}</span>
                    </div>
                    {e.note && <p className="text-xs text-slate-600">{e.note}</p>}
                    {e.copies.length > 0 && (
                      <p className="flex flex-wrap gap-2 text-xs">
                        {e.copies.map((c, i) => (
                          <a key={c.id} href={`/books/files/${c.id}`} target="_blank" rel="noopener" className="font-semibold text-(--brand)">
                            📎 {c.file_name ?? (c.content_type === "application/pdf" ? "Bill (PDF)" : `Photo ${i + 1}`)}
                          </a>
                        ))}
                      </p>
                    )}
                    {e.cancelled ? (
                      <p className="text-xs text-slate-600">Cancelled by {e.cancelled.by}: {e.cancelled.reason}</p>
                    ) : (
                      edit && <CancelExpense id={e.id} refNo={e.ref} />
                    )}
                  </li>
                ))}
              </ul>
            )}
            {b.totals.length > 0 && (
              <dl className="space-y-1 border-t border-slate-200 pt-2 text-sm">
                {b.totals.map((t) => (
                  <div key={t.group} className="flex justify-between"><dt>{PL_GROUP_LABEL[t.group]}</dt><dd>{money(t.amount)}</dd></div>
                ))}
                <div className="flex justify-between font-bold"><dt>{monthLabel(b.month).split(" ")[0]} total</dt><dd>{money(b.total)}</dd></div>
              </dl>
            )}
          </section>

          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Repeat expenses</h2>
              {edit && <RepeatForm accounts={b.accounts} />}
            </div>
            {b.repeats.length === 0 ? (
              <p className="text-sm text-slate-600">None yet. Rent, internet and loan EMIs can be added here (or with &quot;Repeat every month&quot; on an expense).</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {b.repeats.map((r) => (
                  <li key={r.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 text-sm ${r.active ? "" : "text-slate-500"}`}>
                    <span className="min-w-0">
                      <b>{r.name}</b> · {PL_GROUP_LABEL[r.group]} · {paidFrom(r.paid_from, r.paid_from_name)} · day {r.day}
                      {!r.active && " · switched off"}
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="font-semibold">{money(r.amount)}</span>
                      {edit && <RepeatForm repeat={r} accounts={b.accounts} />}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      <p className="text-xs text-slate-500">Paid in cash? That goes in the Cash book. Purchase bills from vendors stay in Purchases. Put each cost into a group on &quot;Sort your costs&quot;.</p>
    </div>
  );
}
