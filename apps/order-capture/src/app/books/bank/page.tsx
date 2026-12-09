import { redirect } from "next/navigation";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { BANK_KIND_LABEL, bankPage } from "@/server/bank";
import { waitingCount } from "@/server/calls-tab";
import { kit } from "@/server/kit";
import { istToday } from "@/server/ledger";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { SectionTabs } from "../../parts";
import { BooksNav, longDay } from "../parts";
import { AccountSwitch, AddAccount, BalanceForm } from "./bank-forms";

const card = "space-y-3 rounded-2xl border border-slate-200 bg-white p-4";
const signed = (r: string) => (r.startsWith("-") ? `−${money(r.slice(1))}` : money(r));

/** Books → Bank accounts (F3): each account's month-end balances typed from statements. Owner; support reads. */
export default async function BankAccountsPage() {
  const user = await requirePageUser("/books/bank");
  if (!can(user, "books_view")) redirect("/");
  const today = istToday();
  const [plant, b, waiting] = await Promise.all([kit.branding(user.tenantId), bankPage(user, today), waitingCount(user)]);
  const edit = can(user, "books_edit");

  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <SectionTabs leads={can(user, "leads_view")} books current="books" waiting={waiting} bills={can(user, "ledger_view")} purchases={can(user, "purchases_view")} cash={can(user, "cash_view")} calls={can(user, "calls_view")} />
      <BooksNav current="bank" />
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold">Bank accounts</h1>
          {edit && b.opening && <AddAccount opening={b.opening} />}
        </div>
        <p className="text-sm text-slate-600">
          Type each account&apos;s closing balance from the statement at every month end. Only the last 4 digits of the account number are kept. No statement lines are stored.
        </p>
        {!b.start && <p className="text-sm text-amber-900">Set the books start date first, on <a href="/books" className="font-semibold underline">Books</a>.</p>}
      </section>

      {b.accounts.length === 0 && b.start && <p className="text-sm text-slate-600">No bank accounts yet.</p>}
      {b.accounts.map((a) => (
        <section key={a.id} className={`${card} ${a.active ? "" : "opacity-70"}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span>
              <b>{a.name}</b>
              {a.last4 && <span className="text-slate-600"> · ··{a.last4}</span>}
              <span className="text-slate-600"> · {BANK_KIND_LABEL[a.kind]}</span>
              {!a.active && <span className="text-slate-600"> · switched off</span>}
            </span>
            <span className="flex items-center gap-3">
              {a.missing.length > 0 && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">{a.missing.length} month{a.missing.length === 1 ? "" : "s"} not typed</span>}
              {edit && <AccountSwitch id={a.id} active={a.active} name={a.name} />}
            </span>
          </div>
          {a.balances.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-max text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                    <th className="py-2 text-left">Day</th>
                    <th className="py-2 pl-3 text-right">Balance</th>
                    <th className="py-2 pl-3 text-right">Change</th>
                    <th className="py-2 pl-3 text-left"><span className="sr-only">Copies and notes</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {a.balances.map((x) => (
                    <tr key={x.id}>
                      <td className="py-2">{longDay(x.on_date)}{x.on_date === b.opening ? <span className="text-xs text-slate-500"> (start)</span> : ""}</td>
                      <td className={`py-2 pl-3 text-right ${x.balance.startsWith("-") ? "text-red-700" : ""}`}>{signed(x.balance)}</td>
                      <td className={`py-2 pl-3 text-right ${x.change?.startsWith("-") ? "text-red-700" : ""}`}>{x.change ? signed(x.change) : ""}</td>
                      <td className="py-2 pl-3 text-left text-xs">
                        {x.files.map((f, i) => (
                          <a key={f.id} href={`/books/bank-files/${f.id}`} target="_blank" rel="noopener" className="mr-2 font-semibold text-(--brand)">📎 {f.file_name ?? `Copy ${i + 1}`}</a>
                        ))}
                        {x.corrected && <span className="text-slate-500">corrected: {x.corrected.reason} ({x.corrected.by})</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-600">No balance typed yet.</p>
          )}
          {a.missing.length > 0 && <p className="text-xs text-amber-900">Not typed: {a.missing.map((d) => longDay(d)).join(", ")}</p>}
          {edit && a.active && b.opening && (
            <BalanceForm accountId={a.id} days={[...a.missing, ...a.balances.map((x) => x.on_date).reverse().filter((d) => !a.missing.includes(d))]} typed={Object.fromEntries(a.balances.map((x) => [x.on_date, x.balance]))} />
          )}
        </section>
      ))}
      <p className="text-xs text-slate-500">On &quot;+ Other expense&quot; and repeat expenses, &quot;Paid from: Bank&quot; now picks one of these accounts.</p>
    </div>
  );
}
