// The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md): Sales' part. Two records, both append-only: the audit log
// (bills, payments, customers, rates, cash book, purchases, ... in the same sentences as Recent changes) and each order's
// history (new, changed, delivered, undone, cancelled, notes). The WhatsApp bot's reads, calls marked Attended and Drop
// logins stay out, like on Recent changes; a bot order is its order's "New order" line.
import { and, eq, gte, inArray, lt, notLike } from "drizzle-orm";
import type { ActivityEntry } from "@plantops/types";
import { auditEntry } from "@plantops/module-kit/activity";
import { describeChange } from "@/lib/changes";
import { orderRef } from "@/lib/order-flow";
import { schema, withTenant } from "./db";

const { auditLog, orderEvents, orders, payments } = schema;

const BILL_LINK = new Set(["bill.make", "bill.cancel", "bill.edit", "bill.gst_invoice", "bill.link", "bill.unlink"]);
const CUSTOMER_LINK = new Set(["customer.add", "customer.brands", "customer.details", "customer.location", "customer.person", "customer.update", "customer.write_off"]);

/** One order history row in words; `flag` for a change after saving, an undone delivery and a cancel. */
export function orderEventEntry(e: { kind: string; version: number; text: string | null; batchNo: string | null; createdBy: string; createdByName: string; createdAt: Date }, o: { id: string; refNo: number; customerName: string; customerPlace: string }): ActivityEntry {
  const ref = orderRef(o.refNo);
  const who = `${o.customerName}${o.customerPlace ? `, ${o.customerPlace}` : ""}`;
  const words: Record<string, string> = {
    created: `New order ${ref} for ${who}`,
    changed: `Changed order ${ref} for ${who} (version ${e.version})`,
    delivered: `Delivered order ${ref} to ${who}${e.batchNo ? ` (batch ${e.batchNo})` : ""}`,
    undelivered: `Undid the delivery of order ${ref} for ${who}`,
    cancelled: `Cancelled order ${ref} for ${who}`,
    note: `Note on order ${ref} (${who}): ${e.text ?? ""}`,
  };
  const reasoned = e.kind === "undelivered" || e.kind === "cancelled";
  return {
    at: e.createdAt.toISOString(),
    by: e.createdByName || "Someone",
    user_id: e.createdBy,
    text: words[e.kind] ?? `Order ${ref}: ${e.kind}`,
    flag: e.kind === "changed" || reasoned,
    reason: reasoned && e.text?.trim() ? e.text.trim().slice(0, 500) : null,
    link: `/o/${o.id}`,
  };
}

export function salesActivity(tenantId: string, start: Date, end: Date): Promise<ActivityEntry[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.tenantId, tenantId), gte(auditLog.at, start), lt(auditLog.at, end), notLike(auditLog.action, "bot.%"), notLike(auditLog.action, "call.%"), notLike(auditLog.action, "app.%")));
    const paymentIds = rows.filter((r) => r.action.startsWith("payment.") && r.target).map((r) => r.target!);
    const payCustomer = new Map(
      paymentIds.length ? (await tx.select({ id: payments.id, customerId: payments.customerId }).from(payments).where(and(eq(payments.tenantId, tenantId), inArray(payments.id, paymentIds)))).map((p) => [p.id, p.customerId]) : [],
    );
    const linkFor = (action: string, target: string | null): string | null => {
      if (!target) return null;
      if (BILL_LINK.has(action)) return `/bills/${target}`;
      if (CUSTOMER_LINK.has(action)) return `/customers/${target}`;
      if (action.startsWith("payment.")) {
        const c = payCustomer.get(target);
        return c ? `/customers/${c}` : null;
      }
      return null;
    };
    const audit = rows.map((r) => auditEntry(r, describeChange(r.action, r.details), linkFor(r.action, r.target)));
    const events = await tx
      .select({ e: orderEvents, o: { id: orders.id, refNo: orders.refNo, customerName: orders.customerName, customerPlace: orders.customerPlace } })
      .from(orderEvents)
      .innerJoin(orders, and(eq(orders.id, orderEvents.orderId), eq(orders.tenantId, orderEvents.tenantId)))
      .where(and(eq(orderEvents.tenantId, tenantId), gte(orderEvents.createdAt, start), lt(orderEvents.createdAt, end)));
    return [...audit, ...events.map(({ e, o }) => orderEventEntry(e, o))];
  });
}
