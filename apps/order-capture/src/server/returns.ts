// Damaged-box return requests (Bluemins Connect 0.8; owner, 2026-12-18; migration 0039; mock-up
// https://claude.ai/artifact/TbCyDxMN2PwiW8GuoTLr6R boards 5–7).
//   * An Elite shop reports damaged boxes from a delivery in the app: product, boxes (up to what came), what is wrong,
//     1–3 photos (shrunk on the phone), a note. Within 7 days of the delivery; one request per product per delivery.
//   * Owner and Order desk decide once: Replace free (how many boxes) or Turn down (a reason the shop sees). Accounts
//     and PlantOps support read. The shop gets a push either way.
//   * Replace free (owner: one tap): the boxes are added as FREE boxes to the shop's pending order at once (a new
//     version, like Change); with no pending order they wait and are added to the shop's next order by itself, whoever
//     enters it (staff, WhatsApp, the app), in the same save (`withReplacements`, called by saveOrder). Where they went
//     is kept (return_replacements); History says "Damaged boxes R-0005: 2 × 1L free".
//   * Built field by field for the app: product, boxes, state and the turn-down reason only. Never a rate or amount.
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { fileSha256, newStorageKey, sniffType } from "@plantops/module-kit/storage";
import type { NotificationInput } from "@plantops/types";
import { lineTotal, fromPaise } from "@/lib/money";
import { formatRef } from "@/lib/ref";
import { requireAccess } from "./access";
import { audit } from "./audit";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, conflict, notFound } from "./http";
import { kit } from "./kit";
import { DropError, dropLimit } from "./drop/api";
import { requireElite } from "./drop/elite";
import { queueToShop, sendWaiting } from "./drop/push";
import type { AppSession } from "./drop/session";
import { lastRates, type OrderBy } from "./orders";
import type { TenantSku } from "@plantops/types";
import { activeProducts, effectiveRates } from "./rates";
import type { ReturnReason } from "./schema";
import type { OcUser } from "./session";
import { fileStorage, lockStorage, storageLimitBytes, storageUsedBytes } from "./storage";

const { customers, orderEvents, orderLines, orders, returnDecisions, returnReplacements, returnRequestFiles, returnRequests, supportViews } = schema;

export const RETURN_DAYS = 7;
export const MAX_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
/** photos may be added to a request this long after it was sent (the app sends them right after) */
export const PHOTO_MINUTES = 30;

export const REASON_TEXT: Record<ReturnReason, string> = { leaking: "Leaking", broken: "Broken bottle", seal: "Seal open", dirty: "Dirty / bad water", other: "Other" };
export const returnRef = (n: number) => `R-${String(n).padStart(4, "0")}`;

export type ReturnState = "waiting" | "to_replace" | "replaced" | "declined";

// ---------- the app ----------
export const ReturnInput = z
  .object({
    order: z.string().regex(/^O-\d{1,8}$/),
    sku_id: z.uuid(),
    boxes: z.number().int().min(1).max(200),
    reason: z.enum(["leaking", "broken", "seal", "dirty", "other"]),
    note: z.string().max(200).optional(),
  })
  .strict();

const refNo = (ref: string) => Number(ref.slice(2));
const cleanNote = (n: string | undefined) => {
  const t = (n ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return t || null;
};

/** A delivered order of the shop, its current paid lines per product and when it came. */
async function deliveredOrder(tx: OcTx, tenantId: string, customerId: string, ref: string) {
  const [o] = await tx.select().from(orders).where(and(eq(orders.tenantId, tenantId), eq(orders.customerId, customerId), eq(orders.refNo, refNo(ref))));
  if (!o || o.status !== "delivered") return null;
  const ls = await tx.select().from(orderLines).where(and(eq(orderLines.tenantId, tenantId), eq(orderLines.orderId, o.id), eq(orderLines.version, o.version), eq(orderLines.free, false)));
  return { o, at: o.deliveredAt ?? o.statusChangedAt, lines: ls };
}

export const withinDays = (at: Date, now: Date) => now.getTime() - at.getTime() <= RETURN_DAYS * 24 * 60 * 60_000;

/** Elite shop: report damaged boxes of one product of a delivery. Photos follow with `addReturnPhoto`. */
export async function createReturn(s: AppSession, input: z.infer<typeof ReturnInput>, now = new Date()) {
  requireElite(s);
  dropLimit(`drop-return:${s.app.tenantId}:${s.customerId}`, 10, 24 * 60 * 60_000);
  const t = s.app.tenantId;
  return withTenant(t, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.returns'), hashtext(${t}))`);
    const d = await deliveredOrder(tx, t, s.customerId, input.order);
    if (!d) throw new DropError(404, "not_found", "That delivery can't be found");
    if (!withinDays(d.at, now)) throw new DropError(409, "too_late", `Damaged boxes can be reported up to ${RETURN_DAYS} days after the delivery. Please call us.`);
    const line = d.lines.find((l) => l.skuId === input.sku_id);
    if (!line) throw new DropError(404, "not_found", "That product wasn't in this delivery");
    if (input.boxes > line.quantity) throw new DropError(400, "bad_input", `Only ${line.quantity} ${line.unit} came with this delivery`);
    const [had] = await tx.select({ refNo: returnRequests.refNo }).from(returnRequests).where(and(eq(returnRequests.tenantId, t), eq(returnRequests.orderId, d.o.id), eq(returnRequests.skuId, input.sku_id)));
    if (had) throw new DropError(409, "already_sent", `You already reported this product (${returnRef(had.refNo)}).`);
    const [{ next }] = (await tx.select({ next: sql<number>`coalesce(max(${returnRequests.refNo}), 0)::int + 1` }).from(returnRequests).where(eq(returnRequests.tenantId, t))) as [{ next: number }];
    const [row] = await tx
      .insert(returnRequests)
      .values({ tenantId: t, refNo: next, customerId: s.customerId, orderId: d.o.id, skuId: input.sku_id, productName: line.productName, unit: line.unit, boxes: input.boxes, reason: input.reason, note: cleanNote(input.note), sessionId: s.sessionId, createdAt: now })
      .returning();
    await tx.insert(schema.auditLog).values({ tenantId: t, actor: `drop-app:${s.customerId}`, action: "return.request", target: row!.id, details: { by: s.app.name, ref: returnRef(next), name: s.name, order: formatRef(d.o.refNo), product: line.productName, boxes: input.boxes, reason: input.reason } });
    return { id: row!.id, ref: returnRef(next), product: line.productName, boxes: input.boxes, order: formatRef(d.o.refNo) };
  });
}

/** One photo for the shop's own request, sent right after it (≤ 3, type checked by the bytes, the plan's storage). */
export async function addReturnPhoto(s: AppSession, requestId: string, data: Buffer, now = new Date()) {
  requireElite(s);
  const t = s.app.tenantId;
  if (!data.length) throw new DropError(400, "bad_input", "The photo is empty");
  const type = sniffType(data);
  if (!type || type === "application/pdf") throw new DropError(415, "bad_input", "Only a photo (JPG, PNG, WebP) can be added");
  if (data.length > MAX_PHOTO_BYTES) throw new DropError(413, "bad_input", "A photo can be at most 5 MB");
  const limit = await storageLimitBytes(t);
  return withTenant(t, async (tx) => {
    const [r] = await tx.select().from(returnRequests).where(and(eq(returnRequests.tenantId, t), eq(returnRequests.id, requestId), eq(returnRequests.customerId, s.customerId)));
    if (!r) throw new DropError(404, "not_found", "That request can't be found");
    if (now.getTime() - r.createdAt.getTime() > PHOTO_MINUTES * 60_000) throw new DropError(409, "too_late", "Photos can only be added right after sending the request");
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.return_files'), hashtext(${requestId}))`);
    const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(returnRequestFiles).where(and(eq(returnRequestFiles.tenantId, t), eq(returnRequestFiles.requestId, requestId)));
    if (n >= MAX_PHOTOS) throw new DropError(409, "too_many", `At most ${MAX_PHOTOS} photos`);
    if (limit !== null) {
      await lockStorage(tx, t);
      if ((await storageUsedBytes(tx, t)) + data.length > limit) throw new DropError(413, "storage_full", "The photo can't be saved right now. Please WhatsApp it to us.");
    }
    const key = newStorageKey(t);
    await fileStorage().put(key, data, type);
    const [f] = await tx.insert(returnRequestFiles).values({ tenantId: t, requestId, storageKey: key, contentType: type, sizeBytes: data.length, sha256: fileSha256(data) }).returning({ id: returnRequestFiles.id });
    return { id: f!.id, photos: n + 1 };
  });
}

export interface ShopReturn {
  ref: string;
  sku_id: string;
  product: string;
  boxes: number;
  state: ReturnState;
  /** replaced: the order they came with; declined: the reason */
  text: string | null;
}

/** The shop's requests per delivered order (for the app's Deliveries). */
export async function returnsByOrder(tx: OcTx, tenantId: string, customerId: string): Promise<Map<string, ShopReturn[]>> {
  const rs = await tx.select().from(returnRequests).where(and(eq(returnRequests.tenantId, tenantId), eq(returnRequests.customerId, customerId))).orderBy(asc(returnRequests.refNo));
  const out = new Map<string, ShopReturn[]>();
  if (!rs.length) return out;
  const { dec, rep } = await decisionsOf(tx, tenantId, rs.map((r) => r.id));
  for (const r of rs) {
    const d = dec.get(r.id);
    const p = rep.get(r.id);
    const state: ReturnState = !d ? "waiting" : d.kind === "decline" ? "declined" : p ? "replaced" : "to_replace";
    const row: ShopReturn = { ref: returnRef(r.refNo), sku_id: r.skuId, product: r.productName, boxes: d?.kind === "replace" ? d.boxes! : r.boxes, state, text: state === "declined" ? d!.reason : state === "replaced" ? p!.ref : null };
    out.set(r.orderId, [...(out.get(r.orderId) ?? []), row]);
  }
  return out;
}

async function decisionsOf(tx: OcTx, tenantId: string, ids: string[]) {
  const ds = ids.length ? await tx.select().from(returnDecisions).where(and(eq(returnDecisions.tenantId, tenantId), inArray(returnDecisions.requestId, ids))) : [];
  const ps = ids.length
    ? await tx
        .select({ requestId: returnReplacements.requestId, refNo: orders.refNo, orderId: orders.id, at: returnReplacements.createdAt })
        .from(returnReplacements)
        .innerJoin(orders, and(eq(orders.tenantId, returnReplacements.tenantId), eq(orders.id, returnReplacements.orderId)))
        .where(and(eq(returnReplacements.tenantId, tenantId), inArray(returnReplacements.requestId, ids)))
    : [];
  return {
    dec: new Map(ds.map((d) => [d.requestId, d])),
    rep: new Map(ps.map((p) => [p.requestId, { ref: formatRef(p.refNo), orderId: p.orderId, at: p.at }])),
  };
}

export function notifyReturn(s: AppSession, r: { id: string; ref: string; product: string; boxes: number }): NotificationInput {
  return {
    kind: "order_capture.return_request",
    title: `Damaged boxes ${r.ref}: ${s.name}`.slice(0, 80),
    body: `${s.name} reported ${r.boxes} damaged ${r.product} in ${s.app.name}. Check the photos and replace free or turn it down.`.slice(0, 300),
    link: `/returns?r=${r.id}`,
    level: "push",
    dedupe_key: `return:${r.id}`,
  };
}

// ---------- staff ----------
export interface ReturnRow {
  id: string;
  ref: string;
  customer: { id: string; name: string; place: string };
  order: { id: string; ref: string; delivered: string };
  product: string;
  unit: string;
  boxes: number;
  reason: string;
  note: string | null;
  at: string;
  photos: string[];
  state: ReturnState;
  decision: { kind: "replace" | "decline"; boxes: number | null; reason: string | null; by: string; at: string } | null;
  replaced_on: { id: string; ref: string } | null;
}

/** The plant's requests, waiting first then newest; optionally one customer's. */
export async function listReturns(user: OcUser, opts: { customerId?: string } = {}): Promise<ReturnRow[]> {
  requireAccess(user, "returns_view");
  return withTenant(user.tenantId, async (tx) => {
    const rs = await tx
      .select({ r: returnRequests, c: { id: customers.id, name: customers.name, place: customers.place }, o: { id: orders.id, refNo: orders.refNo, at: orders.deliveredAt, changed: orders.statusChangedAt } })
      .from(returnRequests)
      .innerJoin(customers, and(eq(customers.tenantId, returnRequests.tenantId), eq(customers.id, returnRequests.customerId)))
      .innerJoin(orders, and(eq(orders.tenantId, returnRequests.tenantId), eq(orders.id, returnRequests.orderId)))
      .where(and(eq(returnRequests.tenantId, user.tenantId), opts.customerId ? eq(returnRequests.customerId, opts.customerId) : undefined))
      .orderBy(desc(returnRequests.refNo))
      .limit(300);
    const ids = rs.map((x) => x.r.id);
    const { dec, rep } = await decisionsOf(tx, user.tenantId, ids);
    const files = ids.length ? await tx.select({ id: returnRequestFiles.id, requestId: returnRequestFiles.requestId }).from(returnRequestFiles).where(and(eq(returnRequestFiles.tenantId, user.tenantId), inArray(returnRequestFiles.requestId, ids))).orderBy(asc(returnRequestFiles.createdAt)) : [];
    const rows = rs.map(({ r, c, o }): ReturnRow => {
      const d = dec.get(r.id);
      const p = rep.get(r.id);
      return {
        id: r.id,
        ref: returnRef(r.refNo),
        customer: c,
        order: { id: o.id, ref: formatRef(o.refNo), delivered: (o.at ?? o.changed).toISOString() },
        product: r.productName,
        unit: r.unit,
        boxes: r.boxes,
        reason: REASON_TEXT[r.reason],
        note: r.note,
        at: r.createdAt.toISOString(),
        photos: files.filter((f) => f.requestId === r.id).map((f) => f.id),
        state: !d ? "waiting" : d.kind === "decline" ? "declined" : p ? "replaced" : "to_replace",
        decision: d ? { kind: d.kind, boxes: d.boxes, reason: d.reason, by: d.byName, at: d.createdAt.toISOString() } : null,
        replaced_on: p ? { id: p.orderId, ref: p.ref } : null,
      };
    });
    const rank: Record<ReturnState, number> = { waiting: 0, to_replace: 1, replaced: 2, declined: 2 };
    return rows.sort((a, b) => rank[a.state] - rank[b.state]);
  });
}

/** How many requests wait for a decision (the Orders header link). */
export async function waitingReturns(user: OcUser) {
  requireAccess(user, "returns_view");
  return withTenant(user.tenantId, async (tx) => {
    const [r] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(returnRequests)
      .leftJoin(returnDecisions, and(eq(returnDecisions.tenantId, returnRequests.tenantId), eq(returnDecisions.requestId, returnRequests.id)))
      .where(and(eq(returnRequests.tenantId, user.tenantId), isNull(returnDecisions.id)));
    return r?.n ?? 0;
  });
}

/** A photo of a request (staff who see returns; support views logged). */
export async function readReturnPhoto(user: OcUser, fileId: string) {
  requireAccess(user, "returns_view");
  const f = await withTenant(user.tenantId, async (tx) => {
    const [row] = await tx.select().from(returnRequestFiles).where(and(eq(returnRequestFiles.tenantId, user.tenantId), eq(returnRequestFiles.id, fileId)));
    if (row && user.isSupport) await tx.insert(supportViews).values({ tenantId: user.tenantId, superAdminId: user.userId, superAdminName: user.name, path: `/returns/photo/${fileId}` });
    return row;
  });
  if (!f) throw notFound("Photo not found");
  return { data: await fileStorage().get(f.storageKey), type: f.contentType };
}

export const DecideInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("replace"), boxes: z.number().int().min(1).max(200) }).strict(),
  z.object({ kind: z.literal("decline"), reason: z.string().trim().min(3, "Say why (the shop sees it)").max(200) }).strict(),
]);

/**
 * Owner / Order desk, once. Replace: added to the pending order now (a new version) when there is one, else waits for
 * the next order. The shop gets a push after the answer (`pushReturn`).
 */
export async function decideReturn(user: OcUser, id: string, input: z.infer<typeof DecideInput>) {
  requireAccess(user, "returns_decide");
  const products = await activeProducts(user.tenantId);
  return withTenant(user.tenantId, async (tx) => {
    // the same lock as an order save, so a replacement is never added twice or lost between the two
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.order'), hashtext(${user.tenantId}))`);
    const [r] = await tx.select().from(returnRequests).where(and(eq(returnRequests.tenantId, user.tenantId), eq(returnRequests.id, id)));
    if (!r) throw notFound("Request not found");
    const [had] = await tx.select().from(returnDecisions).where(and(eq(returnDecisions.tenantId, user.tenantId), eq(returnDecisions.requestId, id)));
    if (had) throw conflict(`${returnRef(r.refNo)} was already decided by ${had.byName}. Reload the page.`);
    if (input.kind === "replace" && input.boxes > 200) throw badRequest("At most 200 boxes");
    await tx.insert(returnDecisions).values({ tenantId: user.tenantId, requestId: id, kind: input.kind, boxes: input.kind === "replace" ? input.boxes : null, reason: input.kind === "decline" ? input.reason : null, byUser: user.userId, byName: user.name });
    const [c] = await tx.select({ name: customers.name }).from(customers).where(and(eq(customers.tenantId, user.tenantId), eq(customers.id, r.customerId)));
    let addedTo: string | null = null;
    if (input.kind === "replace") {
      const [p] = await tx.select().from(orders).where(and(eq(orders.tenantId, user.tenantId), eq(orders.customerId, r.customerId), eq(orders.status, "pending"))).orderBy(asc(orders.refNo)).limit(1);
      if (p && products.some((x) => x.id === r.skuId)) {
        await addFreeToPending(tx, user.tenantId, { userId: user.userId, name: user.name }, p, products, [{ requestId: id, ref: returnRef(r.refNo), skuId: r.skuId, boxes: input.boxes, productName: r.productName, unit: r.unit }]);
        addedTo = formatRef(p.refNo);
      }
    }
    await audit(tx, user, input.kind === "replace" ? "return.replace" : "return.decline", id, { ref: returnRef(r.refNo), name: c?.name ?? "", product: r.productName, boxes: input.kind === "replace" ? input.boxes : r.boxes, reason: input.kind === "decline" ? input.reason : null, order: addedTo });
    return { ref: returnRef(r.refNo), customerId: r.customerId, product: r.productName, kind: input.kind, boxes: input.kind === "replace" ? input.boxes : r.boxes, added_to: addedTo, reason: input.kind === "decline" ? input.reason : null };
  });
}

/** The push to the shop after a decision (never throws). */
export async function pushReturn(tenantId: string, d: Awaited<ReturnType<typeof decideReturn>>) {
  try {
    const queued = await withTenant(tenantId, (tx) =>
      queueToShop(tx, tenantId, d.customerId, {
        kind: "return_decided",
        dedupe: `return:${d.ref}`,
        title: d.kind === "replace" ? `Damaged boxes ${d.ref}: will be replaced` : `Damaged boxes ${d.ref}: not replaced`,
        body:
          d.kind === "replace"
            ? `${d.boxes} × ${d.product} will come free ${d.added_to ? `with your order ${d.added_to}` : "with your next order"}.`
            : `${d.product}: not replaced. ${d.reason}`,
        tab: "deliveries",
      }),
    );
    if (queued) await sendWaiting(tenantId);
  } catch (err) {
    console.error("[order-capture] Drop push (return) failed:", (err as Error).message);
  }
}

// ---------- adding the free boxes to an order ----------
export interface Replacement {
  requestId: string;
  ref: string;
  skuId: string;
  boxes: number;
  productName: string;
  unit: string;
}

/** Accepted replacements of a customer not yet on an order (oldest first). */
export async function waitingReplacements(tx: OcTx, tenantId: string, customerId: string): Promise<Replacement[]> {
  const rows = await tx
    .select({ r: returnRequests, d: returnDecisions })
    .from(returnRequests)
    .innerJoin(returnDecisions, and(eq(returnDecisions.tenantId, returnRequests.tenantId), eq(returnDecisions.requestId, returnRequests.id)))
    .leftJoin(returnReplacements, and(eq(returnReplacements.tenantId, returnRequests.tenantId), eq(returnReplacements.requestId, returnRequests.id)))
    .where(and(eq(returnRequests.tenantId, tenantId), eq(returnRequests.customerId, customerId), eq(returnDecisions.kind, "replace"), isNull(returnReplacements.id)))
    .orderBy(asc(returnRequests.refNo));
  return rows.map(({ r, d }) => ({ requestId: r.id, ref: returnRef(r.refNo), skuId: r.skuId, boxes: d.boxes!, productName: r.productName, unit: r.unit }));
}

type InLine = { sku_id: string; quantity: number; rate: string; free?: boolean };

/** What a free box of each product is worth for this customer: its paid line's rate, else its last rate, else the default. */
async function worth(tx: OcTx, tenantId: string, customerId: string, products: TenantSku[], lines: InLine[]) {
  const last = await lastRates(tx, tenantId, customerId);
  const def = new Map((await effectiveRates(tx, tenantId, products)).map((r) => [r.sku_id, r.default_rate]));
  return (sku: string) => lines.find((l) => !l.free && l.sku_id === sku)?.rate ?? last[sku] ?? def.get(sku) ?? "0.00";
}

/** Merges free boxes into an order's lines (one free line per product: an existing one grows). */
export function mergeFree(lines: InLine[], adds: { sku_id: string; quantity: number; rate: string }[]): InLine[] {
  const out = lines.map((l) => ({ ...l }));
  for (const a of adds) {
    const f = out.find((l) => l.free && l.sku_id === a.sku_id);
    if (f) f.quantity += a.quantity;
    else out.push({ sku_id: a.sku_id, quantity: a.quantity, rate: a.rate, free: true });
  }
  return out;
}

/**
 * For saveOrder: the customer's waiting replacements (of products still active) merged into a new order's lines, and
 * what to record after the order exists.
 */
export async function withReplacements(tx: OcTx, tenantId: string, customerId: string, products: TenantSku[], lines: InLine[]) {
  const waiting = (await waitingReplacements(tx, tenantId, customerId)).filter((r) => products.some((p) => p.id === r.skuId));
  if (!waiting.length) return { lines, record: async () => {} };
  const rate = await worth(tx, tenantId, customerId, products, lines);
  const merged = mergeFree(lines, waiting.map((w) => ({ sku_id: w.skuId, quantity: w.boxes, rate: rate(w.skuId) })));
  return {
    lines: merged,
    record: async (orderId: string, version: number, by: OrderBy) => {
      await tx.insert(returnReplacements).values(waiting.map((w) => ({ tenantId, requestId: w.requestId, orderId, version })));
      await tx.insert(orderEvents).values({ tenantId, orderId, kind: "note", version, text: replacementNote(waiting), createdBy: by.userId, createdByName: by.name });
    },
  };
}

export const replacementNote = (ws: { ref: string; boxes: number; productName: string }[]) =>
  ws.map((w) => `Damaged boxes ${w.ref}: ${w.boxes} × ${w.productName} free`).join(". ").slice(0, 300);

/** A pending order gets the free boxes now: its next version (like Change), the replacement rows and a History note. */
async function addFreeToPending(tx: OcTx, tenantId: string, by: OrderBy, o: typeof orders.$inferSelect, products: TenantSku[], adds: Replacement[]) {
  const current = await tx.select().from(orderLines).where(and(eq(orderLines.tenantId, tenantId), eq(orderLines.orderId, o.id), eq(orderLines.version, o.version))).orderBy(asc(orderLines.lineNo));
  const asIn: InLine[] = current.map((l) => ({ sku_id: l.skuId, quantity: l.quantity, rate: l.rate, free: l.free }));
  const rate = await worth(tx, tenantId, o.customerId, products, asIn);
  const merged = mergeFree(asIn, adds.map((a) => ({ sku_id: a.skuId, quantity: a.boxes, rate: rate(a.skuId) })));
  const kept = new Map(current.map((l) => [`${l.skuId}:${l.free}`, l]));
  const units = new Map((await effectiveRates(tx, tenantId, products)).map((r) => [r.sku_id, r.unit]));
  const version = o.version + 1;
  const rows = merged.map((l, i) => {
    const had = kept.get(`${l.sku_id}:${l.free ?? false}`);
    const add = adds.find((a) => a.skuId === l.sku_id);
    const paise = l.free ? 0n : lineTotal(l.quantity, l.rate);
    return {
      tenantId,
      orderId: o.id,
      version,
      lineNo: i + 1,
      skuId: l.sku_id,
      productName: had?.productName ?? kept.get(`${l.sku_id}:false`)?.productName ?? add!.productName,
      unit: had?.unit ?? kept.get(`${l.sku_id}:false`)?.unit ?? units.get(l.sku_id) ?? add!.unit,
      quantity: l.quantity,
      rate: fromPaise(lineTotal(1, l.rate)),
      lineTotal: fromPaise(paise),
      free: l.free ?? false,
      paise,
    };
  });
  await tx.insert(orderLines).values(rows.map(({ paise: _p, ...r }) => r));
  await tx.update(orders).set({ version, total: fromPaise(rows.reduce((s, r) => s + r.paise, 0n)) }).where(and(eq(orders.tenantId, tenantId), eq(orders.id, o.id)));
  await tx.insert(orderEvents).values({ tenantId, orderId: o.id, kind: "changed", version, createdBy: by.userId, createdByName: by.name });
  await tx.insert(orderEvents).values({ tenantId, orderId: o.id, kind: "note", version, text: replacementNote(adds), createdBy: by.userId, createdByName: by.name });
  await tx.insert(returnReplacements).values(adds.map((a) => ({ tenantId, requestId: a.requestId, orderId: o.id, version })));
}

export const notifyStaffReturn = (s: AppSession, r: { id: string; ref: string; product: string; boxes: number }) => kit.notify(s.app.tenantId, notifyReturn(s, r));
