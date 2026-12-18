import { formatRef } from "@/lib/ref";
import { returnsByOrder, withinDays, type ShopReturn } from "../returns";
// Bluemins Connect C3: what an Elite shop sees (owner, 2026-12-18; docs/CONNECT_VERSION_PLAN.md section 4, C3;
// mock-up https://claude.ai/artifact/UNeh2Tm9B8rWBhWU7ReAH3). An exception to the 7 Nov rule "current order only, no
// amounts", for Elite shops only, checked on the server on every request (403 not_allowed for Standard shops):
//   * deliveries: every order delivered in the last 12 months, every line (all brands: it is their record), the bill
//     made for it and how much of it is still due
//   * payments: every payment in the last 12 months and the bills it paid
//   * statement: the same rows and running balance as the customer's Statement tab in Sales (src/lib/ledger.ts
//     statement(), with the Zoho contacts linked to the customer), for any range
// Built field by field (an allow-list): never rates, notes, staff names, payment references or other customers. Money
// is whole paise as numbers, like Home's dues.
import { and, eq, gte, inArray } from "drizzle-orm";
import { billDue, isOpeningBill, ledgerTotals, paise, statement } from "@/lib/ledger";
import { sizeLabel } from "@/lib/brand";
import { schema, withTenant, type OcTx } from "../db";
import { kit } from "../kit";
import { partyFacts, partyScope } from "../ledger";
import { DropError } from "./api";
import { productMatcher } from "./products";
import type { AppSession } from "./session";

const { orderLines, orders } = schema;

const IST = "Asia/Kolkata";
const istDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(d);
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const n = (p: bigint) => Number(p);

/** 12 months back from `today` (YYYY-MM-DD). */
export function yearBack(today: string) {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  return `${y - 1}-${String(m).padStart(2, "0")}-${String(Math.min(d, 28)).padStart(2, "0")}`;
}

export function requireElite(s: AppSession) {
  if (s.tier !== "elite") throw new DropError(403, "not_allowed", "This is for Elite customers");
}

export type PayState = "paid" | "part_paid" | "not_paid";
const payState = (total: bigint, due: bigint): PayState => (due <= 0n ? "paid" : due < total ? "part_paid" : "not_paid");

async function facts(tx: OcTx, s: AppSession) {
  const scope = await partyScope(tx, s.app.tenantId, { kind: "customer", id: s.customerId });
  return partyFacts(tx, s.app.tenantId, s.customerId, scope.contactIds);
}

/** What the shop owes now: the account's balance (> 0 owes, < 0 advance), the statement's closing. */
export async function eliteBalance(tx: OcTx, s: AppSession) {
  const { L } = await facts(tx, s);
  return n(ledgerTotals(L.bills, L.payments, L.allocations, L.adjustments).balance);
}

export type EliteDelivery = {
  /** Bluemins Connect 0.8: the order's number (the shop names it when reporting damaged boxes) */
  ref: string;
  date: string;
  time: string;
  /** sku_id: only on charged products, the ones damaged boxes can be reported for */
  lines: { product: string; size: string; unit: string; qty: number; free: number; sku_id: string | null }[];
  /** damaged boxes can still be reported (within RETURN_DAYS of the delivery) */
  can_report: boolean;
  returns: ShopReturn[];
  bill: { number: string; total: number; due: number; state: PayState; due_date: string | null } | null;
};

export async function eliteDeliveries(s: AppSession, now = new Date()) {
  requireElite(s);
  const t = s.app.tenantId;
  const since = yearBack(istDate(now));
  const skus = await kit.products(t);
  return withTenant(t, async (tx) => {
    const { L } = await facts(tx, s);
    const { of } = await productMatcher(tx, t, skus);
    const os = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.tenantId, t), eq(orders.customerId, s.customerId), eq(orders.status, "delivered"), gte(orders.statusChangedAt, new Date(`${since}T00:00:00+05:30`))));
    const ls = os.length ? await tx.select().from(orderLines).where(and(eq(orderLines.tenantId, t), inArray(orderLines.orderId, os.map((o) => o.id)))) : [];
    const billOf = new Map(L.bills.filter((b) => b.order_id && !b.cancelled).map((b) => [b.order_id!, b]));
    const returns = await returnsByOrder(tx, t, s.customerId);
    const deliveries = os
      .map((o) => {
        const at = o.deliveredAt ?? o.statusChangedAt;
        const byProduct = new Map<string, EliteDelivery["lines"][number] & { no: number }>();
        const reports = returns.get(o.id) ?? [];
        for (const l of ls.filter((x) => x.orderId === o.id && x.version === o.version).sort((a, b) => a.lineNo - b.lineNo)) {
          const p = of({ sku_id: l.skuId, name: l.productName });
          const key = p?.id ?? l.productName;
          const row = byProduct.get(key) ?? { product: p?.name ?? l.productName, size: p ? sizeLabel(p.volume_ml) : "", unit: l.unit, qty: 0, free: 0, sku_id: null, no: l.lineNo };
          if (l.free) row.free += l.quantity;
          else {
            row.qty += l.quantity;
            row.unit = l.unit;
            row.sku_id = l.skuId;
          }
          byProduct.set(key, row);
        }
        const b = billOf.get(o.id);
        const due = b ? billDue(b, L.allocations, L.adjustments) : 0n;
        return {
          sort: at.getTime(),
          ref: formatRef(o.refNo),
          can_report: withinDays(at, now),
          returns: reports,
          date: istDate(at),
          time: new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at),
          lines: [...byProduct.values()].sort((a, b) => a.no - b.no).map(({ no: _no, ...l }) => l),
          bill: b ? { number: b.number, total: n(b.total), due: n(due > 0n ? due : 0n), state: payState(b.total, due), due_date: b.due_date } : null,
        };
      })
      .sort((a, b) => b.sort - a.sort)
      .map(({ sort: _sort, ...d }): EliteDelivery => d);
    return { since, deliveries };
  });
}

const MODE: Record<string, string> = { cash: "Cash", upi: "UPI", bank: "Bank transfer", cheque: "Cheque", other: "Other" };

export async function elitePayments(s: AppSession, now = new Date()) {
  requireElite(s);
  const t = s.app.tenantId;
  const since = yearBack(istDate(now));
  return withTenant(t, async (tx) => {
    const { rows, L } = await facts(tx, s);
    const numberOf = new Map(L.bills.map((b) => [b.id, b.number]));
    const payments = rows.payments
      .filter((p) => !p.cancelledAt && p.paymentDate >= since)
      .map((p) => {
        const byBill = new Map<string, bigint>();
        for (const a of L.allocations.filter((x) => x.payment_id === p.id)) byBill.set(a.bill_id, (byBill.get(a.bill_id) ?? 0n) + a.amount);
        const paidBills = [...byBill].filter(([, v]) => v > 0n).map(([id, v]) => ({ number: numberOf.get(id) ?? "", amount: n(v) }));
        const used = paidBills.reduce((sum, b) => sum + b.amount, 0);
        return {
          date: p.paymentDate,
          number: p.number,
          amount: n(paise(p.amount)),
          mode: MODE[p.mode ?? ""] ?? (p.mode || null),
          bills: paidBills.sort((a, b) => a.number.localeCompare(b.number, "en", { numeric: true })),
          advance: Math.max(0, n(paise(p.amount)) - used),
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number, "en", { numeric: true }));
    return { since, payments, balance: n(ledgerTotals(L.bills, L.payments, L.allocations, L.adjustments).balance) };
  });
}

export async function eliteStatement(s: AppSession, range: { from?: string | null; to?: string | null }, now = new Date()) {
  requireElite(s);
  const today = istDate(now);
  const from = range.from && YMD.test(range.from) ? range.from : yearBack(today);
  const to = range.to && YMD.test(range.to) ? range.to : today;
  if (from > to) throw new DropError(400, "bad_request", "The start date is after the end date");
  const t = s.app.tenantId;
  return withTenant(t, async (tx) => {
    const { rows, L } = await facts(tx, s);
    const st = statement(L.bills, L.payments, L.adjustments, { from, to });
    const opening = new Set(rows.bills.filter((b) => isOpeningBill(b)).map((b) => b.number));
    return {
      shop: s.name,
      from,
      to,
      opening: n(st.opening),
      closing: n(st.closing),
      rows: st.rows.map((r) => ({
        date: r.date,
        kind: r.kind === "bill" && opening.has(r.number) ? ("opening" as const) : r.kind,
        number: r.number,
        debit: n(r.debit),
        credit: n(r.credit),
        balance: n(r.balance),
      })),
    };
  });
}
