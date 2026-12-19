// The sales ledger on screen and in use (docs/ZOHO_IMPORT_PHASE_PLAN.md sections 6–7, steps L4 + L5): a customer's
// account (bills, orders, payments, statement), the plant's Bills and Payments lists, one bill, and the actions:
// Receive payment, cancel a bill / payment (owner, with a reason), the Zoho GST invoice no. on a bill. Make bill:
// src/server/bill-make.ts. Money rules: src/lib/ledger.ts (nothing about money is stored as a running figure).
//
// A customer's account = rows of the customer plus rows of every Zoho contact linked to them (imported bills point at
// the contact, so linking a contact on the Match screen moves its history here). A Zoho contact not matched yet has the
// same page, read-only for payments (a payment needs a customer).
import { locationHow } from "@/lib/changes";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  accountShare,
  allocatePayment,
  billDue,
  billRef,
  billStatus,
  isOpeningBill,
  OPENING_SQL,
  ledgerTotals,
  orderLedgerStatus,
  paise,
  paymentRef,
  paymentUnused,
  rupees,
  statement,
  writtenOffIds,
  useAdvances,
  isJarBill,
  type LedgerAccount,
  type LedgerAdjustment,
  type LedgerAllocation,
  type LedgerBill,
  type LedgerPayment,
} from "@/lib/ledger";
import { shiftMonths } from "@/lib/customer-page";
import { customerInsights, type InsightLine, type InsightPurchase } from "@/lib/customer-insights";
import { customerExtras, FIELD_WORDS } from "./customer-details";
import { formatRef } from "@/lib/ref";
import { can, requireAccess } from "./access";
import { audit } from "./audit";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, conflict, notFound } from "./http";
import { refuseCancelIfFiled } from "./invoice";
import { JAR_BILL, PAYMENT_PART } from "./jar-sql";
import { kit } from "./kit";
import type { OcUser } from "./session";

const { billAdjustments, billLines, bills, customers, orderLines, orders, paymentAllocations, payments, zohoContacts } = schema;

const IST = "Asia/Kolkata";
export const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(new Date());
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const P = (s: string | null) => (s === null ? 0n : paise(s));

// ---------- whose rows ----------

export type Party = { kind: "customer"; id: string } | { kind: "contact"; id: string };

export async function partyScope(tx: OcTx, tenantId: string, party: Party) {
  if (party.kind === "customer") {
    const [c] = await tx.select().from(customers).where(and(eq(customers.tenantId, tenantId), eq(customers.id, party.id)));
    if (!c) throw notFound("Customer not found");
    const contacts = await tx.select().from(zohoContacts).where(and(eq(zohoContacts.tenantId, tenantId), eq(zohoContacts.customerId, c.id)));
    return { customer: c, contact: null, contactIds: contacts.map((x) => x.id), contacts };
  }
  const [z1] = await tx.select().from(zohoContacts).where(and(eq(zohoContacts.tenantId, tenantId), eq(zohoContacts.id, party.id)));
  if (!z1) throw notFound("Zoho contact not found");
  return { customer: null, contact: z1, contactIds: [z1.id], contacts: [z1] };
}

const ownedBy = <T extends { customerId: unknown; zohoContactId: unknown }>(t: T, customerId: string | null, contactIds: string[]) =>
  or(
    customerId ? eq(t.customerId as never, customerId) : sql`false`,
    contactIds.length ? inArray(t.zohoContactId as never, contactIds) : sql`false`,
  );

/**
 * The ledger rows of one party, as the money rules want them: their boxes account, or their 20 L account (owner,
 * 2026-12-19: never mixed, see accountShare). "all" = both, only for work that is told the exact bills.
 */
export async function partyFacts(tx: OcTx, tenantId: string, customerId: string | null, contactIds: string[], account: LedgerAccount | "all" = "sales") {
  const b = await tx.select().from(bills).where(and(eq(bills.tenantId, tenantId), ownedBy(bills, customerId, contactIds)));
  const p = await tx.select().from(payments).where(and(eq(payments.tenantId, tenantId), ownedBy(payments, customerId, contactIds)));
  const billIds = b.map((x) => x.id);
  const payIds = p.map((x) => x.id);
  const allocs =
    billIds.length || payIds.length
      ? await tx
          .select()
          .from(paymentAllocations)
          .where(
            and(
              eq(paymentAllocations.tenantId, tenantId),
              or(billIds.length ? inArray(paymentAllocations.billId, billIds) : sql`false`, payIds.length ? inArray(paymentAllocations.paymentId, payIds) : sql`false`),
            ),
          )
      : [];
  const adjs = billIds.length ? await tx.select().from(billAdjustments).where(and(eq(billAdjustments.tenantId, tenantId), inArray(billAdjustments.billId, billIds))) : [];
  const every = { bills: b, payments: p, allocations: allocs, adjustments: adjs };
  const rows = account === "all" ? every : accountShare(every, account);
  const L = {
    bills: rows.bills.map((x): LedgerBill => ({ id: x.id, number: x.number, bill_date: x.billDate, due_date: x.dueDate, total: P(x.total), cancelled: !!x.cancelledAt, order_id: x.orderId })),
    payments: rows.payments.map((x): LedgerPayment => ({ id: x.id, number: x.number, payment_date: x.paymentDate, amount: P(x.amount), cancelled: !!x.cancelledAt })),
    allocations: rows.allocations.map((a): LedgerAllocation => ({ payment_id: a.paymentId, bill_id: a.billId, amount: P(a.amount) })),
    adjustments: rows.adjustments.map((a): LedgerAdjustment => ({ bill_id: a.billId, amount: P(a.amount), adjusted_on: a.adjustedOn, kind: a.kind })),
  };
  return { rows, L };
}

// ---------- a customer's (or an unmatched Zoho contact's) account ----------

export interface TimelineItem {
  /** ISO time, or "YYYY-MM-DD" when only the date is known (rows imported from Zoho) */
  at: string;
  text: string;
  by: string | null;
  href: string | null;
}


/** The Overview timeline: bills, payments, cancellations, details changed, Zoho links. Newest first, at most 50. */
function timeline(
  rows: { bills: (typeof bills.$inferSelect)[]; payments: (typeof payments.$inferSelect)[] },
  auditRows: (typeof schema.auditLog.$inferSelect)[],
  refOf: Map<string, string>,
): TimelineItem[] {
  const rs = (s: string) => `₹${Number(s).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const out: TimelineItem[] = [];
  for (const b of rows.bills) {
    const ob = isOpeningBill(b);
    const order = b.orderId && refOf.get(b.orderId) ? ` (${refOf.get(b.orderId)})` : "";
    if (b.source === "zoho") out.push({ at: b.billDate, text: ob ? `Opening balance ${rs(b.total)}` : `Invoice ${b.number}, ${rs(b.total)}${order}`, by: "from Zoho", href: `/bills/${b.id}` });
    else out.push({ at: b.createdAt.toISOString(), text: `Bill ${b.number} made, ${rs(b.total)}${order}`, by: b.createdByName, href: `/bills/${b.id}` });
    if (b.cancelledAt) out.push({ at: b.cancelledAt.toISOString(), text: `Bill ${b.number} cancelled: ${b.cancelReason ?? ""}`, by: b.cancelledByName, href: `/bills/${b.id}` });
  }
  for (const p of rows.payments) {
    const label = p.number.startsWith("P-") ? p.number : `Payment ${p.number}`;
    if (p.source === "zoho") out.push({ at: p.paymentDate, text: `${label} received, ${rs(p.amount)}`, by: "from Zoho", href: null });
    else out.push({ at: p.createdAt.toISOString(), text: `${label} received, ${rs(p.amount)}`, by: p.createdByName, href: null });
    if (p.cancelledAt) out.push({ at: p.cancelledAt.toISOString(), text: `${label} cancelled: ${p.cancelReason ?? ""}`, by: p.cancelledByName, href: null });
  }
  for (const a of auditRows) {
    const d = a.details as Record<string, unknown>;
    const by = typeof d.by === "string" ? d.by : null;
    let text: string;
    if (a.action === "customer.add") text = "Customer added";
    else if (a.action === "customer.reminders") text = d.reminders ? "Agreed to WhatsApp reminders" : "WhatsApp reminders stopped";
    else if (a.action === "customer.update" || a.action === "customer.details") {
      // in the Edit form's order (the database keeps json keys in its own order)
      const order = Object.keys(FIELD_WORDS);
      const keys = Object.keys((d.changes as Record<string, unknown>) ?? {}).sort((x, y) => (order.indexOf(x) + 1 || 99) - (order.indexOf(y) + 1 || 99));
      text = `Details changed: ${keys.map((k) => FIELD_WORDS[k] ?? k).join(", ") || "—"}${typeof d.reason === "string" ? ` (${d.reason})` : ""}`;
    } else if (a.action === "customer.location")
      text = d.kind === "clear" ? `Shop location cleared: ${String(d.reason ?? "")}` : `Shop location saved${locationHow(d)}`;
    else if (a.action === "customer.person") text = d.active === undefined ? `Contact person added: ${String(d.person ?? "")}` : `Contact person ${String(d.person ?? "")} switched ${d.active ? "on" : "off"}`;
    else if (a.action === "customer.write_off") {
      const n = Array.isArray(d.bills) ? d.bills.length : 0;
      text = `Written off ${rs(String(d.amount ?? "0"))} (${n} bill${n === 1 ? "" : "s"}): ${String(d.reason ?? "")}`;
    } else if (a.action === "zoho.match") text = `Zoho contact "${String(d.contact ?? "")}" linked`;
    else text = `Zoho contact "${String(d.contact ?? "")}" unlinked`;
    out.push({ at: a.at.toISOString(), text, by, href: null });
  }
  // a date-only row sorts as the end of that day in India, so it lands after that day's timed rows
  const key = (t: TimelineItem) => (t.at.length === 10 ? `${t.at}T18:29:59.999Z` : t.at);
  return out.sort((x, y) => key(y).localeCompare(key(x))).slice(0, 50);
}

/** A customer's boxes account. Their 20 L account is its own page: src/server/jar-account.ts. */
export async function account(user: OcUser, party: Party, range: { from?: string; to?: string; fy?: number } = {}) {
  requireAccess(user, "account_view");
  return withTenant(user.tenantId, async (tx) => {
    const scope = await partyScope(tx, user.tenantId, party);
    const { rows, L } = await partyFacts(tx, user.tenantId, scope.customer?.id ?? null, scope.contactIds);
    const today = istToday();
    const orderIds = rows.bills.map((b) => b.orderId).filter(Boolean) as string[];
    const custOrders = scope.customer
      ? await tx.select().from(orders).where(and(eq(orders.tenantId, user.tenantId), eq(orders.customerId, scope.customer.id)))
      : orderIds.length
        ? await tx.select().from(orders).where(and(eq(orders.tenantId, user.tenantId), inArray(orders.id, orderIds)))
        : [];
    const refOf = new Map(custOrders.map((o) => [o.id, formatRef(o.refNo)]));
    const wo = writtenOffIds(L.adjustments);
    const billViews = L.bills
      .map((b) => {
        const due = billDue(b, L.allocations, L.adjustments);
        const r = rows.bills.find((x) => x.id === b.id)!;
        return {
          id: b.id,
          number: b.number,
          source: r.source,
          opening_balance: isOpeningBill(r),
          bill_date: b.bill_date,
          due_date: b.due_date,
          total: rupees(b.total),
          due: rupees(due > 0n ? due : 0n),
          status: billStatus(b, due, today, wo.has(b.id)),
          /** the write-off on this bill (owner, 2026-11-20), "0.00" = none */
          written_off: rupees(b.cancelled ? 0n : L.adjustments.filter((x) => x.bill_id === b.id && x.kind === "write_off").reduce((s, x) => s + x.amount, 0n)),
          order: b.order_id ? { id: b.order_id, ref: refOf.get(b.order_id) ?? "" } : null,
          gst_invoice_no: r.zohoGstInvoiceNo,
        };
      })
      .sort((a, b) => b.bill_date.localeCompare(a.bill_date) || b.number.localeCompare(a.number, "en", { numeric: true }));
    const billNumber = new Map(L.bills.map((b) => [b.id, b.number]));
    const paymentViews = L.payments
      .map((p) => {
        const r = rows.payments.find((x) => x.id === p.id)!;
        const unused = paymentUnused(p, L.allocations);
        return {
          id: p.id,
          number: p.number,
          source: r.source,
          payment_date: p.payment_date,
          mode: r.mode,
          reference: r.reference,
          amount: rupees(p.amount),
          unused: rupees(unused > 0n ? unused : 0n),
          cancelled: p.cancelled,
          cancel_reason: r.cancelReason,
          for_bills: [...new Set(L.allocations.filter((a) => a.payment_id === p.id).map((a) => billNumber.get(a.bill_id)).filter(Boolean) as string[])],
        };
      })
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date) || b.number.localeCompare(a.number, "en", { numeric: true }));
    const billByOrder = new Map(L.bills.filter((b) => b.order_id && !b.cancelled).map((b) => [b.order_id!, b]));
    const orderViews = custOrders
      .map((o) => {
        const b = billByOrder.get(o.id);
        const due = b ? billDue(b, L.allocations, L.adjustments) : null;
        return {
          id: o.id,
          ref: formatRef(o.refNo),
          created_at: o.createdAt.toISOString(),
          status: orderLedgerStatus(o.status, b ? { cancelled: false, due: due! } : null),
          total: o.total,
          bill: b ? { id: b.id, number: b.number, due: rupees(due! > 0n ? due! : 0n) } : null,
        };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const t = ledgerTotals(L.bills, L.payments, L.allocations, L.adjustments);
    const writtenOff = billViews.reduce((s, b) => s + paise(b.written_off), 0n);
    const st = statement(L.bills, L.payments, L.adjustments, { from: range.from && YMD.test(range.from) ? range.from : undefined, to: range.to && YMD.test(range.to) ? range.to : undefined });
    const payNumber = new Map(rows.payments.map((p) => [p.number, p]));
    const lastPayment = paymentViews.find((p) => !p.cancelled) ?? null;
    const sixMonthsAgo = shiftMonths(today, -6);
    const billed6m = L.bills.filter((b) => !b.cancelled && b.bill_date > sixMonthsAgo).reduce((s, b) => s + b.total, 0n);
    const c = scope.customer;
    const insights = await buyingAndPaying(tx, user, rows, custOrders, billByOrder, today, range.fy);
    const auditRows = await tx
      .select()
      .from(schema.auditLog)
      .where(
        and(
          eq(schema.auditLog.tenantId, user.tenantId),
          or(
            c ? and(eq(schema.auditLog.target, c.id), inArray(schema.auditLog.action, ["customer.add", "customer.update", "customer.reminders", "customer.details", "customer.location", "customer.person", "customer.write_off"])) : sql`false`,
            scope.contactIds.length ? and(inArray(schema.auditLog.target, scope.contactIds), inArray(schema.auditLog.action, ["zoho.match", "zoho.unmatch"])) : sql`false`,
          ),
        ),
      );
    return {
      party: c
        ? { kind: "customer" as const, id: c.id, name: c.name, phone: c.phone, place: c.place, active: c.active, gstin: c.gstin, state_code: c.stateCode, created_at: c.createdAt.toISOString(), created_by_name: c.createdByName }
        : { kind: "contact" as const, id: scope.contact!.id, name: scope.contact!.name, phone: scope.contact!.mobile, place: null, active: true, gstin: scope.contact!.gstin, state_code: null, created_at: null, created_by_name: null },
      /** the customer's other fields (Part 2): GST details, contact, delivery, terms; null for an unmatched Zoho contact */
      details: c
        ? {
            legal_name: c.legalName,
            gst_treatment: c.gstTreatment,
            billing_address: c.billingAddress,
            billing_city: c.billingCity,
            billing_pin: c.billingPin,
            email: c.email,
            other_phone: c.otherPhone,
            customer_type: c.customerType,
            delivery_address: c.deliveryAddress,
            delivery_landmark: c.deliveryLandmark,
            payment_terms: c.paymentTerms,
          }
        : null,
      ...(c ? await customerExtras(tx, user.tenantId, c.id) : { comments: [], persons: [], location: null }),
      zoho_names: scope.contacts.map((c) => c.name),
      contacts: scope.contacts.map((z) => ({ id: z.id, name: z.name, company: z.company, mobile: z.mobile, gstin: z.gstin, status: z.zohoStatus })),
      billed_6m: rupees(billed6m),
      insights,
      timeline: timeline(rows, auditRows, refOf),
      totals: { billed: rupees(t.billed), received: rupees(t.received), adjusted: rupees(t.adjusted), due: rupees(t.due), advance: rupees(t.advance), balance: rupees(t.balance), written_off: rupees(writtenOff) },
      last_payment: lastPayment,
      bills: billViews,
      open_bills: billViews.filter((b) => b.status !== "paid" && b.status !== "cancelled" && b.status !== "written_off").sort((x, y) => x.bill_date.localeCompare(y.bill_date) || x.number.localeCompare(y.number, "en", { numeric: true })),
      payments: paymentViews,
      // Marketing staff never see orders (the order refs on bills stay, as plain text)
      orders: can(user, "read") ? orderViews : [],
      statement: {
        opening: rupees(st.opening),
        closing: rupees(st.closing),
        rows: st.rows.map((r) => ({
          date: r.date,
          kind: r.kind,
          number: r.number,
          mode: r.kind === "payment" ? (payNumber.get(r.number)?.mode ?? null) : null,
          debit: rupees(r.debit),
          credit: rupees(r.credit),
          balance: rupees(r.balance),
        })),
      },
    };
  });
}
export type Account = Awaited<ReturnType<typeof account>>;

/**
 * The balance (billed − received − adjusted, as `ledgerTotals`; > 0 = they owe, < 0 = advance) of each listed customer,
 * their linked Zoho contacts' rows included, in four grouped queries. For the customer list (owner only).
 */
export async function listBalances(tx: OcTx, tenantId: string, customerIds: string[]): Promise<Record<string, string>> {
  if (!customerIds.length) return {};
  const links = await tx
    .select({ id: zohoContacts.id, customerId: zohoContacts.customerId })
    .from(zohoContacts)
    .where(and(eq(zohoContacts.tenantId, tenantId), inArray(zohoContacts.customerId, customerIds)));
  const contactOf = new Map(links.map((l) => [l.id, l.customerId!]));
  const contactIds = [...contactOf.keys()];
  const owner = (customerId: string | null, contactId: string | null) =>
    customerId && customerIds.includes(customerId) ? customerId : contactId ? (contactOf.get(contactId) ?? null) : null;
  const mine = <T extends { customerId: unknown; zohoContactId: unknown }>(t: T) =>
    or(inArray(t.customerId as never, customerIds), contactIds.length ? inArray(t.zohoContactId as never, contactIds) : sql`false`);
  const total = new Map<string, bigint>();
  const add = (id: string | null, v: bigint) => id && total.set(id, (total.get(id) ?? 0n) + v);
  // the boxes account only: 20 L has its own pages (owner, 2026-12-19)
  const notJar = sql`not (${JAR_BILL("bills")})`;
  const billed = await tx
    .select({ c: bills.customerId, z: bills.zohoContactId, s: sql<string>`sum(${bills.total})` })
    .from(bills)
    .where(and(eq(bills.tenantId, tenantId), isNull(bills.cancelledAt), notJar, mine(bills)))
    .groupBy(bills.customerId, bills.zohoContactId);
  for (const r of billed) add(owner(r.c, r.z), P(r.s));
  const paid = await tx
    .select({ c: payments.customerId, z: payments.zohoContactId, s: sql<string>`sum(${PAYMENT_PART("payments", "sales")})` })
    .from(payments)
    .where(and(eq(payments.tenantId, tenantId), isNull(payments.cancelledAt), mine(payments)))
    .groupBy(payments.customerId, payments.zohoContactId);
  for (const r of paid) add(owner(r.c, r.z), -P(r.s));
  const adjusted = await tx
    .select({ c: bills.customerId, z: bills.zohoContactId, s: sql<string>`sum(${billAdjustments.amount})` })
    .from(billAdjustments)
    .innerJoin(bills, and(eq(bills.id, billAdjustments.billId), eq(bills.tenantId, billAdjustments.tenantId)))
    .where(and(eq(billAdjustments.tenantId, tenantId), isNull(bills.cancelledAt), notJar, mine(bills)))
    .groupBy(bills.customerId, bills.zohoContactId);
  for (const r of adjusted) add(owner(r.c, r.z), -P(r.s));
  return Object.fromEntries([...total].map(([id, v]) => [id, rupees(v)]));
}

const istDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(d);

/**
 * "Buying & paying" (src/lib/customer-insights.ts): the facts it needs beyond the account's own rows: the lines of the
 * latest bills, and orders not billed yet with their lines. Marketing staff never see orders, so for them only bills
 * count.
 */
async function buyingAndPaying(
  tx: OcTx,
  user: OcUser,
  rows: Awaited<ReturnType<typeof partyFacts>>["rows"],
  custOrders: (typeof orders.$inferSelect)[],
  billByOrder: Map<string, LedgerBill>,
  today: string,
  fy: number | undefined,
) {
  const real = rows.bills.filter((b) => !b.cancelledAt && !isOpeningBill(b) && P(b.total) > 0n);
  // only the latest purchases need their lines (basket: 5, stopped buying: 13)
  const lastDates = new Set([...new Set(real.map((b) => b.billDate))].sort().slice(-13));
  const recentBills = real.filter((b) => lastDates.has(b.billDate));
  const bl = recentBills.length
    ? await tx.select().from(billLines).where(and(eq(billLines.tenantId, user.tenantId), inArray(billLines.billId, recentBills.map((b) => b.id))))
    : [];
  const unbilled = can(user, "read") ? custOrders.filter((o) => o.status !== "cancelled" && !billByOrder.has(o.id)) : [];
  const ol = unbilled.length ? await tx.select().from(orderLines).where(and(eq(orderLines.tenantId, user.tenantId), inArray(orderLines.orderId, unbilled.map((o) => o.id)))) : [];
  // a Zoho line not linked to a product counts as the product with the same name elsewhere on this customer's lines
  const skuByName = new Map<string, string>();
  for (const l of bl) if (l.skuId) skuByName.set(l.itemName.trim().toLowerCase(), l.skuId);
  for (const l of ol) skuByName.set(l.productName.trim().toLowerCase(), l.skuId);
  const keyOf = (skuId: string | null, name: string) => skuId ?? skuByName.get(name.trim().toLowerCase()) ?? `name:${name.trim().toLowerCase()}`;
  const billLinesById = new Map<string, InsightLine[]>();
  // free boxes (scheme) are not purchases: the usual basket and "stopped buying" count paid lines only
  for (const l of bl.filter((x) => !x.free).sort((a, b) => a.lineNo - b.lineNo))
    billLinesById.set(l.billId, [...(billLinesById.get(l.billId) ?? []), { key: keyOf(l.skuId, l.itemName), name: l.itemName, unit: l.unit, quantity: Number(l.quantity) }]);
  const unbilledOrders: InsightPurchase[] = unbilled.map((o) => ({
    date: istDate(o.createdAt),
    lines: ol.filter((l) => l.orderId === o.id && l.version === o.version && !l.free).map((l) => ({ key: keyOf(l.skuId, l.productName), name: l.productName, unit: l.unit, quantity: l.quantity })),
  }));
  return customerInsights({
    bills: rows.bills.map((b) => ({ id: b.id, bill_date: b.billDate, due_date: b.dueDate, total: P(b.total), cancelled: !!b.cancelledAt, opening: isOpeningBill(b) })),
    settles: [
      ...rows.allocations.map((a) => ({ bill_id: a.billId, amount: P(a.amount), on: a.allocatedOn })),
      ...rows.adjustments.map((a) => ({ bill_id: a.billId, amount: P(a.amount), on: a.adjustedOn })),
    ],
    billLines: billLinesById,
    unbilledOrders,
    today,
    fy,
  });
}

// ---------- the plant's Bills and Payments lists ----------

export const BILL_FILTERS = ["open", "overdue", "paid", "written_off", "cancelled", "all"] as const;
export type BillFilter = (typeof BILL_FILTERS)[number];

/** The plant's box bills. 20 L dues are never here: they have their own pages (owner, 2026-12-19). */
export async function billsList(user: OcUser, f: { show?: BillFilter; q?: string; from?: string; to?: string } = {}, limit = 200) {
  requireAccess(user, "ledger_view");
  const today = istToday();
  return withTenant(user.tenantId, async (tx) => {
    const show = f.show ?? "open";
    const q = (f.q ?? "").trim().slice(0, 100);
    const digits = q.replace(/\D/g, "");
    const rows = await tx.execute<{
      id: string; number: string; source: string; bill_date: string; due_date: string | null; total: string; due: string; cancelled: boolean;
      order_id: string | null; ref_no: number | null; name: string; customer_id: string | null; contact_id: string | null; phone: string | null; ob: boolean; gst: boolean; wo: boolean;
    }>(sql`
      with paid as (select bill_id, sum(amount) s from order_capture.payment_allocations where tenant_id = ${user.tenantId} group by bill_id),
           adj as (select bill_id, sum(amount) s, bool_or(kind = 'write_off') wo from order_capture.bill_adjustments where tenant_id = ${user.tenantId} group by bill_id),
           b as (
             select b.id, b.number, b.source, b.bill_date::text, b.due_date::text, b.total::text,
                    (b.total - coalesce(p.s, 0) - coalesce(a.s, 0)) as due_n, b.cancelled_at is not null as cancelled, coalesce(a.wo, false) as wo,
                    b.order_id, o.ref_no, coalesce(cu.name, zc.name, b.customer_name) as name, cu.id as customer_id,
                    case when cu.id is null then zc.id end as contact_id, coalesce(cu.phone, zc.mobile) as phone, b.zoho_gst_invoice_no as inv,
                    ${sql.raw(OPENING_SQL("b"))} as ob, (b.needs_gst or b.tax_total > 0 or b.zoho_gst_invoice_no is not null) as gst
               from order_capture.bills b
               left join paid p on p.bill_id = b.id
               left join adj a on a.bill_id = b.id
               left join order_capture.zoho_contacts zc on zc.tenant_id = b.tenant_id and zc.id = b.zoho_contact_id
               left join order_capture.customers cu on cu.tenant_id = b.tenant_id and cu.id = coalesce(b.customer_id, zc.customer_id)
               left join order_capture.orders o on o.tenant_id = b.tenant_id and o.id = b.order_id
              where b.tenant_id = ${user.tenantId} and not (${JAR_BILL("b")}))
      select *, greatest(due_n, 0)::numeric(18, 2)::text as due from b
       where (${show} = 'all'
              or (${show} = 'open' and not cancelled and due_n > 0)
              or (${show} = 'overdue' and not cancelled and due_n > 0 and due_date::date < ${today}::date)
              or (${show} = 'paid' and not cancelled and due_n <= 0 and not wo)
              or (${show} = 'written_off' and not cancelled and wo)
              or (${show} = 'cancelled' and cancelled))
         and (${q} = '' or number ilike ${"%" + q + "%"} or coalesce(inv, '') ilike ${"%" + q + "%"} or name ilike ${"%" + q + "%"} or (${digits} <> '' and length(${digits}) >= 4 and phone like ${"%" + digits + "%"}))
         and bill_date::date between ${f.from && YMD.test(f.from) ? f.from : "1900-01-01"}::date and ${f.to && YMD.test(f.to) ? f.to : "2999-12-31"}::date
       order by ${show === "open" || show === "overdue" ? sql`bill_date asc, number asc` : sql`bill_date desc, number desc`}
       limit ${limit + 1}`);
    const summary = await tx.execute<{ due: string; open: number; overdue: number }>(sql`
      with paid as (select bill_id, sum(amount) s from order_capture.payment_allocations where tenant_id = ${user.tenantId} group by bill_id),
           adj as (select bill_id, sum(amount) s from order_capture.bill_adjustments where tenant_id = ${user.tenantId} group by bill_id),
           d as (select b.due_date, b.total - coalesce(p.s, 0) - coalesce(a.s, 0) as due
                   from order_capture.bills b left join paid p on p.bill_id = b.id left join adj a on a.bill_id = b.id
                  where b.tenant_id = ${user.tenantId} and b.cancelled_at is null and not (${JAR_BILL("b")}))
      select coalesce(sum(due) filter (where due > 0), 0)::numeric(18, 2)::text as due, count(*) filter (where due > 0)::int as open,
             count(*) filter (where due > 0 and due_date < ${today}::date)::int as overdue from d`);
    const list = rows.rows.slice(0, limit).map((r) => {
      const due = paise(r.due);
      const fake: LedgerBill = { id: r.id, number: r.number, bill_date: r.bill_date, due_date: r.due_date, total: paise(r.total), cancelled: r.cancelled, order_id: r.order_id };
      return {
        id: r.id,
        number: r.number,
        source: r.source,
        opening_balance: r.ob,
        gst: r.gst,
        bill_date: r.bill_date,
        total: r.total,
        due: r.due,
        status: billStatus(fake, due, today, r.wo),
        order_ref: r.ref_no ? formatRef(r.ref_no) : null,
        name: r.name,
        customer_id: r.customer_id,
        contact_id: r.contact_id,
      };
    });
    // the plant's totals: owner (and support) only; Order desk sees the list, not the totals (owner, 2026-11-06)
    return { bills: list, more: rows.rows.length > limit, summary: can(user, "ledger_totals") ? summary.rows[0]! : null };
  });
}

/** Payments received in one account: the boxes (Payments), or 20 L (its own Payments page, whoever sees that tile). */
export async function paymentsList(user: OcUser, f: { q?: string; from?: string; to?: string; mode?: string; account?: LedgerAccount } = {}, limit = 200) {
  const account = f.account ?? "sales";
  requireAccess(user, account === "jar" ? "jar_payments" : "ledger_view");
  return withTenant(user.tenantId, async (tx) => {
    const q = (f.q ?? "").trim().slice(0, 100);
    const mode = ["cash", "upi", "bank", "cheque", "other"].includes(f.mode ?? "") ? f.mode! : "";
    const from = f.from && YMD.test(f.from) ? f.from : "1900-01-01";
    const to = f.to && YMD.test(f.to) ? f.to : "2999-12-31";
    const rows = await tx.execute<{
      id: string; number: string; source: string; payment_date: string; mode: string; reference: string | null; amount: string; unused: string;
      cancelled: boolean; name: string; customer_id: string | null; contact_id: string | null;
    }>(sql`
      select p.id, p.number, p.source, p.payment_date::text, p.mode, p.reference, ${PAYMENT_PART("p", account)}::numeric(18, 2)::text as amount,
             case when p.cancelled_at is null and p.account = ${account} then greatest(p.amount - coalesce((select sum(a.amount) from order_capture.payment_allocations a where a.payment_id = p.id), 0), 0) else 0 end::numeric(18, 2)::text as unused,
             p.cancelled_at is not null as cancelled, coalesce(cu.name, zc.name, p.customer_name) as name, cu.id as customer_id,
             case when cu.id is null then zc.id end as contact_id
        from order_capture.payments p
        left join order_capture.zoho_contacts zc on zc.tenant_id = p.tenant_id and zc.id = p.zoho_contact_id
        left join order_capture.customers cu on cu.tenant_id = p.tenant_id and cu.id = coalesce(p.customer_id, zc.customer_id)
       where p.tenant_id = ${user.tenantId} and ${PAYMENT_PART("p", account)} > 0
         and (${mode} = '' or p.mode = ${mode})
         and p.payment_date between ${from}::date and ${to}::date
         and (${q} = '' or p.number ilike ${"%" + q + "%"} or coalesce(cu.name, zc.name, p.customer_name) ilike ${"%" + q + "%"} or coalesce(p.reference, '') ilike ${"%" + q + "%"})
       order by p.payment_date desc, p.created_at desc
       limit ${limit + 1}`);
    const total = await tx.execute<{ n: number; sum: string }>(sql`
      select count(*)::int as n, coalesce(sum(${PAYMENT_PART("p", account)}), 0)::numeric(18, 2)::text as sum from order_capture.payments p
       where tenant_id = ${user.tenantId} and ${PAYMENT_PART("p", account)} > 0 and cancelled_at is null and (${mode} = '' or mode = ${mode}) and payment_date between ${from}::date and ${to}::date`);
    return { payments: rows.rows.slice(0, limit), more: rows.rows.length > limit, total: can(user, "ledger_totals") ? total.rows[0]! : null };
  });
}

// ---------- one bill ----------

export async function billDetail(user: OcUser, id: string) {
  requireAccess(user, "account_view");
  return withTenant(user.tenantId, async (tx) => {
    const [b] = await tx.select().from(bills).where(and(eq(bills.tenantId, user.tenantId), eq(bills.id, id)));
    if (!b) throw notFound("Bill not found");
    const lines = await tx.select().from(billLines).where(and(eq(billLines.tenantId, user.tenantId), eq(billLines.billId, id))).orderBy(billLines.lineNo);
    const allocs = await tx
      .select({ a: paymentAllocations, number: payments.number, mode: payments.mode, date: payments.paymentDate })
      .from(paymentAllocations)
      .innerJoin(payments, and(eq(payments.tenantId, paymentAllocations.tenantId), eq(payments.id, paymentAllocations.paymentId)))
      .where(and(eq(paymentAllocations.tenantId, user.tenantId), eq(paymentAllocations.billId, id)));
    const adjs = await tx.select().from(billAdjustments).where(and(eq(billAdjustments.tenantId, user.tenantId), eq(billAdjustments.billId, id)));
    const contact = b.zohoContactId ? (await tx.select().from(zohoContacts).where(and(eq(zohoContacts.tenantId, user.tenantId), eq(zohoContacts.id, b.zohoContactId))))[0] : undefined;
    const customerId = b.customerId ?? contact?.customerId ?? null;
    const customer = customerId ? (await tx.select().from(customers).where(and(eq(customers.tenantId, user.tenantId), eq(customers.id, customerId))))[0] : undefined;
    const order = b.orderId ? (await tx.select().from(orders).where(and(eq(orders.tenantId, user.tenantId), eq(orders.id, b.orderId))))[0] : undefined;
    const L: LedgerBill = { id: b.id, number: b.number, bill_date: b.billDate, due_date: b.dueDate, total: P(b.total), cancelled: !!b.cancelledAt, order_id: b.orderId };
    const due = billDue(L, allocs.map((x) => ({ payment_id: x.a.paymentId, bill_id: id, amount: P(x.a.amount) })), adjs.map((x) => ({ bill_id: id, amount: P(x.amount), adjusted_on: x.adjustedOn })));
    return {
      id: b.id,
      number: b.number,
      source: b.source,
      opening_balance: isOpeningBill(b),
      bill_date: b.billDate,
      due_date: b.dueDate,
      status: billStatus(L, due, istToday(), adjs.some((x) => x.kind === "write_off")),
      customer_name: b.customerName,
      party: customer ? { kind: "customer" as const, id: customer.id, name: customer.name } : contact ? { kind: "contact" as const, id: contact.id, name: contact.name } : null,
      order: order ? { id: order.id, ref: formatRef(order.refNo), batch_no: order.batchNo } : null,
      sub_total: b.subTotal,
      discount: b.discount,
      adjustment: b.adjustment,
      tax_total: b.taxTotal,
      total: b.total,
      due: rupees(due > 0n ? due : 0n),
      notes: b.notes,
      salesperson: b.salesperson,
      gst_invoice_no: b.zohoGstInvoiceNo,
      /** the PlantOps tax invoice number (GI1); null = not one */
      invoice_no: b.invoiceNo,
      terms: b.terms,
      vehicle: b.vehicle,
      reference_no: b.referenceNo,
      private_note: b.privateNote,
      gst: b.needsGst
        ? { gstin: b.gstin, place: b.placeOfSupply, inclusive: b.taxInclusive, cgst: b.cgst, sgst: b.sgst, igst: b.igst, sent_at: b.sentToZohoAt?.toISOString() ?? null, sent_by: b.sentToZohoByName, bill_to_name: b.billToName, bill_to_address: b.billToAddress?.replace(/\n/g, ", ") ?? null, treatment: b.gstTreatment }
        : null,
      created_by: b.createdByName,
      cancelled: b.cancelledAt ? { at: b.cancelledAt.toISOString(), by: b.cancelledByName, reason: b.cancelReason } : null,
      lines: lines.map((l) => ({ line_no: l.lineNo, item: l.itemName, sku: l.skuCode, description: l.description, quantity: l.quantity, unit: l.unit, rate: l.rate, discount: l.discount, tax: l.taxName, tax_percent: l.taxPercent, tax_amount: l.taxAmount, taxable: l.taxable, hsn: l.hsn, total: l.lineTotal, free: l.free })),
      payments: allocs
        .map((x) => ({ payment_id: x.a.paymentId, number: x.number, mode: x.mode, date: x.a.allocatedOn, amount: x.a.amount }))
        .sort((a, c) => a.date.localeCompare(c.date)),
      adjustments: adjs.map((x) => ({ kind: x.kind, amount: x.amount, reason: x.reason, date: x.adjustedOn })),
    };
  });
}
export type BillDetail = Awaited<ReturnType<typeof billDetail>>;

/** The bill of an order (for the order page): null when none. */
export async function billOfOrder(user: OcUser, orderId: string) {
  return withTenant(user.tenantId, async (tx) => {
    const [b] = await tx.select({ id: bills.id }).from(bills).where(and(eq(bills.tenantId, user.tenantId), eq(bills.orderId, orderId), isNull(bills.cancelledAt)));
    return b ? billDetail(user, b.id) : null;
  });
}

// ---------- actions ----------

const Money = z
  .string()
  .trim()
  .regex(/^\d{1,9}(\.\d{1,2})?$/, "Amount: rupees, up to 2 decimals");
const Day = z.string().regex(YMD, "Date: YYYY-MM-DD");

/** A customer's advances (money paid before, not used yet), for a new bill (src/server/bill-make.ts). */
export async function customerAdvances(tx: OcTx, tenantId: string, customerId: string, account: LedgerAccount = "sales") {
  const scope = await partyScope(tx, tenantId, { kind: "customer", id: customerId });
  const { L } = await partyFacts(tx, tenantId, customerId, scope.contactIds, account);
  return L.payments.map((p) => ({ id: p.id, number: p.number, payment_date: p.payment_date, unused: paymentUnused(p, L.allocations) }));
}

export const ReceivePaymentInput = z.object({
  customer_id: z.uuid(),
  amount: Money,
  payment_date: Day,
  mode: z.enum(["cash", "upi", "bank", "cheque", "other"]),
  reference: z.string().trim().max(100).optional(),
  note: z.string().trim().max(300).optional(),
  /** the bills it pays; none = every open bill, oldest first */
  bill_ids: z.array(z.uuid()).max(500).default([]),
  /** boxes, or 20 L: the money lowers that account's dues only, and what is left over stays there as its advance */
  account: z.enum(["sales", "jar"]).default("sales"),
});

/** Receive a payment from a customer (owner, Order desk): set against bills, the rest stays as their advance. */
export async function receivePayment(user: OcUser, input: z.input<typeof ReceivePaymentInput>) {
  requireAccess(user, "payment_receive");
  const amount = paise(input.amount);
  if (amount <= 0n) throw badRequest("Amount: more than ₹0");
  if (input.payment_date > istToday()) throw badRequest("The payment date can't be in the future.");
  return withTenant(user.tenantId, (tx) => receiveInTx(tx, user, { bill_ids: [], ...input }));
}

/** Is this customer on the 20 L list? */
export async function hasJar(tx: OcTx, tenantId: string, customerId: string) {
  const r = await tx.execute<{ id: string }>(sql`select id from order_capture.jar_customers where tenant_id = ${tenantId} and customer_id = ${customerId}::uuid limit 1`);
  return r.rows.length > 0;
}

/**
 * Receive payment inside a transaction: also used when the owner / Accounts posts a cash book collection line
 * (src/server/collections.ts), so both follow the same rules. The caller checks access and the amount.
 */
export async function receiveInTx(tx: OcTx, user: OcUser, input: Omit<z.infer<typeof ReceivePaymentInput>, "account"> & { account?: LedgerAccount }) {
  const amount = paise(input.amount);
  const into = input.account ?? "sales";
  if (into === "jar") requireAccess(user, "jar_edit");
  {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.payment'), hashtext(${user.tenantId}))`);
    const scope = await partyScope(tx, user.tenantId, { kind: "customer", id: input.customer_id });
    if (into === "jar" && !(await hasJar(tx, user.tenantId, input.customer_id))) throw badRequest(`${scope.customer!.name} isn't a 20 L customer.`);
    const { L } = await partyFacts(tx, user.tenantId, scope.customer!.id, scope.contactIds, into);
    const open = L.bills.map((b) => ({ id: b.id, number: b.number, bill_date: b.bill_date, due: billDue(b, L.allocations, L.adjustments) })).filter((b) => b.due > 0n);
    const unknown = input.bill_ids.filter((id) => !open.some((b) => b.id === id));
    if (unknown.length) throw conflict("A ticked bill is already paid or isn't this customer's. Reload the page.");
    const { allocations, unused } = allocatePayment(amount, open, input.bill_ids);
    const [{ next }] = (await tx.select({ next: sql<number>`coalesce(max(${payments.refNo}), 0)::int + 1` }).from(payments).where(eq(payments.tenantId, user.tenantId))) as [{ next: number }];
    const [p] = await tx
      .insert(payments)
      .values({
        tenantId: user.tenantId,
        source: "plantops",
        number: paymentRef(next),
        refNo: next,
        paymentDate: input.payment_date,
        customerId: scope.customer!.id,
        customerName: scope.customer!.name,
        mode: input.mode,
        reference: input.reference || null,
        amount: rupees(amount),
        note: input.note || null,
        account: into,
        createdBy: user.userId,
        createdByName: user.name,
      })
      .returning();
    if (allocations.length)
      await tx
        .insert(paymentAllocations)
        .values(allocations.map((a) => ({ tenantId: user.tenantId, paymentId: p!.id, billId: a.bill_id, amount: rupees(a.amount), allocatedOn: input.payment_date, createdBy: user.userId, createdByName: user.name })));
    const paid = allocations.map((a) => open.find((b) => b.id === a.bill_id)!.number);
    await audit(tx, user, "payment.receive", p!.id, { number: p!.number, customer: scope.customer!.name, amount: p!.amount, mode: p!.mode, bills: paid, advance: rupees(unused), ...(into === "jar" ? { account: "jar" } : {}) });
    return { account: into, customer_id: scope.customer!.id, id: p!.id, number: p!.number, amount: p!.amount, customer: scope.customer!.name, mode: p!.mode, bills: paid, advance: rupees(unused) };
  }
}

export const CancelInput = z.object({ reason: z.string().trim().min(3, "Reason: at least 3 letters").max(300) });

/** Undo what a payment paid on bills, by adding reversing rows (nothing is changed or deleted). */
export async function reverseAllocations(tx: OcTx, user: OcUser, where: { billId?: string; paymentId?: string }) {
  const rows = await tx
    .select({ paymentId: paymentAllocations.paymentId, billId: paymentAllocations.billId, s: sql<string>`sum(${paymentAllocations.amount})::text` })
    .from(paymentAllocations)
    .where(
      and(
        eq(paymentAllocations.tenantId, user.tenantId),
        where.billId ? eq(paymentAllocations.billId, where.billId) : sql`true`,
        where.paymentId ? eq(paymentAllocations.paymentId, where.paymentId) : sql`true`,
      ),
    )
    .groupBy(paymentAllocations.paymentId, paymentAllocations.billId);
  const live = rows.filter((r) => paise(r.s) !== 0n);
  if (live.length)
    await tx
      .insert(paymentAllocations)
      .values(live.map((r) => ({ tenantId: user.tenantId, paymentId: r.paymentId, billId: r.billId, amount: rupees(-paise(r.s)), allocatedOn: istToday(), createdBy: user.userId, createdByName: user.name })));
  return live.length;
}

/** Owner and Accounts (owner, 2026-11-13): cancel a bill (final). What payments paid on it goes back to those payments as advance. */
export async function cancelBill(user: OcUser, id: string, input: z.infer<typeof CancelInput>) {
  requireAccess(user, "bill_cancel");
  return withTenant(user.tenantId, async (tx) => {
    const [b] = await tx.select().from(bills).where(and(eq(bills.tenantId, user.tenantId), eq(bills.id, id))).for("update");
    if (!b) throw notFound("Bill not found");
    if (isJarBill(b)) requireAccess(user, "jar_edit");
    if (b.cancelledAt) throw conflict(`${b.number} is already cancelled.`);
    await refuseCancelIfFiled(tx, user.tenantId, b);
    const reversed = await reverseAllocations(tx, user, { billId: id });
    await tx
      .update(bills)
      .set({ cancelledAt: new Date(), cancelledBy: user.userId, cancelledByName: user.name, cancelReason: input.reason })
      .where(and(eq(bills.tenantId, user.tenantId), eq(bills.id, id)));
    await audit(tx, user, "bill.cancel", id, { number: b.number, customer: b.customerName, total: b.total, reason: input.reason, payments_freed: reversed });
    return { number: b.number, customer: b.customerName, total: b.total, reason: input.reason };
  });
}

/** Owner and Accounts (owner, 2026-11-13): cancel a payment (typed twice, cheque bounced): the bills it paid are due again. */
export async function cancelPayment(user: OcUser, id: string, input: z.infer<typeof CancelInput>) {
  requireAccess(user, "payment_cancel");
  return withTenant(user.tenantId, async (tx) => {
    const [p] = await tx.select().from(payments).where(and(eq(payments.tenantId, user.tenantId), eq(payments.id, id))).for("update");
    if (!p) throw notFound("Payment not found");
    if (!can(user, "jar_edit")) {
      // an older payment that also paid 20 L dues counts as 20 L money too
      const paidJar = await tx.execute(sql`
        select 1 from order_capture.payment_allocations a join order_capture.bills b on b.tenant_id = a.tenant_id and b.id = a.bill_id
         where a.tenant_id = ${user.tenantId} and a.payment_id = ${id}::uuid and b.source in ('opening', 'jar_month')
         group by a.bill_id having sum(a.amount) <> 0 limit 1`);
      if (p.account === "jar" || paidJar.rows.length) requireAccess(user, "jar_edit");
    }
    if (p.cancelledAt) throw conflict(`Payment ${p.number} is already cancelled.`);
    await reverseAllocations(tx, user, { paymentId: id });
    await tx
      .update(payments)
      .set({ cancelledAt: new Date(), cancelledBy: user.userId, cancelledByName: user.name, cancelReason: input.reason })
      .where(and(eq(payments.tenantId, user.tenantId), eq(payments.id, id)));
    await audit(tx, user, "payment.cancel", id, { number: p.number, customer: p.customerName, amount: p.amount, reason: input.reason });
    return { account: p.account, number: p.number, customer: p.customerName, amount: p.amount, reason: input.reason };
  });
}

export const WriteOffInput = z.object({
  /** the unpaid bills written off, each for all it still owes */
  bill_ids: z.array(z.uuid()).min(1, "Tick at least one bill").max(500),
  written_off_on: Day,
  reason: z.string().trim().min(3, "Reason: at least 3 letters").max(300),
});

/**
 * Owner (2026-11-20): write off what a customer still owes on the ticked bills ("never coming"). Each bill gets a
 * 'write_off' adjustment for its whole due, so it shows "Written off" and leaves Balance due, Receivables and every
 * total that already subtracts adjustments. Nothing is changed or deleted; there is no undo. A later payment from the
 * customer is received as usual and stays as their advance.
 */
export async function writeOff(user: OcUser, customerId: string, input: z.infer<typeof WriteOffInput>) {
  requireAccess(user, "write_off");
  if (input.written_off_on > istToday()) throw badRequest("The date can't be in the future.");
  return withTenant(user.tenantId, async (tx) => {
    // the same lock as Receive payment, so a payment and a write-off on the same bill never cross
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.payment'), hashtext(${user.tenantId}))`);
    const scope = await partyScope(tx, user.tenantId, { kind: "customer", id: customerId });
    // the ticked dues say which account it is; one write-off never mixes the two
    const { rows, L } = await partyFacts(tx, user.tenantId, scope.customer!.id, scope.contactIds, "all");
    if (new Set(rows.bills.filter((b) => input.bill_ids.includes(b.id)).map(isJarBill)).size > 1) throw badRequest("Write off boxes and 20 L separately.");
    const picked = [...new Set(input.bill_ids)].map((id) => {
      const b = L.bills.find((x) => x.id === id);
      const due = b ? billDue(b, L.allocations, L.adjustments) : 0n;
      if (!b || due <= 0n) throw conflict("A ticked bill is already paid or isn't this customer's. Reload the page.");
      if (b.bill_date > input.written_off_on) throw badRequest(`${b.number} is dated after the write-off date.`);
      return { b, due };
    });
    await tx.insert(billAdjustments).values(
      picked.map(({ b, due }) => ({
        tenantId: user.tenantId,
        billId: b.id,
        kind: "write_off" as const,
        amount: rupees(due),
        reason: input.reason,
        adjustedOn: input.written_off_on,
        createdBy: user.userId,
        createdByName: user.name,
      })),
    );
    const amount = rupees(picked.reduce((s, x) => s + x.due, 0n));
    const numbers = picked.map((x) => x.b.number);
    await audit(tx, user, "customer.write_off", scope.customer!.id, { customer: scope.customer!.name, amount, bills: numbers, on: input.written_off_on, reason: input.reason });
    return { amount, bills: numbers };
  });
}

/** Write-offs per customer (owner's customer list and New order warning): total and the latest date. */
export async function writtenOffBy(tx: OcTx, tenantId: string, customerIds: string[]): Promise<Record<string, { amount: string; on: string }>> {
  if (!customerIds.length) return {};
  const rows = await tx.execute<{ customer_id: string; amount: string; on: string }>(sql`
    select coalesce(b.customer_id, zc.customer_id) as customer_id, sum(j.amount)::numeric(18, 2)::text as amount, max(j.adjusted_on)::text as on
      from order_capture.bill_adjustments j
      join order_capture.bills b on b.tenant_id = j.tenant_id and b.id = j.bill_id and b.cancelled_at is null
      left join order_capture.zoho_contacts zc on zc.tenant_id = b.tenant_id and zc.id = b.zoho_contact_id
     where j.tenant_id = ${tenantId} and j.kind = 'write_off' and not (${JAR_BILL("b")})
       and coalesce(b.customer_id, zc.customer_id) in (${sql.join(customerIds.map((id) => sql`${id}::uuid`), sql`, `)})
     group by 1`);
  return Object.fromEntries(rows.rows.map((r) => [r.customer_id, { amount: r.amount, on: r.on }]));
}

/** Reports → Receivables → Written off: every write-off save, newest first (owner; support reads). */
export async function writeOffsReport(user: OcUser, range: { from: string; to: string }) {
  requireAccess(user, "reports");
  return withTenant(user.tenantId, async (tx) => {
    const rows = await tx.execute<{ on: string; customer_id: string | null; contact_id: string | null; name: string; by: string; reason: string; bills: string; amount: string }>(sql`
      select j.adjusted_on::text as on, cu.id as customer_id, case when cu.id is null then zc.id end as contact_id,
             coalesce(cu.name, zc.name, b.customer_name) as name, j.created_by_name as by, j.reason,
             string_agg(b.number, ', ' order by b.bill_date, b.number) as bills, sum(j.amount)::numeric(18, 2)::text as amount
        from order_capture.bill_adjustments j
        join order_capture.bills b on b.tenant_id = j.tenant_id and b.id = j.bill_id and b.cancelled_at is null
        left join order_capture.zoho_contacts zc on zc.tenant_id = b.tenant_id and zc.id = b.zoho_contact_id
        left join order_capture.customers cu on cu.tenant_id = b.tenant_id and cu.id = coalesce(b.customer_id, zc.customer_id)
       where j.tenant_id = ${user.tenantId} and j.kind = 'write_off' and not (${JAR_BILL("b")}) and j.adjusted_on between ${range.from}::date and ${range.to}::date
       group by j.created_at, j.adjusted_on, cu.id, zc.id, coalesce(cu.name, zc.name, b.customer_name), j.created_by_name, j.reason
       order by j.adjusted_on desc, j.created_at desc`);
    const total = rows.rows.reduce((s, r) => s + paise(r.amount), 0n);
    return { rows: rows.rows, total: rupees(total) };
  });
}

export const GstInput = z.object({ zoho_gst_invoice_no: z.string().trim().max(40) });

/** Owner, Order desk: the Zoho GST invoice no. made for this bill (blank removes it). */
export async function setGstInvoice(user: OcUser, id: string, input: z.infer<typeof GstInput>) {
  requireAccess(user, "bill_make");
  return withTenant(user.tenantId, async (tx) => {
    const [b] = await tx.select().from(bills).where(and(eq(bills.tenantId, user.tenantId), eq(bills.id, id)));
    if (!b) throw notFound("Bill not found");
    if (b.cancelledAt) throw conflict(`${b.number} is cancelled.`);
    const value = input.zoho_gst_invoice_no || null;
    if (value === b.zohoGstInvoiceNo) return { ok: true };
    await tx.update(bills).set({ zohoGstInvoiceNo: value }).where(and(eq(bills.tenantId, user.tenantId), eq(bills.id, id)));
    await audit(tx, user, "bill.gst_invoice", id, { number: b.number, from: b.zohoGstInvoiceNo, to: value });
    return { ok: true };
  });
}

/** For "Undo delivered": an order with an open bill keeps its delivery until the bill is cancelled. */
export async function openBillNumber(tx: OcTx, tenantId: string, orderId: string) {
  const [b] = await tx.select({ number: bills.number }).from(bills).where(and(eq(bills.tenantId, tenantId), eq(bills.orderId, orderId), isNull(bills.cancelledAt)));
  return b?.number ?? null;
}

// ---------- CSV (owner) ----------

export async function billsCsvRows(user: OcUser) {
  requireAccess(user, "ledger_export");
  const { bills: list } = await billsList(user, { show: "all" }, 100_000);
  return [
    ["Bill", "Source", "Date", "Customer", "Order", "Total", "Due", "Status"],
    ...list.map((b) => [b.number, b.opening_balance ? "Zoho opening balance" : b.source === "zoho" ? "Zoho" : "PlantOps", b.bill_date, b.name, b.order_ref ?? "", b.total, b.due, b.status]),
  ];
}

export async function paymentsCsvRows(user: OcUser) {
  requireAccess(user, "ledger_export");
  const { payments: list } = await paymentsList(user, {}, 100_000);
  return [
    ["Payment", "Source", "Date", "Customer", "Mode", "Reference", "Amount", "Unused", "Cancelled"],
    ...list.map((p) => [p.number, p.source === "zoho" ? "Zoho" : "PlantOps", p.payment_date, p.name, p.mode, p.reference ?? "", p.amount, p.unused, p.cancelled ? "yes" : ""]),
  ];
}

export async function statementCsvRows(user: OcUser, party: Party, range: { from?: string; to?: string }) {
  const a = await account(user, party, range);
  return [
    [`Statement: ${a.party.name}`, range.from ?? "", range.to ?? ""],
    ["Date", "What", "Number", "Mode", "Bill", "Paid", "Balance"],
    ["", "Opening balance", "", "", "", "", a.statement.opening],
    ...a.statement.rows.map((r) => [r.date, r.kind === "bill" ? "Bill" : r.kind === "payment" ? "Payment" : r.kind === "write_off" ? "Written off" : "Settled (adjustment)", r.number, r.mode ?? "", r.kind === "bill" ? r.debit : "", r.kind === "bill" ? "" : r.credit, r.balance]),
  ];
}
