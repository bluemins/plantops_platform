import { notFound, redirect } from "next/navigation";
import { Card } from "@plantops/ui";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { jarAccount } from "@/server/jar-account";
import { kit } from "@/server/kit";
import { istToday } from "@/server/ledger";
import { orNotFound } from "@/server/pages";
import { requirePageUser } from "@/server/session";
import { CancelWithReason, PrintButton, ReceivePayment, WriteOff } from "../../ledger-forms";
import { PhoneLink } from "../../parts";
import { jarDay, JarHeader, MODE } from "../parts";

type Params = Promise<{ id: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const STATUS = { due: ["Due", "text-red-700"], part_paid: ["Part paid", "text-amber-700"], paid: ["Paid", "text-green-700"], written_off: ["Written off", "text-red-700"], undone: ["Undone", "text-slate-500"] } as const;
const H = ({ children }: { children: React.ReactNode }) => <h2 className="text-xs font-bold tracking-wide text-slate-500 uppercase">{children}</h2>;

/** One customer's 20 L account: what they owe, their payments, the statement. No bills (owner, 2026-12-19). */
export default async function JarAccountPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const user = await requirePageUser(`/jar/${id}`);
  if (!can(user, "jar_view")) redirect("/");
  const sp = await searchParams;
  const range = { from: one(sp.from) || undefined, to: one(sp.to) || undefined };
  const [plant, a] = await Promise.all([kit.branding(user.tenantId), orNotFound(jarAccount(user, id, range))]);
  const open = a.open.map((d) => ({ id: d.id, number: d.name, bill_date: d.date, due: d.due, part: d.status === "part_paid" }));
  const today = istToday();
  const ref = a.refs.map((r) => r.ref).join(", ");
  return (
    <div className="space-y-4 pb-8">
      <JarHeader user={user} plant={plant} current="customers" />
      <div className="print:hidden">
        <h1 className="text-2xl font-bold break-words">{a.customer.name}</h1>
        <p className="text-sm text-slate-600">
          <PhoneLink phone={a.customer.phone} plain={user.isSupport} /> · {a.customer.place}{a.customer.active ? "" : " · switched off"}
        </p>
        <p className="text-xs text-slate-500">{[`ref ${ref}`, ...new Set(a.refs.flatMap((r) => [r.group, r.pref]))].filter(Boolean).join(" · ")}</p>
        {can(user, "customer_details") && <a href={`/customers/${id}`} className="text-sm font-semibold text-(--brand)">Change name, mobile or place ›</a>}
      </div>

      {a.boxes_due !== null && (
        <a href={`/customers/${id}`} className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 text-sm print:hidden">
          <span>Also buys boxes. This page is 20 L only.</span>
          <span className="shrink-0 font-semibold text-(--brand)">Boxes account {a.boxes_due !== "0.00" ? money(a.boxes_due) : "paid up"} ›</span>
        </a>
      )}

      <Card className="print:hidden">
        <p className="text-sm font-medium text-slate-600">Owes for 20 L</p>
        <p className={`text-4xl font-bold tracking-tight ${a.totals.due !== "0.00" ? "text-red-700" : "text-green-700"}`}>{a.totals.due !== "0.00" ? money(a.totals.due) : "Paid up"}</p>
        {a.totals.advance !== "0.00" && <p className="text-sm text-slate-600">{money(a.totals.advance)} paid ahead for 20 L</p>}
        {a.totals.waiting !== "0.00" && <p className="text-sm font-semibold text-amber-800">{money(a.totals.waiting)} collected, not posted yet{can(user, "collection_post") && <> · <a href="/cash/post" className="text-(--brand)">To post ›</a></>}</p>}
      </Card>

      {can(user, "payment_receive") && <div className="print:hidden"><ReceivePayment customerId={id} openBills={open} today={today} account="jar" startOpen={one(sp.receive) === "1"} /></div>}

      <section className="space-y-2 print:hidden">
        <H>20 L dues</H>
        {a.dues.length === 0 && <p className="text-sm text-slate-500">No 20 L dues yet.</p>}
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white empty:hidden">
          {a.dues.map((d) => (
            <li key={d.id} className={`px-4 py-3 ${d.status === "undone" ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0"><b>{d.name}</b><span className="block text-xs text-slate-500">{jarDay(d.date)}{d.note ? ` · ${d.note}` : ""}</span></span>
                <span className="shrink-0 text-right">
                  <b className={d.status === "undone" ? "line-through" : ""}>{money(d.total)}</b>
                  <span className={`block text-xs font-semibold ${STATUS[d.status][1]}`}>{STATUS[d.status][0]}{d.status === "part_paid" ? `, ${money(d.due)} left` : ""}</span>
                </span>
              </div>
              {d.status !== "undone" && d.status !== "written_off" && can(user, "bill_cancel") && (
                <CancelWithReason url={`/api/bills/${d.id}/cancel`} what="this due" effect="The customer no longer owes it. What was paid on it stays as 20 L money paid ahead." />
              )}
            </li>
          ))}
        </ul>
      </section>
      {can(user, "write_off") && open.length > 0 && <div className="print:hidden"><WriteOff key={open.map((b) => b.id).join()} customerId={id} openBills={open} today={today} what="due" /></div>}

      <section className="space-y-2 print:hidden">
        <H>20 L payments</H>
        {a.payments.length === 0 && <p className="text-sm text-slate-500">No 20 L payments yet.</p>}
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white empty:hidden">
          {a.payments.map((p) => (
            <li key={p.id} className={`px-4 py-3 ${p.cancelled ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <b>{p.number}</b> · {MODE[p.mode] ?? p.mode}{p.reference ? ` · ${p.reference}` : ""}
                  <span className="block text-xs text-slate-500">{jarDay(p.date)}{p.for.length ? ` · for ${p.for.join(", ")}` : ""}{p.cancelled ? ` · cancelled: ${p.cancel_reason}` : ""}{p.unused !== "0.00" && !p.cancelled ? ` · ${money(p.unused)} paid ahead` : ""}</span>
                  {p.shared && <span className="block text-xs text-slate-500">The 20 L part of a payment that also paid boxes.</span>}
                </span>
                <b className={`shrink-0 ${p.cancelled ? "line-through" : ""}`}>{money(p.amount)}</b>
              </div>
              {!p.cancelled && !p.shared && can(user, "payment_cancel") && (
                <CancelWithReason url={`/api/payments/${p.id}/cancel`} what="payment" effect="The 20 L dues it paid are owed again." />
              )}
            </li>
          ))}
        </ul>
      </section>

      <Card className="space-y-3">
        <div className="flex justify-between gap-4 text-sm">
          <div><p className="font-semibold">{a.customer.name}</p><p className="text-slate-600">{a.customer.place} · {a.customer.phone}</p></div>
          <p className="text-right font-semibold">{plant?.name}</p>
        </div>
        <h2 className="text-center font-semibold">
          20 L statement
          <span className="block text-sm font-normal text-slate-500">{range.from ? jarDay(range.from) : "From the start"} to {range.to ? jarDay(range.to) : "today"}</span>
        </h2>
        <form className="grid grid-cols-2 items-end gap-2 print:hidden">
          <label className="min-w-0 text-sm">From<input type="date" name="from" defaultValue={range.from} className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 px-2" /></label>
          <label className="min-w-0 text-sm">To<input type="date" name="to" defaultValue={range.to} className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 px-2" /></label>
          <button className="col-span-2 min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold">Show</button>
        </form>
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums sm:text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-slate-500"><th className="py-1 pr-2">Date</th><th className="py-1 pr-2">What</th><th className="py-1 pr-2 text-right">Dues</th><th className="py-1 pr-2 text-right">Paid</th><th className="py-1 text-right">Balance</th></tr></thead>
            <tbody>
              {range.from && <tr className="border-b border-slate-100"><td className="py-1 pr-2 whitespace-nowrap">{jarDay(range.from)}</td><td className="py-1 pr-2">Brought forward</td><td /><td /><td className="py-1 text-right">{bal(a.statement.opening)}</td></tr>}
              {a.statement.rows.map((r, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-1 pr-2 whitespace-nowrap">{jarDay(r.date)}</td>
                  <td className="py-1 pr-2">{r.kind === "payment" ? `Payment ${r.name}` : r.kind === "bill" ? r.name : `${r.kind === "write_off" ? "Written off" : "Settled"} ${r.name}`}</td>
                  <td className="py-1 pr-2 text-right">{r.kind === "bill" ? money(r.debit) : ""}</td>
                  <td className="py-1 pr-2 text-right">{r.kind === "bill" ? "" : money(r.credit)}</td>
                  <td className="py-1 text-right font-medium">{bal(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm font-semibold">{a.statement.closing.startsWith("-") ? "Paid ahead" : "Owes"}: {money(a.statement.closing.replace("-", ""))}</p>
        <PrintButton />
      </Card>
    </div>
  );
}
const bal = (s: string) => `${money(s.replace("-", ""))}${s.startsWith("-") ? " ahead" : ""}`;
