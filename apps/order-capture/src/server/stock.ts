// Books F2 (docs/FINANCIALS_PHASE_PLAN.md "F2 + F3 in detail"; migration 0031): stock prices and stock value. Floor Stock
// answers quantities only (scope stock_quantities); prices, links and the owner's typed figures stay in Sales. Owner only
// (D3); PlantOps support reads (logged). Nothing is deleted: a new price or opening figure is a new row, the latest wins.
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { paise, rupees } from "@/lib/ledger";
import type { PlGroup } from "@/lib/pl-groups";
import {
  countFresh,
  pricesOn,
  stockGroupOf,
  stockValue,
  STOCK_GROUPS,
  suggestStockItem,
  type Bought,
  type QItem,
  type StockGroup,
  type Typed,
} from "@/lib/stock-value";
import { requireAccess } from "./access";
import { audit } from "./audit";
import { booksStart } from "./books";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, notFound } from "./http";
import { istToday } from "./ledger";
import { fetchStockQuantities, type QuantitiesAnswer } from "./stock-link";
import type { OcUser } from "./session";

const { openingStock, purchaseItems, stockPrices, supportViews } = schema;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Purchase lines of items linked to a Floor Stock item, on bills not cancelled, up to a day. */
export async function boughtLines(tx: OcTx, t: string, upTo: string): Promise<Bought[]> {
  const r = await tx.execute<{ stock_item_id: string; purchase_item_id: string; purchase_item: string; bill: string; bill_date: string; unit: string | null; qty: string; amount: string; factor: string | null; at: string }>(sql`
    select i.stock_item_id, i.id as purchase_item_id, i.name as purchase_item, b.number as bill, b.bill_date::text, coalesce(l.unit, i.unit) as unit,
           l.quantity::text as qty, l.line_total::text as amount, i.stock_factor::text as factor, b.created_at::text as at
      from order_capture.purchase_bill_lines l
      join order_capture.purchase_bills b on b.tenant_id = l.tenant_id and b.id = l.bill_id and b.cancelled_at is null
      join order_capture.purchase_items i on i.tenant_id = l.tenant_id and i.id = l.item_id
     where l.tenant_id = ${t} and i.stock_item_id is not null and b.bill_date <= ${upTo}::date and l.quantity > 0`);
  return r.rows.map((x) => ({ ...x, qty: Number(x.qty), amount: Number(x.amount), factor: x.factor === null ? null : Number(x.factor) }));
}

export async function typedPrices(tx: OcTx, t: string): Promise<Typed[]> {
  const rows = await tx.select().from(stockPrices).where(eq(stockPrices.tenantId, t));
  return rows.map((r) => ({ stock_item_id: r.stockItemId, kind: r.kind, from_date: r.fromDate, amount: r.amount === null ? null : Number(r.amount), at: r.createdAt.toISOString() }));
}

/** Each Floor Stock item's cost group from its linked purchase items (the first one sorted wins). */
export async function linkedGroups(tx: OcTx, t: string) {
  const r = await tx.execute<{ stock_item_id: string; pl_group: PlGroup | null }>(sql`
    select stock_item_id, pl_group from order_capture.purchase_items where tenant_id = ${t} and stock_item_id is not null order by pl_group nulls last, name`);
  const m = new Map<string, PlGroup | null>();
  for (const x of r.rows) if (!m.has(x.stock_item_id) || (m.get(x.stock_item_id) === null && x.pl_group)) m.set(x.stock_item_id, x.pl_group);
  return m;
}

const logSupport = async (tx: OcTx, user: OcUser, path: string) => {
  if (user.isSupport) await tx.insert(supportViews).values({ tenantId: user.tenantId, superAdminId: user.userId, superAdminName: user.name, path });
};

// ---------- Books → Stock prices ----------

/** Every Floor Stock item with today's price and where it came from; the purchase items to link. Owner; support reads. */
export async function stockPricesPage(user: OcUser, today = istToday()) {
  requireAccess(user, "books_view");
  const a = await fetchStockQuantities(user.tenantId, [today]);
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    await logSupport(tx, user, "/books/stock");
    const purchase = await tx.execute<{ id: string; name: string; unit: string | null; pl_group: PlGroup | null; stock_item_id: string | null; stock_factor: string | null; active: boolean; uses: number }>(sql`
      select i.id, i.name, i.unit, i.pl_group, i.stock_item_id, i.stock_factor::text, i.active,
             (select count(*)::int from order_capture.purchase_bill_lines l where l.tenant_id = i.tenant_id and l.item_id = i.id) as uses
        from order_capture.purchase_items i where i.tenant_id = ${t} order by i.name`);
    if (a.state !== "in") return { state: a.state, items: [], purchase: purchase.rows };
    const items = a.q.items.filter((i) => i.active);
    const prices = pricesOn(a.q.items, await boughtLines(tx, t, today), await typedPrices(tx, t), today);
    const groups = await linkedGroups(tx, t);
    return {
      state: "in" as const,
      purchase: purchase.rows,
      items: items.map((it) => ({
        item_id: it.item_id,
        name: it.name,
        section: it.section,
        kind: it.kind,
        unit: it.unit,
        content: it.content,
        group: stockGroupOf(it, groups.get(it.item_id) ?? null),
        price: prices.get(it.item_id)!,
        linked: purchase.rows.filter((p) => p.stock_item_id === it.item_id).map((p) => ({ id: p.id, name: p.name, unit: p.unit, factor: p.stock_factor })),
        suggestion: (() => {
          if (it.kind !== "stock" || purchase.rows.some((p) => p.stock_item_id === it.item_id)) return null;
          const match = purchase.rows.filter((p) => !p.stock_item_id && p.active).find((p) => suggestStockItem(p.name, [it])?.item_id === it.item_id);
          return match ? { id: match.id, name: match.name } : null;
        })(),
      })),
    };
  });
}

/** The Floor Stock item, checked against Floor Stock's own list (so a link never points at another plant's item). */
async function stockItem(tenantId: string, id: string): Promise<QItem> {
  const a = await fetchStockQuantities(tenantId, []);
  if (a.state !== "in") throw badRequest("Floor Stock didn't answer. Try again in a minute.");
  const it = a.q.items.find((i) => i.item_id === id);
  if (!it) throw notFound("That Floor Stock item isn't in your plant's list");
  return it;
}

export const LinkInput = z.object({ purchase_item_id: z.uuid(), stock_item_id: z.uuid().nullable() });

/** Owner: link a purchase item to the Floor Stock item it fills (null = unlink). Audited. */
export async function linkPurchaseItem(user: OcUser, input: z.infer<typeof LinkInput>) {
  requireAccess(user, "books_edit");
  const it = input.stock_item_id ? await stockItem(user.tenantId, input.stock_item_id) : null;
  if (it && it.kind !== "stock") throw badRequest(`${it.name} is a finished product: its price comes from its recipe`);
  return withTenant(user.tenantId, async (tx) => {
    const [p] = await tx.select().from(purchaseItems).where(and(eq(purchaseItems.tenantId, user.tenantId), eq(purchaseItems.id, input.purchase_item_id)));
    if (!p) throw notFound("Purchase item not found");
    if ((p.stockItemId ?? null) === (input.stock_item_id ?? null)) return { changed: false };
    await tx.update(purchaseItems).set({ stockItemId: input.stock_item_id, ...(input.stock_item_id ? {} : { stockFactor: null }) }).where(and(eq(purchaseItems.tenantId, user.tenantId), eq(purchaseItems.id, p.id)));
    await audit(tx, user, input.stock_item_id ? "books.stock_link" : "books.stock_unlink", p.id, { purchase_item: p.name, ...(it ? { stock_item: it.name } : {}) });
    return { changed: true };
  });
}

export const FactorInput = z.object({ purchase_item_id: z.uuid(), factor: z.string().trim().regex(/^\d{1,8}(\.\d{1,4})?$/, "a number, e.g. 4 or 0.25").nullable() });

/** Owner: "1 counted unit = N bought units" when Floor Stock's Contents can't tell (F2-b). */
export async function setStockFactor(user: OcUser, input: z.infer<typeof FactorInput>) {
  requireAccess(user, "books_edit");
  if (input.factor !== null && Number(input.factor) <= 0) throw badRequest("The number must be more than 0");
  return withTenant(user.tenantId, async (tx) => {
    const [p] = await tx.select().from(purchaseItems).where(and(eq(purchaseItems.tenantId, user.tenantId), eq(purchaseItems.id, input.purchase_item_id)));
    if (!p) throw notFound("Purchase item not found");
    if (!p.stockItemId) throw badRequest("Link it to a Floor Stock item first");
    await tx.update(purchaseItems).set({ stockFactor: input.factor }).where(and(eq(purchaseItems.tenantId, user.tenantId), eq(purchaseItems.id, p.id)));
    await audit(tx, user, "books.stock_factor", p.id, { purchase_item: p.name, factor: input.factor ?? "from Floor Stock" });
    return { factor: input.factor };
  });
}

export const PriceInput = z.object({
  stock_item_id: z.uuid(),
  kind: z.enum(["typed", "extra"]),
  from_date: z.string().regex(YMD),
  /** rupees per counted unit (typed) or per box (extra); null = no price / no extra from that date */
  amount: z.string().trim().regex(/^\d{1,8}(\.\d{1,4})?$/, "an amount, e.g. 4200 or 0.354").nullable(),
  note: z.string().trim().max(300).optional().nullable(),
});

/** Owner: a typed price (an item never bought on a bill) or the extra per box on a finished product, from a date. */
export async function setStockPrice(user: OcUser, input: z.infer<typeof PriceInput>, today = istToday()) {
  requireAccess(user, "books_edit");
  if (input.from_date > today) throw badRequest("The date can't be in the future");
  const it = await stockItem(user.tenantId, input.stock_item_id);
  if (input.kind === "extra" && it.kind !== "finished") throw badRequest("An extra per box is only for finished products");
  return withTenant(user.tenantId, async (tx) => {
    await tx.insert(stockPrices).values({ tenantId: user.tenantId, stockItemId: it.item_id, stockItemName: it.name, kind: input.kind, fromDate: input.from_date, amount: input.amount, note: input.note || null, createdBy: user.userId, createdByName: user.name });
    await audit(tx, user, "books.stock_price", it.item_id, { item: it.name, kind: input.kind === "extra" ? "extra per box" : "price", amount: input.amount ?? "none", from: input.from_date });
    return { ok: true };
  });
}

// ---------- Books → Stock value ----------

async function openingOf(tx: OcTx, t: string, day: string): Promise<Record<StockGroup, bigint> | null> {
  const r = await tx.execute<{ stock_group: StockGroup; value: string }>(sql`
    select distinct on (stock_group) stock_group, value::text from order_capture.opening_stock
     where tenant_id = ${t} and on_date = ${day}::date order by stock_group, created_at desc`);
  if (!r.rows.length) return null;
  const out = Object.fromEntries(STOCK_GROUPS.map((g) => [g, 0n])) as Record<StockGroup, bigint>;
  for (const x of r.rows) out[x.stock_group] = paise(x.value);
  return out;
}

/** Stock value on a date (the latest count on or before it) + the opening stock on the books' start date. */
export async function stockValuePage(user: OcUser, day: string, today = istToday()) {
  requireAccess(user, "books_view");
  const d = YMD.test(day) && day <= today ? day : today;
  const a = await fetchStockQuantities(user.tenantId, [d]);
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    await logSupport(tx, user, `/books/stock/value?d=${d}`);
    const start = await booksStart(tx, t);
    const opening = start ? await openingOf(tx, t, start) : null;
    if (a.state !== "in") return { state: a.state, day: d, start, opening, value: null };
    const prices = pricesOn(a.q.items, await boughtLines(tx, t, d), await typedPrices(tx, t), d);
    const groups = await linkedGroups(tx, t);
    return { state: "in" as const, day: d, start, opening, value: stockValue(a.q.items, a.q.stocks[0], prices, (it) => stockGroupOf(it, groups.get(it.item_id) ?? null)) };
  });
}

export const OpeningInput = z.object({ values: z.partialRecord(z.enum(["raw_material", "packing", "consumables", "finished", "other"]), z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/)), note: z.string().trim().max(300).optional().nullable() });

/** Owner: the stock on the books' start date, an estimate per group (F2-h). A changed figure is a new row. */
export async function setOpeningStock(user: OcUser, input: z.infer<typeof OpeningInput>) {
  requireAccess(user, "books_edit");
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    const start = await booksStart(tx, t);
    if (!start) throw badRequest("Set the books start date first (Books → Start date)");
    const was = await openingOf(tx, t, start);
    let changed = 0;
    for (const [g, v] of Object.entries(input.values).filter((e): e is [StockGroup, string] => typeof e[1] === "string")) {
      if (was && was[g] === paise(v)) continue;
      if (!was && paise(v) === 0n) continue;
      await tx.insert(openingStock).values({ tenantId: t, onDate: start, stockGroup: g, value: v, note: input.note || null, createdBy: user.userId, createdByName: user.name });
      changed += 1;
    }
    if (changed) await audit(tx, user, "books.opening_stock", null, { on: start, total: rupees(Object.values(input.values).reduce((s, v) => s + (v ? paise(v) : 0n), 0n)) });
    return { changed };
  });
}

// ---------- for the P&L ----------

/**
 * Stock value at the end of each asked day, for the P&L's cost of goods (F2-i): the count on or before the day, only
 * when taken at most 6 days before it (else null); the books' start day uses the owner's opening figure. Also how many
 * counted items had no price at the latest asked day.
 */
export async function stockValuesFor(tenantId: string, days: string[], start: string): Promise<{ state: QuantitiesAnswer["state"]; values: Map<string, bigint | null>; unpriced: string[] }> {
  const asked = [...new Set(days)];
  const a = await fetchStockQuantities(tenantId, asked);
  return withTenant(tenantId, async (tx) => {
    const values = new Map<string, bigint | null>();
    const opening = await openingOf(tx, tenantId, start);
    const dayBefore = addDays(start, -1);
    if (a.state !== "in") {
      for (const d of asked) values.set(d, d === dayBefore && opening ? STOCK_GROUPS.reduce((s, g) => s + opening[g], 0n) : null);
      return { state: a.state, values, unpriced: [] };
    }
    const last = asked.reduce((m, d) => (d > m ? d : m), asked[0] ?? start);
    const bought = await boughtLines(tx, tenantId, last);
    const typed = await typedPrices(tx, tenantId);
    const groups = await linkedGroups(tx, tenantId);
    let unpriced: string[] = [];
    for (const s of a.q.stocks) {
      if (s.asked === dayBefore && opening) {
        values.set(s.asked, STOCK_GROUPS.reduce((sum, g) => sum + opening[g], 0n));
        continue;
      }
      if (!countFresh(s.counted_on, s.asked)) {
        values.set(s.asked, null);
        continue;
      }
      const v = stockValue(a.q.items, s, pricesOn(a.q.items, bought, typed, s.asked), (it) => stockGroupOf(it, groups.get(it.item_id) ?? null));
      values.set(s.asked, v.total);
      if (s.asked === last) unpriced = v.unpriced.map((r) => r.name);
    }
    return { state: "in", values, unpriced };
  });
}
