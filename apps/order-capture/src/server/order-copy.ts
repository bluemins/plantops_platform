// "Order again" (owner, 2026-12-05; mock-up https://claude.ai/artifact/UCX2GoVzD6BXz1ZtdnQK72): New order opened from an
// old order, filled with its customer and its charged products and quantities. Owner's choices:
//   * rates are today's (the customer's last rate, else the Rates default), never the old order's: prices change;
//   * free boxes and the old note are not copied; the note says only "Copied from O-0123";
//   * only people who may enter orders (owner, Order desk), from a pending or delivered order;
//   * a product switched off since, or not one of the brands the customer buys, is left out and named.
// Nothing is saved here: staff check the form and press Save, which gets a new order number and keeps every New order
// rule (one pending order per customer, the customer switched on, …).
import { and, eq } from "drizzle-orm";
import { brandKey } from "@/lib/product-picker";
import { formatRef } from "@/lib/ref";
import { requireAccess } from "./access";
import { savedBrands } from "./customer-brands";
import { schema, withTenant } from "./db";
import type { RateView } from "./rates";
import type { OcUser } from "./session";

const { orders, orderLines, customers } = schema;

export type OrderCopy = {
  from_id: string;
  from_ref: string;
  from_at: string;
  /** the customer's phone now (the order keeps the phone it was entered with) */
  phone: string;
  lines: { sku_id: string; quantity: number; old_rate: string }[];
  /** "BM 2L (switched off)" */
  skipped: string[];
};

/** Orders that can be copied: not cancelled (owner: pending and delivered). */
export const copyable = (status: string) => status === "pending" || status === "delivered";

/** The old order as New order should start; null when it can't be copied (not found, cancelled, unknown id). */
export async function orderCopy(user: OcUser, orderId: string, products: RateView[]): Promise<OrderCopy | null> {
  requireAccess(user, "enter");
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  return withTenant(user.tenantId, async (tx) => {
    const [o] = await tx
      .select({ id: orders.id, refNo: orders.refNo, status: orders.status, version: orders.version, customerId: orders.customerId, at: orders.createdAt, phone: customers.phone })
      .from(orders)
      .innerJoin(customers, and(eq(customers.tenantId, orders.tenantId), eq(customers.id, orders.customerId)))
      .where(and(eq(orders.tenantId, user.tenantId), eq(orders.id, orderId)));
    if (!o || !copyable(o.status)) return null;
    const rows = await tx
      .select({ skuId: orderLines.skuId, name: orderLines.productName, quantity: orderLines.quantity, rate: orderLines.rate })
      .from(orderLines)
      .where(and(eq(orderLines.tenantId, user.tenantId), eq(orderLines.orderId, o.id), eq(orderLines.version, o.version), eq(orderLines.free, false)))
      .orderBy(orderLines.lineNo);
    const theirs = (await savedBrands(tx, user.tenantId, o.customerId)).brands.map(brandKey);
    const lines: OrderCopy["lines"] = [];
    const skipped: string[] = [];
    for (const r of rows) {
      const p = products.find((x) => x.sku_id === r.skuId);
      if (!p) skipped.push(`${r.name} (switched off)`);
      else if (theirs.length > 0 && !theirs.includes(brandKey(p.brand))) skipped.push(`${r.name} (not one of their brands)`);
      else lines.push({ sku_id: r.skuId, quantity: r.quantity, old_rate: r.rate });
    }
    return { from_id: o.id, from_ref: formatRef(o.refNo), from_at: o.at.toISOString(), phone: o.phone, lines, skipped };
  });
}
