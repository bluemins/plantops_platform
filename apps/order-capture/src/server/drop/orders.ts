// Bluemins Connect 0.7: a shop orders in the app (owner, 2026-12-18; docs/CONNECT_VERSION_PLAN.md "Owner's new list";
// mock-up https://claude.ai/artifact/WEtFYpwkNzgmF3s8tz7hUF). Elite and Standard alike.
//   * the order form: the plant's active products of the shop's brands (name, size, pack, unit; never a rate), the
//     boxes of its last delivered order ("Order again"), the days it may ask for, and its pending order if it has one
//   * the save goes through `saveOrder` like staff and WhatsApp orders: one transaction under the plant's lock, the
//     next O-number, the request key makes a repeat return the same order. Each line gets the rate staff would see
//     pre-filled (the customer's last rate, else the Rates default, else 0), so staff and the bill work as usual
//   * one pending order per shop: a second one is refused with "call us to change it" (409 order_pending)
//   * the day: from tomorrow (after the plant's cut-off, default 16:00 India time, from the day after), never a weekday
//     in `no_delivery_days` (default Sunday), six days offered; + morning / afternoon / any time (owner: as recommended)
//   * the answer and the form are built field by field: products, sizes, units, boxes, the O-number and the day. No
//     rates, amounts, staff names or other shops (owner 2026-12-18: "always cautious on what goes to the app")
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { NotificationInput } from "@plantops/types";
import { brandKey, sizeLabel } from "@/lib/brand";
import { packText } from "@/lib/rates";
import { formatRef } from "@/lib/ref";
import { wantedText, type WantedHalf } from "@/lib/wanted";
import { schema, withTenant, type OcTx } from "../db";
import { kit } from "../kit";
import { newOrderNotification } from "../notify";
import { lastRates, pendingOrderOf, saveOrder, type OrderBy, type SavedOrder } from "../orders";
import { activeProducts, effectiveRates } from "../rates";
import { activeSchemes, schemeLines, shopType } from "../schemes";
import { DropError, dropLimit } from "./api";
import type { DropApp } from "./config";
import { productMatcher } from "./products";
import type { AppSession } from "./session";

const { auditLog, customers, orderLines, orders } = schema;

export const APP_QTY_MAX = 200;
export const APP_NOTE_MAX = 200;
export const DAYS_OFFERED = 6;
export const HALVES: WantedHalf[] = ["morning", "afternoon", "any"];

const IST = "Asia/Kolkata";
const istDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(d);
const istClock = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
function addDays(ymd: string, n: number) {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const weekday = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();

/** The days the app offers now: six days from tomorrow (the day after once past the cut-off), skipping closed days. */
export function deliveryDays(app: Pick<DropApp, "orderCutoff" | "noDeliveryDays">, now = new Date()) {
  const today = istDate(now);
  const tomorrow = addDays(today, 1);
  let day = istClock(now) >= app.orderCutoff ? addDays(today, 2) : tomorrow;
  const days: { date: string; tomorrow: boolean }[] = [];
  for (let i = 0; i < 14 && days.length < DAYS_OFFERED; i++, day = addDays(day, 1)) {
    if (!app.noDeliveryDays.includes(weekday(day))) days.push({ date: day, tomorrow: day === tomorrow });
  }
  return days;
}

type ShopLine = { product: string; size: string; unit: string; qty: number; free: number };

/** The active products of the shop's brands, in the order of its brands, then by size. */
async function offered(tx: OcTx, s: AppSession) {
  const t = s.app.tenantId;
  const products = await activeProducts(t);
  const { of } = await productMatcher(tx, t, products);
  const rates = new Map((await effectiveRates(tx, t, products)).map((r) => [r.sku_id, r]));
  const order = s.brands.map(brandKey);
  return products
    .map((p) => ({ p, brand: of({ sku_id: p.id, name: p.name })?.brand ?? "" }))
    .filter((x) => order.includes(brandKey(x.brand)))
    .sort((a, b) => order.indexOf(brandKey(a.brand)) - order.indexOf(brandKey(b.brand)) || b.p.volume_ml - a.p.volume_ml || a.p.name.localeCompare(b.p.name))
    .map(({ p, brand }) => ({ sku: p, brand, unit: rates.get(p.id)!.unit, defaultRate: rates.get(p.id)!.default_rate }));
}

/** An order's current lines for the shop (only products it is offered): boxes and free boxes per product (0.8). */
async function shopLines(tx: OcTx, tenantId: string, o: { id: string; version: number }, offeredIds: Map<string, { name: string; size: string }>): Promise<ShopLine[]> {
  const ls = await tx
    .select()
    .from(orderLines)
    .where(and(eq(orderLines.tenantId, tenantId), eq(orderLines.orderId, o.id), eq(orderLines.version, o.version)))
    .orderBy(orderLines.lineNo);
  const out = new Map<string, ShopLine>();
  for (const l of ls.filter((x) => offeredIds.has(x.skuId))) {
    const row = out.get(l.skuId) ?? { product: offeredIds.get(l.skuId)!.name, size: offeredIds.get(l.skuId)!.size, unit: l.unit, qty: 0, free: 0 };
    if (l.free) row.free += l.quantity;
    else {
      row.qty += l.quantity;
      row.unit = l.unit;
    }
    out.set(l.skuId, row);
  }
  return [...out.values()];
}

export type AppPending = { ref: string; wanted_date: string | null; wanted_half: WantedHalf | null; lines: ShopLine[] };

async function pendingOf(tx: OcTx, s: AppSession, ids: Map<string, { name: string; size: string }>): Promise<AppPending | null> {
  const p = await pendingOrderOf(tx, s.app.tenantId, s.customerId);
  if (!p) return null;
  const [o] = await tx.select().from(orders).where(and(eq(orders.tenantId, s.app.tenantId), eq(orders.id, p.id)));
  return { ref: p.ref, wanted_date: o!.wantedDate, wanted_half: o!.wantedHalf, lines: await shopLines(tx, s.app.tenantId, o!, ids) };
}

export type OrderForm = {
  products: { sku_id: string; name: string; size: string; pack: string; unit: string; brand: string }[];
  /** "Order again": boxes per product of the last delivered order (offered products only) */
  last: { date: string; boxes: Record<string, number> } | null;
  days: { date: string; tomorrow: boolean }[];
  halves: WantedHalf[];
  max_qty: number;
  cutoff: string;
  pending: AppPending | null;
  /** 0.8: the schemes running today on these products (Standard and new shops; Elite never: empty) */
  schemes: AppScheme[];
};

export type AppScheme = { sku_id: string; product: string; every: number; free: number; ends_on: string };

/** The schemes a shop sees: running today, on its products; none for Elite (owner, 2026-12-18). */
export async function shopSchemes(tx: OcTx, s: AppSession, list: { sku: { id: string; name: string } }[], now = new Date()): Promise<AppScheme[]> {
  if (s.tier === "elite") return [];
  // only the shop's own customer type's schemes; no type told yet = none (owner, 2026-12-18)
  const active = await activeSchemes(tx, s.app.tenantId, istDate(now), await shopType(tx, s.app.tenantId, s.customerId));
  return list.flatMap((x) => {
    const sc = active.get(x.sku.id);
    return sc ? [{ sku_id: x.sku.id, product: x.sku.name, every: sc.every, free: sc.free, ends_on: sc.ends_on }] : [];
  });
}

export async function orderForm(s: AppSession, now = new Date()): Promise<OrderForm> {
  const t = s.app.tenantId;
  return withTenant(t, async (tx) => {
    const list = await offered(tx, s);
    const ids = new Map(list.map((x) => [x.sku.id, { name: x.sku.name, size: sizeLabel(x.sku.volume_ml) }]));
    const [last] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.tenantId, t), eq(orders.customerId, s.customerId), eq(orders.status, "delivered")))
      .orderBy(desc(orders.deliveredAt), desc(orders.refNo))
      .limit(1);
    let lastBoxes: OrderForm["last"] = null;
    if (last) {
      const ls = await tx
        .select()
        .from(orderLines)
        .where(and(eq(orderLines.tenantId, t), eq(orderLines.orderId, last.id), eq(orderLines.version, last.version), eq(orderLines.free, false)));
      const boxes: Record<string, number> = {};
      for (const l of ls) if (ids.has(l.skuId)) boxes[l.skuId] = Math.min(APP_QTY_MAX, (boxes[l.skuId] ?? 0) + l.quantity);
      if (Object.keys(boxes).length) lastBoxes = { date: istDate(last.deliveredAt ?? last.statusChangedAt), boxes };
    }
    return {
      products: list.map((x) => ({ sku_id: x.sku.id, name: x.sku.name, size: sizeLabel(x.sku.volume_ml), pack: packText(x.sku, x.unit), unit: x.unit, brand: x.brand })),
      last: lastBoxes,
      days: deliveryDays(s.app, now),
      halves: HALVES,
      max_qty: APP_QTY_MAX,
      cutoff: s.app.orderCutoff,
      pending: await pendingOf(tx, s, ids),
      schemes: await shopSchemes(tx, s, list, now),
    };
  });
}

// App 0.7–0.9.0 sends each line's boxes as `qty`; 0.9.1 and later send `quantity`. Both are taken.
const appSku = z.uuid();
const appQty = z.number().int().min(1).max(APP_QTY_MAX);
const AppLine = z.union([
  z.object({ sku_id: appSku, qty: appQty }).strict().transform((l) => ({ sku_id: l.sku_id, quantity: l.qty })),
  z.object({ sku_id: appSku, quantity: appQty }).strict(),
]);

export const AppOrderInput = z
  .object({
    request_key: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
    lines: z
      .array(AppLine)
      .min(1)
      .max(20)
      .refine((ls) => new Set(ls.map((l) => l.sku_id)).size === ls.length),
    wanted_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    wanted_half: z.enum(HALVES),
    note: z.string().max(APP_NOTE_MAX).optional(),
  })
  .strict();

/** The shop's note as staff see it: one line, no control characters; empty = none. */
export function appNote(note: string | undefined) {
  const n = (note ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return n || null;
}

/** History: "Free boxes from the scheme: 4 × Bluemins 1L (2 on every 24)". */
export const schemeNote = (fs: { product: string; qty: number; every: number; free: number }[]) =>
  `Free boxes from the scheme: ${fs.map((f) => `${f.qty} × ${f.product} (${f.free} on every ${f.every})`).join(", ")}`.slice(0, 300);

export type AppOrderAnswer = { created: boolean; ref: string; wanted_date: string; wanted_half: WantedHalf; lines: ShopLine[] };

const appBy = (s: AppSession): OrderBy => ({ userId: s.sessionId, name: s.app.name });

export async function appCreateOrder(s: AppSession, input: z.infer<typeof AppOrderInput>, now = new Date()): Promise<{ order: SavedOrder; answer: AppOrderAnswer }> {
  dropLimit(`drop-order:${s.customerId}`, 10, 60 * 60_000);
  const t = s.app.tenantId;
  if (!deliveryDays(s.app, now).some((d) => d.date === input.wanted_date)) throw new DropError(409, "not_offered", "That day can't be chosen any more. Please pick another day.");
  const products = await activeProducts(t);
  if (!products.length) throw new DropError(503, "unavailable", "Please try again in a minute");
  const prepared = await withTenant(t, async (tx) => {
    const list = await offered(tx, s);
    const byId = new Map(list.map((x) => [x.sku.id, x]));
    for (const l of input.lines) if (!byId.has(l.sku_id)) throw new DropError(409, "not_offered", "A product isn't available in the app right now. Please reload.");
    const last = await lastRates(tx, t, s.customerId);
    // the scheme's free boxes are added by themselves on Standard / new shops' app orders (owner, 2026-12-18)
    const active = s.tier === "elite" ? new Map() : await activeSchemes(tx, t, istDate(now), await shopType(tx, t, s.customerId));
    return { byId, last, active };
  });
  const ids = new Map([...prepared.byId].map(([id, x]) => [id, { name: x.sku.name, size: sizeLabel(x.sku.volume_ml) }]));

  const paid = input.lines.map((l) => ({ sku_id: l.sku_id, quantity: l.quantity, rate: prepared.last[l.sku_id] ?? prepared.byId.get(l.sku_id)!.defaultRate ?? "0" }));
  const free = schemeLines(paid, prepared.active);
  const order = await saveOrder({
    tenantId: t,
    by: appBy(s),
    requestKey: `app_${input.request_key}`,
    products,
    lines: [...paid, ...free.map(({ scheme: _s, ...l }) => l)],
    note: appNote(input.note),
    app: { wantedDate: input.wanted_date, wantedHalf: input.wanted_half },
    customer: async (tx) => {
      const [c] = await tx.select().from(customers).where(and(eq(customers.tenantId, t), eq(customers.id, s.customerId)));
      if (!c || !c.active) throw new DropError(401, "session_ended", "Please log in again");
      const pending = await pendingOrderOf(tx, t, c.id);
      if (pending) throw new DropError(409, "order_pending", `You already have ${pending.ref} on the way. To change it, call or WhatsApp us.`);
      return c;
    },
    repeat: async (_tx, enteredBy) => {
      if (enteredBy !== s.sessionId) throw new DropError(400, "bad_request", "Please try again");
    },
    saved: async (tx, o) => {
      await tx.insert(auditLog).values({ tenantId: t, actor: `drop-app:${s.customerId}`, action: "app.order", target: o.id, details: { by: s.app.name, ref: o.ref, customer: o.customer.name, lines: o.lines.length, wanted: wantedText(input.wanted_date, input.wanted_half) } });
      if (free.length)
        await tx.insert(schema.orderEvents).values({ tenantId: t, orderId: o.id, kind: "note", version: 1, text: schemeNote(free.map((f) => ({ product: prepared.byId.get(f.sku_id)!.sku.name, qty: f.quantity, every: f.scheme.every, free: f.scheme.free }))), createdBy: s.sessionId, createdByName: s.app.name });
    },
  });
  const lines = await withTenant(t, async (tx) => {
    const [o] = await tx.select({ id: orders.id, version: orders.version, ref: orders.refNo, date: orders.wantedDate, half: orders.wantedHalf }).from(orders).where(and(eq(orders.tenantId, t), eq(orders.id, order.id)));
    return { ls: await shopLines(tx, t, o!, ids), ref: formatRef(o!.ref), date: o!.date ?? input.wanted_date, half: o!.half ?? input.wanted_half };
  });
  return { order, answer: { created: order.created, ref: lines.ref, wanted_date: lines.date, wanted_half: lines.half, lines: lines.ls } };
}

/** The staff alert for an app order: the usual new-order alert, tagged "Connect", with the day asked for. */
export function appOrderNotification(s: AppSession, order: SavedOrder, answer: AppOrderAnswer): NotificationInput {
  const base = newOrderNotification(appBy(s), order);
  const wanted = wantedText(answer.wanted_date, answer.wanted_half);
  return { ...base, title: base.title.replace(`New order ${order.ref}:`, `New order ${order.ref} (Connect):`), body: `${base.body} Wants it ${wanted}.`.slice(0, 300) };
}

/** Sent after the answer (kit.notify never throws). */
export const notifyAppOrder = (s: AppSession, order: SavedOrder, answer: AppOrderAnswer) => kit.notify(s.app.tenantId, appOrderNotification(s, order, answer));
