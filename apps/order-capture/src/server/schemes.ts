// Schemes (Bluemins Connect 0.8; owner, 2026-12-18; migration 0039): "Bluemins 1L: 2 free on every 24 boxes, till 31 Jan".
//   * The owner sets one per product and customer type at a time (Rates → Schemes): every N paid boxes of that product
//     in one order → M free, for the types ticked (owner 2026-12-18: "will differ as per customer type"). A shop sees a
//     scheme, and gets its free boxes, only once its type is known (the type it gave in the app, else Sales' own). A saved scheme never changes; "End now" ends it (the only update the table allows), then a new one.
//   * Shown on the app's Home and order screen to Standard and new shops; Elite never (owner).
//   * On an app order of such a shop the free boxes are added by themselves when it is saved (owner: automatically),
//     as free lines worth the line's rate. Staff and WhatsApp orders are not touched (my recommendation, on the mock-up).
import { and, arrayContains, arrayOverlaps, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { requireAccess } from "./access";
import { audit } from "./audit";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, conflict, notFound } from "./http";
import { activeProducts } from "./rates";
import type { OcUser } from "./session";
import { BUSINESS_TYPES, BUSINESS_WORD, businessTypeOf, type BusinessType } from "./schema";

const { schemes } = schema;
const IST = "Asia/Kolkata";
export const istToday = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(d);

export interface ActiveScheme {
  id: string;
  sku_id: string;
  every: number;
  free: number;
  ends_on: string;
}

/** Free boxes a paid quantity earns: every 24 → 2 (48 → 4; 23 → 0). */
export const schemeFree = (qty: number, s: { every: number; free: number }) => Math.floor(qty / s.every) * s.free;

/** A shop's customer type for schemes: Sales' type when it is one of the business kinds, else null (not told yet). */
export async function shopType(tx: OcTx, tenantId: string, customerId: string): Promise<BusinessType | null> {
  const [c] = await tx.select({ t: schema.customers.customerType }).from(schema.customers).where(and(eq(schema.customers.tenantId, tenantId), eq(schema.customers.id, customerId)));
  return businessTypeOf(c?.t);
}

const running = (tenantId: string, today: string) => and(eq(schemes.tenantId, tenantId), isNull(schemes.endedAt), lte(schemes.startsOn, today), gte(schemes.endsOn, today));

/** The schemes running today for this customer type, one per product. No type = none. */
export async function activeSchemes(tx: OcTx, tenantId: string, today: string, type: BusinessType | null): Promise<Map<string, ActiveScheme>> {
  if (!type) return new Map();
  const rows = await tx
    .select()
    .from(schemes)
    .where(and(running(tenantId, today), arrayContains(schemes.customerTypes, [type])))
    .orderBy(asc(schemes.createdAt));
  return new Map(rows.map((r) => [r.skuId, { id: r.id, sku_id: r.skuId, every: r.everyQty, free: r.freeQty, ends_on: r.endsOn }]));
}

/** Switched-on customers per business type (null = no business type yet: they see no scheme), for the Schemes page. */
export async function typeCounts(user: OcUser): Promise<Map<BusinessType | null, number>> {
  requireAccess(user, "schemes_view");
  return withTenant(user.tenantId, async (tx) => {
    const rows = await tx
      .select({ t: schema.customers.customerType, n: sql<number>`count(*)::int` })
      .from(schema.customers)
      .where(and(eq(schema.customers.tenantId, user.tenantId), eq(schema.customers.active, true)))
      .groupBy(schema.customers.customerType);
    const out = new Map<BusinessType | null, number>();
    for (const r of rows) {
      const k = businessTypeOf(r.t);
      out.set(k, (out.get(k) ?? 0) + r.n);
    }
    return out;
  });
}

/** Products with a scheme running today for any type (to ask a shop without a type for it). */
export async function runningSchemeProducts(tx: OcTx, tenantId: string, today = istToday()): Promise<Set<string>> {
  const rows = await tx.select({ sku: schemes.skuId }).from(schemes).where(running(tenantId, today));
  return new Set(rows.map((r) => r.sku));
}

/** The scheme's free lines for an order's paid lines (one per product that earns some). */
export function schemeLines(lines: { sku_id: string; quantity: number; rate: string; free?: boolean }[], active: Map<string, ActiveScheme>) {
  return lines.flatMap((l) => {
    const s = !l.free ? active.get(l.sku_id) : undefined;
    const n = s ? schemeFree(l.quantity, s) : 0;
    return s && n > 0 ? [{ sku_id: l.sku_id, quantity: n, rate: l.rate, free: true as const, scheme: s }] : [];
  });
}

// ---------- the owner's page ----------
export interface SchemeRow {
  id: string;
  sku_id: string;
  product: string;
  every: number;
  free: number;
  starts_on: string;
  ends_on: string;
  types: BusinessType[];
  by: string;
  at: string;
  ended: { by: string; at: string } | null;
  state: "running" | "later" | "over" | "ended";
}

export async function listSchemes(user: OcUser, today = istToday()): Promise<SchemeRow[]> {
  requireAccess(user, "schemes_view");
  const names = new Map((await activeProducts(user.tenantId)).map((p) => [p.id, p.name]));
  return withTenant(user.tenantId, async (tx) => {
    const rows = await tx.select().from(schemes).where(eq(schemes.tenantId, user.tenantId)).orderBy(asc(schemes.startsOn), asc(schemes.createdAt));
    return rows
      .map((r): SchemeRow => ({
        id: r.id,
        sku_id: r.skuId,
        product: names.get(r.skuId) ?? "(product switched off)",
        every: r.everyQty,
        free: r.freeQty,
        starts_on: r.startsOn,
        ends_on: r.endsOn,
        types: r.customerTypes,
        by: r.createdByName,
        at: r.createdAt.toISOString(),
        ended: r.endedAt ? { by: r.endedByName!, at: r.endedAt.toISOString() } : null,
        state: r.endedAt ? "ended" : r.endsOn < today ? "over" : r.startsOn > today ? "later" : "running",
      }))
      .reverse();
  });
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
export const SchemeInput = z
  .object({
    sku_id: z.uuid(),
    every: z.number().int().min(1).max(200),
    free: z.number().int().min(1).max(50),
    starts_on: z.string().regex(YMD),
    ends_on: z.string().regex(YMD),
    customer_types: z.array(z.enum(BUSINESS_TYPES)).min(1, "Tick at least one customer type").max(7),
  })
  .strict();

/** Owner: a new scheme. Refused when the product already has one running or starting on overlapping days. */
export async function addScheme(user: OcUser, input: z.infer<typeof SchemeInput>, today = istToday()) {
  requireAccess(user, "schemes");
  if (input.ends_on < input.starts_on) throw badRequest("The last day is before the first day");
  if (input.ends_on < today) throw badRequest("The last day has already passed");
  if (input.free >= input.every * 2) throw badRequest("That gives more free boxes than paid ones. Check the numbers.");
  const product = (await activeProducts(user.tenantId)).find((p) => p.id === input.sku_id);
  if (!product) throw badRequest("Pick an active product");
  const types = [...new Set(input.customer_types)];
  return withTenant(user.tenantId, async (tx) => {
    await tx.execute(sqlLock(user.tenantId));
    const open = await tx.select().from(schemes).where(and(eq(schemes.tenantId, user.tenantId), eq(schemes.skuId, input.sku_id), isNull(schemes.endedAt), gte(schemes.endsOn, input.starts_on), lte(schemes.startsOn, input.ends_on), arrayOverlaps(schemes.customerTypes, types)));
    if (open.length) throw conflict(`${product.name} already has a scheme on those days for ${open.flatMap((o) => o.customerTypes).filter((t) => types.includes(t)).map((t) => BUSINESS_WORD[t]).join(", ")}. End it first.`);
    const [row] = await tx
      .insert(schemes)
      .values({ tenantId: user.tenantId, skuId: input.sku_id, everyQty: input.every, freeQty: input.free, startsOn: input.starts_on, endsOn: input.ends_on, customerTypes: types, createdBy: user.userId, createdByName: user.name })
      .returning({ id: schemes.id });
    await audit(tx, user, "scheme.add", row!.id, { product: product.name, every: input.every, free: input.free, from: input.starts_on, till: input.ends_on, types });
    return { id: row!.id };
  });
}

/** Owner: End now (the only change a scheme ever gets). */
export async function endScheme(user: OcUser, id: string) {
  requireAccess(user, "schemes");
  const names = new Map((await activeProducts(user.tenantId)).map((p) => [p.id, p.name]));
  return withTenant(user.tenantId, async (tx) => {
    const [r] = await tx.select().from(schemes).where(and(eq(schemes.tenantId, user.tenantId), eq(schemes.id, id))).for("update");
    if (!r) throw notFound("Scheme not found");
    if (r.endedAt) return { changed: false };
    await tx.update(schemes).set({ endedAt: new Date(), endedByName: user.name }).where(and(eq(schemes.tenantId, user.tenantId), eq(schemes.id, id)));
    await audit(tx, user, "scheme.end", id, { product: names.get(r.skuId) ?? "", every: r.everyQty, free: r.freeQty });
    return { changed: true };
  });
}

const sqlLock = (tenantId: string) => sql`select pg_advisory_xact_lock(hashtext('order_capture.schemes'), hashtext(${tenantId}))`;
