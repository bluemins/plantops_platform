import { redirect } from "next/navigation";
import { Card } from "@plantops/ui";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { noSalespersonBills } from "@/server/bill-edit";
import { gstQueue, salespeople } from "@/server/bill-make";
import { waitingCount } from "@/server/calls-tab";
import { kit } from "@/server/kit";
import { BILL_FILTERS, BILL_KINDS, billsList, type BillFilter, type BillKind } from "@/server/ledger";
import { requirePageUser } from "@/server/session";
import { FindBillBox } from "../bill-story";
import { Header } from "../header";
import { BulkSalesperson } from "./bulk-salesperson";
import { BillBadge, GstTag, SectionTabs } from "../parts";

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const LABEL: Record<BillFilter, string> = { open: "Due", overdue: "Overdue", paid: "Paid", written_off: "Written off", cancelled: "Cancelled", all: "All" };
const KIND_LABEL: Record<BillKind, string> = { all: "All bills", jar: "20 L (OB20 / J20)", other: "Other bills" };
const field ="min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-(--brand) focus:outline-none";
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The plant's bills (mock-up 6): total still due, overdue count, filters, search. Owner, Order desk, support. */
export default async function BillsPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/bills");
  if (!can(user, "ledger_view")) redirect("/");
  const sp = await searchParams;
  const show = (BILL_FILTERS.find((x) => x === one(sp.show)) ?? "open") as BillFilter;
  const kind = (BILL_KINDS.find((x) => x === one(sp.kind)) ?? "all") as BillKind;
  const f = { show, kind, q: one(sp.q).slice(0, 100), from: one(sp.from), to: one(sp.to) };
  // "No salesperson" (owner 2026-12-05): bills saved without one, to set them (Edit bill details)
  const nosp = one(sp.nosp) === "1";
  const editor = can(user, "bill_edit");
  const [plant, data, waiting, gst, missing, people] = await Promise.all([
    kit.branding(user.tenantId),
    billsList(user, f),
    waitingCount(user),
    gstQueue(user),
    noSalespersonBills(user, nosp ? 200 : 0),
    nosp && editor ? salespeople(user.tenantId) : Promise.resolve([]),
  ]);
  const gstWaiting = gst.not_sent.length + gst.sent.length;
  const link = (s: BillFilter, k: BillKind = kind) => `/bills?${new URLSearchParams({ show: s, ...(k !== "all" ? { kind: k } : {}), ...(f.q ? { q: f.q } : {}), ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}) })}`;
  const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-semibold ${on ? "border-(--brand) bg-(--brand-soft) text-(--brand)" : "border-slate-300 bg-white text-slate-700"}`;
  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <SectionTabs leads={can(user, "leads_view")} books={can(user, "books_view")} current="bills" waiting={waiting} bills purchases={can(user, "purchases_view")} calls={can(user, "calls_view")} cash={can(user, "cash_view")} />
      <nav aria-label="Bills or payments" className="flex gap-4 text-sm font-semibold">
        <span className="border-b-2 border-(--brand) pb-1">Bills</span>
        <a href="/payments" className="pb-1 text-slate-600">Payments</a>
        <a href="/bills/gst" className="pb-1 text-slate-600">GST invoices to make{gstWaiting ? ` · ${gstWaiting}` : ""}</a>
        {can(user, "gstr1_view") && <a href="/bills/gstr1" className="pb-1 text-slate-600">GSTR-1</a>}
        {can(user, "ledger_export") && <a href="/api/export/bills" className="ml-auto pb-1 text-(--brand)">CSV</a>}
      </nav>

      <FindBillBox />

      {data.summary && <Card className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-xs text-slate-500">Still due</p>
          <p className="text-2xl font-bold text-amber-700">{money(data.summary.due)}</p>
          <p className="text-xs text-slate-500">{data.summary.open} bills</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Overdue bills</p>
          <p className="text-2xl font-bold">{data.summary.overdue}</p>
        </div>
      </Card>}

      <nav aria-label="Show" className="flex flex-wrap gap-2">
        {BILL_FILTERS.map((s) => (
          <a key={s} href={link(s)} aria-current={s === show ? "page" : undefined}
            className={chip(s === show)}>
            {LABEL[s]}
          </a>
        ))}
      </nav>
      <nav aria-label="Kind of bill" className="flex flex-wrap gap-2">
        {BILL_KINDS.map((k) => (
          <a key={k} href={link(show, k)} aria-current={k === kind ? "page" : undefined} className={chip(k === kind)}>
            {KIND_LABEL[k]}
          </a>
        ))}
      </nav>
      {(missing.count > 0 || nosp) && (
        <nav aria-label="Salesperson" className="flex flex-wrap gap-2">
          <a href={nosp ? link(show) : "/bills?nosp=1"} aria-current={nosp ? "page" : undefined} className={chip(nosp)}>
            No salesperson · {missing.count}
          </a>
        </nav>
      )}
      {nosp ? (
        <>
          <p className="text-sm text-slate-600">Bills saved without a salesperson (not cancelled; opening balances and 20 L bills left out), newest first.</p>
          {missing.bills.length === 0 ? (
            <p className="text-sm text-slate-500">Every bill has a salesperson.</p>
          ) : editor ? (
            <BulkSalesperson bills={missing.bills} people={people} />
          ) : (
            <ul className="space-y-2">
              {missing.bills.map((b) => (
                <li key={b.id}><a href={`/bills/${b.id}`} className="flex justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3"><span className="min-w-0 break-words"><b>{b.number}</b> {b.name} · {day(b.bill_date)}</span><span className="shrink-0 font-semibold">{money(b.total)}</span></a></li>
              ))}
            </ul>
          )}
          {missing.more && <p className="text-sm text-slate-500">Showing the newest 200. Save these and the next ones show.</p>}
        </>
      ) : (<>
      <form method="get" className="space-y-2">
        <input type="hidden" name="show" value={show} />
        {kind !== "all" && <input type="hidden" name="kind" value={kind} />}
        <input name="q" defaultValue={f.q} className={field} placeholder="Search bill no., GST invoice no., name or mobile" />
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">From<input type="date" name="from" defaultValue={f.from} className={field} /></label>
          <label className="text-sm">To<input type="date" name="to" defaultValue={f.to} className={field} /></label>
        </div>
        <button className="min-h-11 w-full rounded-xl border border-slate-300 bg-white text-sm font-semibold">Search</button>
      </form>

      <ul className="space-y-2">
        {data.bills.length === 0 && <p className="text-sm text-slate-500">No bills here.</p>}
        {data.bills.map((b) => (
          <li key={b.id}>
            <a href={`/bills/${b.id}`} className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 hover:bg-slate-50">
              <span className="min-w-0">
                <span className="block font-semibold break-words">{b.name}{b.gst && <GstTag />}</span>
                <span className="block text-sm text-slate-500">
                  {b.number}{b.source === "jar_month" ? " · 20 L month" : b.opening_balance ? " · opening balance" : b.source === "zoho" ? " · Zoho" : ""}{b.order_ref ? ` · ${b.order_ref}` : ""} · {day(b.bill_date)}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-semibold">{money(b.total)}</span>
                <BillBadge status={b.status} due={money(b.due)} />
              </span>
            </a>
          </li>
        ))}
      </ul>
      {data.more && <p className="text-sm text-slate-500">Showing the first 200. Search or pick dates to find others.</p>}
      </>)}
    </div>
  );
}
