// Reports → Business Overview → Profit & Loss (Books F1, docs/FINANCIALS_PHASE_PLAN.md "F1 in detail"). Reads the facts
// for src/lib/pl.ts. Owner only (D3); PlantOps support reads (logged). Nothing is stored.
//   sales      = the Business Overview's sales facts (bills before GST, van cash sales); cancelled / opening bills out
//   costs      = purchase bill lines by their item's cost group (a bill's discount / rounding shared over its lines;
//                Zoho lines without an item: the name's guess), cash-book expenses and staff-cash spending by their
//                expense type's group, van trip costs (Van running), other expenses (their group)
//   write-offs = bill adjustments of kind write_off (Bad debts)
//   salary     = Attendance's paid months (salary_totals lookup); a month not paid yet is blank, never ₹0
import { sql } from "drizzle-orm";
import { paise } from "@/lib/ledger";
import { buildPl, fyOf, plColumns, quarterOf, shareBillDifference, type PlCost, type PlSalary } from "@/lib/pl";
import { guessGroup, type PlGroup } from "@/lib/pl-groups";
import { requireAccess } from "./access";
import { booksStart } from "./books";
import { saleFacts } from "./business";
import { schema, withTenant, type OcTx } from "./db";
import { JAR_BILL } from "./jar-sql";
import { istToday } from "./ledger";
import { fetchSalaryTotals } from "./salary-link";
import { stockValuesFor } from "./stock";
import type { OcUser } from "./session";

const P = (s: string | null) => (s === null ? 0n : paise(s));

export const PL_PERIODS = ["month", "quarter", "fy", "custom"] as const;
export type PlPeriod = (typeof PL_PERIODS)[number];
export type PlParams = { period: PlPeriod; month: string; from: string; to: string };

const okDate = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);

/** The period asked (default: this financial year), never past today. */
export function readPlParams(q: Record<string, string | undefined>, today = istToday()): PlParams {
  const period = (PL_PERIODS as readonly string[]).includes(q.period ?? "") ? (q.period as PlPeriod) : "fy";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? "") && q.month! <= today.slice(0, 7) ? q.month! : today.slice(0, 7);
  let from: string;
  let to: string;
  if (period === "month") {
    const [y, m] = month.split("-").map(Number) as [number, number];
    from = `${month}-01`;
    to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  } else if (period === "quarter") ({ from, to } = quarterOf(okDate(q.from) && q.from! <= today ? q.from! : today));
  else if (period === "custom" && okDate(q.from) && okDate(q.to) && q.from! <= q.to!) ({ from, to } = { from: q.from!, to: q.to! });
  else ({ from, to } = fyOf(today));
  if (to > today) to = today;
  return { period: period === "custom" && !(okDate(q.from) && okDate(q.to)) ? "fy" : period, month, from, to };
}

async function costFacts(tx: OcTx, t: string, from: string, to: string): Promise<PlCost[]> {
  const out: PlCost[] = [];
  // purchase lines with their item's group; each bill's discount / adjustment / rounding shared over its lines
  const lines = await tx.execute<{ bill_id: string; bill_date: string; before: string; item_id: string | null; name: string; pl_group: PlGroup | null }>(sql`
    select b.id as bill_id, b.bill_date::text, l.line_total::text as before, l.item_id, coalesce(i.name, l.item_name) as name, i.pl_group
      from order_capture.purchase_bill_lines l
      join order_capture.purchase_bills b on b.tenant_id = l.tenant_id and b.id = l.bill_id and b.cancelled_at is null
      left join order_capture.purchase_items i on i.tenant_id = l.tenant_id and i.id = l.item_id
     where l.tenant_id = ${t} and b.bill_date between ${from}::date and ${to}::date
     order by b.id, l.line_no`);
  const bills = await tx.execute<{ id: string; bill_date: string; before: string }>(sql`
    select id, bill_date::text, (total - tax_total)::text as before from order_capture.purchase_bills
     where tenant_id = ${t} and cancelled_at is null and bill_date between ${from}::date and ${to}::date`);
  const byBill = new Map<string, typeof lines.rows>();
  for (const l of lines.rows) byBill.set(l.bill_id, [...(byBill.get(l.bill_id) ?? []), l]);
  for (const b of bills.rows) {
    const ls = byBill.get(b.id) ?? [];
    if (!ls.length) {
      const amount = P(b.before);
      if (amount !== 0n) out.push({ date: b.bill_date, group: null, amount, source: "purchase", label: "Purchase bill without lines" });
      continue;
    }
    const shared = shareBillDifference(ls.map((l) => P(l.before)), P(b.before));
    ls.forEach((l, i) => {
      // a Zoho line without an item can't be sorted on the screen: the name's guess counts (said on the page)
      const noItem = !l.item_id;
      const group = l.pl_group ?? (noItem ? guessGroup(l.name) : null);
      out.push({ date: b.bill_date, group, amount: shared[i]!, source: "purchase", label: l.name, guessed: noItem && group !== null });
    });
  }
  const cash = await tx.execute<{ date: string; name: string; pl_group: PlGroup | null; amount: string; src: "cash" | "staff_cash" }>(sql`
    select e.work_date::text as date, c.name, c.pl_group, e.amount::text, 'cash' as src
      from order_capture.cash_entries e
      join order_capture.expense_categories c on c.tenant_id = e.tenant_id and c.id = e.category_id
     where e.tenant_id = ${t} and e.kind = 'expense' and e.cancelled_at is null and e.work_date between ${from}::date and ${to}::date
    union all
    select s.spent_on::text, c.name, c.pl_group, s.amount::text, 'staff_cash'
      from order_capture.staff_cash_spends s
      join order_capture.expense_categories c on c.tenant_id = s.tenant_id and c.id = s.category_id
     where s.tenant_id = ${t} and s.cancelled_at is null and s.spent_on between ${from}::date and ${to}::date`);
  for (const c of cash.rows) out.push({ date: c.date, group: c.pl_group, amount: P(c.amount), source: c.src, label: c.name });
  const vans = await tx.execute<{ work_date: string; cost: string }>(sql`
    select v.work_date::text, (v.diesel + v.meal + v.tiffin + v.toll)::text as cost
      from order_capture.van_reports v
      join order_capture.cash_entries ce on ce.tenant_id = v.tenant_id and ce.id = v.cash_entry_id and ce.cancelled_at is null
     where v.tenant_id = ${t} and v.work_date between ${from}::date and ${to}::date`);
  for (const v of vans.rows) if (P(v.cost) > 0n) out.push({ date: v.work_date, group: "van_running", amount: P(v.cost), source: "van", label: "Van report costs" });
  const other = await tx.execute<{ spent_on: string; pl_group: PlGroup; amount: string }>(sql`
    select spent_on::text, pl_group, amount::text from order_capture.other_expenses
     where tenant_id = ${t} and cancelled_at is null and spent_on between ${from}::date and ${to}::date`);
  for (const o of other.rows) out.push({ date: o.spent_on, group: o.pl_group, amount: P(o.amount), source: "other_expense", label: "Other expense" });
  return out;
}

async function writeOffFacts(tx: OcTx, t: string, from: string, to: string) {
  const r = await tx.execute<{ adjusted_on: string; amount: string }>(sql`
    select a.adjusted_on::text, a.amount::text from order_capture.bill_adjustments a
      join order_capture.bills b on b.tenant_id = a.tenant_id and b.id = a.bill_id and b.cancelled_at is null
     where a.tenant_id = ${t} and a.kind = 'write_off' and not (${JAR_BILL("b")}) and a.adjusted_on between ${from}::date and ${to}::date`);
  return r.rows.map((w) => ({ date: w.adjusted_on, amount: P(w.amount) }));
}

/** Owner (support reads): the Profit & Loss for a period, a column per month, clipped to the books' start date. */
export async function profitAndLoss(user: OcUser, p: PlParams) {
  requireAccess(user, "books_view");
  const start = await withTenant(user.tenantId, (tx) => booksStart(tx, user.tenantId));
  const none = { state: "off" as const, unpriced: [] as string[] };
  if (!start) return { start: null, from: p.from, to: p.to, clipped: false, stock: none, pl: null };
  const from = p.from < start ? start : p.from;
  if (from > p.to) return { start, from, to: p.to, clipped: true, stock: none, pl: null };
  const salaryAsk = fetchSalaryTotals(user.tenantId, from, p.to);
  // F2: the stock value on the day before each month and on its last day (Floor Stock's counts × Sales' prices)
  const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const boundaries = plColumns(from, p.to).flatMap((c) => [dayBefore(c.from), c.to]);
  const stockAsk = stockValuesFor(user.tenantId, boundaries, start);
  const d = await withTenant(user.tenantId, async (tx) => {
    if (user.isSupport) await tx.insert(schema.supportViews).values({ tenantId: user.tenantId, superAdminId: user.userId, superAdminName: user.name, path: `/reports/pl?from=${from}&to=${p.to}` });
    const sales = (await saleFacts(tx, user.tenantId, from, p.to)).map((s) => ({ date: s.date, before: s.before }));
    return { sales, costs: await costFacts(tx, user.tenantId, from, p.to), writeOffs: await writeOffFacts(tx, user.tenantId, from, p.to) };
  });
  const a = await salaryAsk;
  const salary: PlSalary = a.state === "in" ? { state: "in", months: Object.fromEntries(a.totals.months.map((m) => [m.month, BigInt(m.cost_paise)])) } : { state: a.state };
  const stock = await stockAsk;
  const stockAt = (day: string) => stock.values.get(day) ?? null;
  return { start, from, to: p.to, clipped: from !== p.from, stock: { state: stock.state, unpriced: stock.unpriced }, pl: buildPl({ ...d, salary, stockAt }, from, p.to) };
}
