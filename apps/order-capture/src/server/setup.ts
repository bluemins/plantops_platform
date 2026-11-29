// Business details → Setup checklist, Sales' part (docs/SETUP_CHECKLIST_PHASE_PLAN.md SC-2; owner 2026-11-29). The platform
// asks GET /api/plantops/setup with a 60-second summary request token (view "setup"). Each step is worked out from Sales'
// own tables when asked and never stored. The answer has counts and yes / no only, never money, names or phones (labels
// and links are in SETUP_STEPS, packages/types). A step that doesn't apply to the plant is left out.
import { sql } from "drizzle-orm";
import type { ModuleSetup, SetupStatus } from "@plantops/types";
import { pricesOn, stockGroupOf, stockValue } from "@/lib/stock-value";
import { monthEndsSince } from "./bank";
import { booksStart } from "./books";
import { withTenant, type OcTx } from "./db";
import { istToday } from "./ledger";
import { fetchSalaryTotals } from "./salary-link";
import { boughtLines, linkedGroups, typedPrices } from "./stock";
import { fetchStockQuantities } from "./stock-link";

type Step = ModuleSetup["steps"][number];
const step = (key: string, status: SetupStatus, detail?: string): Step => (detail ? { key, status, detail: detail.slice(0, 120) } : { key, status });
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sep, Oct" (with the year when the months span two years), at most 4 then "+2 more". */
export function monthList(months: string[]): string {
  const years = new Set(months.map((m) => m.slice(0, 4)));
  const label = (m: string) => {
    const mon = MONTHS[Number(m.slice(5, 7)) - 1];
    return years.size > 1 ? `${mon} ${m.slice(0, 4)}` : mon;
  };
  const shown = months.slice(0, 4).map(label).join(", ");
  return months.length > 4 ? `${shown} +${months.length - 4} more` : shown;
}

const count = async (tx: OcTx, q: ReturnType<typeof sql>) => (await tx.execute<{ n: number }>(q)).rows[0]?.n ?? 0;

/** Books: start date, sorting, bank balances, repeat expenses, electricity, stock prices, opening stock, salary. */
async function booksSteps(tx: OcTx, t: string, today: string): Promise<{ steps: Step[]; start: string | null }> {
  const steps: Step[] = [];
  const start = await booksStart(tx, t);
  steps.push(step("books.start", start ? "done" : "todo"));

  const unsorted =
    (await count(tx, sql`select count(*)::int as n from order_capture.purchase_items where tenant_id = ${t} and active and pl_group is null`)) +
    (await count(tx, sql`select count(*)::int as n from order_capture.expense_categories where tenant_id = ${t} and active and pl_group is null`));
  steps.push(unsorted ? step("books.sort", "doing", `${plural(unsorted, "cost")} not sorted yet`) : step("books.sort", "done"));

  const accounts = (await tx.execute<{ id: string }>(sql`select id from order_capture.bank_accounts where tenant_id = ${t} and active`)).rows;
  const typed = (await tx.execute<{ account_id: string; on_date: string }>(sql`select distinct account_id, on_date::text from order_capture.bank_balances where tenant_id = ${t}`)).rows;
  const has = (a: string, d: string) => typed.some((x) => x.account_id === a && x.on_date === d);
  const ends = start ? monthEndsSince(start, today) : [];
  if (!start) {
    steps.push(step("books.bank_opening", "waiting", "After the books start date"));
    steps.push(step("books.bank_months", "waiting", "After the books start date"));
  } else if (!accounts.length) {
    steps.push(step("books.bank_opening", "todo", "No bank account added yet"));
    steps.push(step("books.bank_months", "waiting", "After a bank account is added"));
  } else {
    const opening = addDays(start, -1);
    const withOpening = accounts.filter((a) => has(a.id, opening)).length;
    steps.push(withOpening === accounts.length ? step("books.bank_opening", "done") : step("books.bank_opening", withOpening ? "doing" : "todo", `${withOpening} of ${plural(accounts.length, "account")} have it`));
    const missing = ends.filter((e) => accounts.some((a) => !has(a.id, e)));
    if (!ends.length) steps.push(step("books.bank_months", "waiting", "After the first month ends"));
    else steps.push(missing.length ? step("books.bank_months", missing.length === ends.length ? "todo" : "doing", `Missing: ${monthList(missing)}`) : step("books.bank_months", "done"));
  }

  const repeats = await count(tx, sql`select count(*)::int as n from order_capture.repeat_expenses where tenant_id = ${t} and active`);
  steps.push(step("books.repeat", repeats ? "done" : "todo", repeats ? undefined : "None set up yet"));

  if (!start) steps.push(step("books.power", "waiting", "After the books start date"));
  else if (!ends.length) steps.push(step("books.power", "waiting", "After the first month ends"));
  else {
    const powered = new Set(
      (await tx.execute<{ m: string }>(sql`
        select to_char(spent_on, 'YYYY-MM') as m from order_capture.other_expenses
         where tenant_id = ${t} and cancelled_at is null and pl_group = 'power' and spent_on >= ${start}::date
        union
        select to_char(e.work_date, 'YYYY-MM') from order_capture.cash_entries e
          join order_capture.expense_categories c on c.tenant_id = e.tenant_id and c.id = e.category_id
         where e.tenant_id = ${t} and e.kind = 'expense' and e.cancelled_at is null and c.pl_group = 'power' and e.work_date >= ${start}::date
        union
        select to_char(b.bill_date, 'YYYY-MM') from order_capture.purchase_bill_lines l
          join order_capture.purchase_bills b on b.tenant_id = l.tenant_id and b.id = l.bill_id and b.cancelled_at is null
          join order_capture.purchase_items i on i.tenant_id = l.tenant_id and i.id = l.item_id
         where l.tenant_id = ${t} and i.pl_group = 'power' and b.bill_date >= ${start}::date`)).rows.map((r) => r.m),
    );
    const without = ends.map((e) => e.slice(0, 7)).filter((m) => !powered.has(m));
    steps.push(without.length ? step("books.power", without.length === ends.length ? "todo" : "doing", `No electricity cost for ${monthList(without)}`) : step("books.power", "done"));
  }
  return { steps, start };
}

/** Stock prices (Floor Stock's last count) and the opening stock. Floor Stock off = left out; no answer = unknown. */
async function stockSteps(t: string, start: string | null, today: string): Promise<Step[]> {
  const a = await fetchStockQuantities(t, [today]);
  const steps: Step[] = [];
  if (a.state === "off") return steps;
  if (a.state !== "in") steps.push(step("books.stock_prices", "unknown", "Floor Stock didn't answer just now"));
  else {
    const unpriced = await withTenant(t, async (tx) => {
      const prices = pricesOn(a.q.items, await boughtLines(tx, t, today), await typedPrices(tx, t), today);
      const groups = await linkedGroups(tx, t);
      const v = stockValue(a.q.items, a.q.stocks[0], prices, (it) => stockGroupOf(it, groups.get(it.item_id) ?? null));
      // returnable jars and dispensers can stay without a price (owner, 2026-11-28)
      return { counted: v.rows.length, missing: v.unpriced.filter((r) => r.group !== "other").length };
    });
    if (!unpriced.counted) steps.push(step("books.stock_prices", "waiting", "After the first stock count"));
    else steps.push(unpriced.missing ? step("books.stock_prices", "doing", `${plural(unpriced.missing, "counted item")} without a price`) : step("books.stock_prices", "done"));
  }
  if (!start) steps.push(step("books.opening_stock", "waiting", "After the books start date"));
  else {
    const n = await withTenant(t, (tx) => count(tx, sql`select count(*)::int as n from order_capture.opening_stock where tenant_id = ${t} and on_date = ${start}::date`));
    steps.push(step("books.opening_stock", n ? "done" : "todo"));
  }
  return steps;
}

/** Salary marked paid in Attendance for every month since the books start. Attendance off = left out. */
async function salaryStep(t: string, start: string | null, today: string): Promise<Step[]> {
  if (!start) return [step("books.salary", "waiting", "After the books start date")];
  const ends = monthEndsSince(start, today);
  if (!ends.length) return [step("books.salary", "waiting", "After the first month ends")];
  const a = await fetchSalaryTotals(t, start, ends[ends.length - 1]!);
  if (a.state === "off") return [];
  if (a.state !== "in") return [step("books.salary", "unknown", "Attendance didn't answer just now")];
  const paid = new Set(a.totals.months.map((m) => m.month));
  const missing = ends.map((e) => e.slice(0, 7)).filter((m) => !paid.has(m));
  return [missing.length ? step("books.salary", missing.length === ends.length ? "todo" : "doing", `Not paid yet: ${monthList(missing)}`) : step("books.salary", "done")];
}

/** GST bills, purchases, cash book and orders. */
async function otherSteps(tx: OcTx, t: string, today: string): Promise<Step[]> {
  const steps: Step[] = [];
  const gstBills = await count(tx, sql`select count(*)::int as n from order_capture.bills where tenant_id = ${t} and needs_gst and cancelled_at is null`);
  if (gstBills) {
    const set = await count(tx, sql`select count(*)::int as n from order_capture.bill_settings where tenant_id = ${t} and nullif(trim(gst_salesperson), '') is not null`);
    steps.push(step("gst.salesperson", set ? "done" : "todo"));
    const waiting = await count(tx, sql`select count(*)::int as n from order_capture.bills where tenant_id = ${t} and needs_gst and cancelled_at is null and sent_to_zoho_at is null and zoho_gst_invoice_no is null`);
    steps.push(waiting ? step("gst.waiting", "doing", `${plural(waiting, "GST bill")} waiting for the Zoho file`) : step("gst.waiting", "done"));
  }

  const fromGstVendors = await count(tx, sql`
    select count(*)::int as n from order_capture.purchase_bills b
      join order_capture.vendors v on v.tenant_id = b.tenant_id and v.id = b.vendor_id
     where b.tenant_id = ${t} and b.cancelled_at is null and nullif(trim(v.gstin), '') is not null`);
  if (fromGstVendors) {
    const unticked = await count(tx, sql`
      select count(*)::int as n from order_capture.purchase_bills b
        join order_capture.vendors v on v.tenant_id = b.tenant_id and v.id = b.vendor_id
       where b.tenant_id = ${t} and b.cancelled_at is null and nullif(trim(v.gstin), '') is not null and not b.gst_bill`);
    steps.push(unticked ? step("purchases.gst_tick", unticked === fromGstVendors ? "todo" : "doing", `${unticked} of ${plural(fromGstVendors, "bill")} not ticked`) : step("purchases.gst_tick", "done"));
  }

  const started = await count(tx, sql`select count(*)::int as n from order_capture.cash_closes where tenant_id = ${t} and opening`);
  steps.push(step("cash.started", started ? "done" : "todo"));
  const vehicles = await count(tx, sql`select count(*)::int as n from order_capture.cash_vehicles where tenant_id = ${t} and active`);
  steps.push(step("cash.vehicles", vehicles ? "done" : "todo", vehicles ? undefined : "None added yet"));
  // 20 L month update: the last month that is over, only once the 20 L list was imported before it ended
  const [firstList] = (await tx.execute<{ m: string | null }>(sql`
    select to_char(min(created_at at time zone 'Asia/Kolkata'), 'YYYY-MM') as m from order_capture.jar_imports where tenant_id = ${t} and kind = 'opening'`)).rows;
  if (firstList?.m) {
    const last = monthEndsSince(addDays(today, -62), today).at(-1)!.slice(0, 7);
    if (last < firstList.m) steps.push(step("cash.jar_month", "waiting", `${monthList([firstList.m])}'s update, once the month is over`));
    else {
      const done = await count(tx, sql`select count(*)::int as n from order_capture.jar_imports where tenant_id = ${t} and kind = 'month' and month = ${`${last}-01`}::date`);
      steps.push(step("cash.jar_month", done ? "done" : "todo", done ? undefined : `${monthList([last])} not done yet`));
    }
  }

  const delivered = await count(tx, sql`select count(*)::int as n from order_capture.orders where tenant_id = ${t} and status = 'delivered'`);
  if (delivered) {
    const unbilled = await count(tx, sql`
      select count(*)::int as n from order_capture.orders o
       where o.tenant_id = ${t} and o.status = 'delivered'
         and not exists (select 1 from order_capture.bills x where x.tenant_id = o.tenant_id and x.order_id = o.id and x.cancelled_at is null)`);
    steps.push(unbilled ? step("orders.unbilled", "doing", `${plural(unbilled, "delivered order")} without a bill`) : step("orders.unbilled", "done"));
  }
  return steps;
}

/** Every Sales setup step for one plant, in the catalogue's order. */
export async function setupFor(tenantId: string, today = istToday()): Promise<ModuleSetup> {
  const { books, other } = await withTenant(tenantId, async (tx) => ({ books: await booksSteps(tx, tenantId, today), other: await otherSteps(tx, tenantId, today) }));
  const [stock, salary] = await Promise.all([stockSteps(tenantId, books.start, today), salaryStep(tenantId, books.start, today)]);
  return { steps: [...books.steps, ...stock, ...salary, ...other] };
}
