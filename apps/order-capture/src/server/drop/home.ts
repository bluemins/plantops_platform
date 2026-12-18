// Drop's Home (docs/CUSTOMER_APP_PHASE_PLAN.md "Home", Phase 2): what a logged-in shop sees, worked out when the app
// asks and never stored:
//   * orders: pending ("received") or delivered today, only lines of the shop's brands, products and boxes (+ free)
//   * dues: due per brand for the shop's brands (src/lib/brand-due.ts), from the same bills as the account page
//   * boxes: the main brand's box totals (src/lib/box-totals.ts), only for a shop that bought it in the last 12 months;
//     a delivered order with no bill counts only after the plant's last Zoho invoice date (before it, Zoho billed it)
//   * support: the plant's customer support phone and hours (Business details)
// The answer is built field by field (an allow-list): never rates, order or bill amounts, refs, notes, history or staff
// names. The only money in it is the brand dues.
import { and, eq, gte, inArray, or, sql } from "drizzle-orm";
import { boxTotals, type BoxLine } from "@/lib/box-totals";
import { brandDues } from "@/lib/brand-due";
import { brandKey, sizeLabel, type BrandProduct } from "@/lib/brand";
import { billDue, isOpeningBill, ledgerTotals, paise } from "@/lib/ledger";
import { schema, withTenant } from "../db";
import { kit } from "../kit";
import { partyFacts } from "../ledger";
import { zohoUntil } from "./boxes";
import { homePoints } from "./points";
import { linesText } from "./push";
import { productMatcher } from "./products";
import type { AppSession } from "./session";
import { shopSchemes, type AppScheme } from "./orders";
import { uncheckedSignups } from "./signup";
import { runningSchemeProducts, shopType } from "../schemes";

const { billLines, orderLines, orders, zohoContacts } = schema;

const IST = "Asia/Kolkata";
const istDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(d);
const istTime = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

export type HomeLine = { product: string; size: string; unit: string; qty: number; free: number };
export type HomeOrder = { status: "received" | "delivered"; date: string; time: string | null; lines: HomeLine[] };
export type Home = {
  shop: { name: string };
  orders: HomeOrder[];
  dues: { brand: string; paise: number }[];
  boxes: Record<string, NonNullable<ReturnType<typeof boxTotals>>> | null;
  support: { phone: string; hours: string | null } | null;
  points: Awaited<ReturnType<typeof homePoints>>;
  news: null;
  /** Bluemins Connect C3 */
  tier: "standard" | "elite";
  /** 0.8: schemes running today on the shop's brands (Standard; Elite: empty) */
  schemes: AppScheme[];
  /** Standard, no kind of business told yet, and a scheme is running on its products for some type: Home asks for the
   *  type to show the offers (owner, 2026-12-18) */
  scheme_ask: boolean;
  /** 0.9: signed up in the app and staff haven't called yet (their first delivery waits for that call) */
  new_shop: boolean;
  /** Elite only (null for Standard): what they owe in all (the statement's closing; < 0 = advance), last delivery, last payment */
  elite: {
    balance: number;
    last_delivery: { date: string; text: string } | null;
    last_payment: { date: string; number: string; amount: number } | null;
  } | null;
};

export async function home(s: AppSession, now = new Date()): Promise<Home> {
  const t = s.app.tenantId;
  const today = istDate(now);
  const fyStartPrev = `${(Number(today.slice(5, 7)) >= 4 ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1) - 1}-04-01`;
  const [skus, branding] = await Promise.all([kit.products(t), kit.branding(t)]);
  const shown = new Set(s.brands.map(brandKey));

  const data = await withTenant(t, async (tx) => {
    const matcher = await productMatcher(tx, t, skus);
    const contacts = await tx.select({ id: zohoContacts.id }).from(zohoContacts).where(and(eq(zohoContacts.tenantId, t), eq(zohoContacts.customerId, s.customerId)));
    const { rows, L } = await partyFacts(tx, t, s.customerId, contacts.map((c) => c.id));
    // orders: on the way, or delivered since last year's April (for box totals and "delivered today")
    const os = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.tenantId, t), eq(orders.customerId, s.customerId), or(eq(orders.status, "pending"), and(eq(orders.status, "delivered"), gte(orders.statusChangedAt, new Date(`${fyStartPrev}T00:00:00+05:30`))))));
    const ol = os.length ? await tx.select().from(orderLines).where(and(eq(orderLines.tenantId, t), inArray(orderLines.orderId, os.map((o) => o.id)))) : [];
    // bill lines: of bills with something due (dues) and of bills since last year's April (box totals)
    const dueOf = new Map(L.bills.map((b) => [b.id, billDue(b, L.allocations, L.adjustments)]));
    const wanted = rows.bills.filter((b) => !b.cancelledAt && ((dueOf.get(b.id) ?? 0n) > 0n || b.billDate >= fyStartPrev)).map((b) => b.id);
    const bl = wanted.length ? await tx.select().from(billLines).where(and(eq(billLines.tenantId, t), inArray(billLines.billId, wanted))) : [];
    // up to the plant's last Zoho invoice date, Zoho's invoices are the record of what was delivered: an order delivered
    // by then with no bill here was invoiced in Zoho (often not linked to it) and must not count twice
    const zUntil = await zohoUntil(tx, t);
    const points = await homePoints(tx, s, skus, today);
    const offered = skus.filter((k) => k.status === "active").flatMap((k) => {
      const p = matcher.of({ sku_id: k.id, name: k.name });
      return p && shown.has(brandKey(p.brand)) ? [{ sku: { id: k.id, name: p.name } }] : [];
    });
    const schemes = await shopSchemes(tx, s, offered, now);
    let schemeAsk = false;
    if (s.tier === "standard" && !(await shopType(tx, t, s.customerId))) {
      const running = await runningSchemeProducts(tx, t, today);
      schemeAsk = offered.some((x) => running.has(x.sku.id));
    }
    const newShop = (await uncheckedSignups(tx, t, [s.customerId])).size > 0;
    return { schemes, schemeAsk, newShop, matcher, rows, L, dueOf, os, ol, bl, zohoUntil: zUntil, points };
  });

  const productOf = data.matcher.of;

  // ---------- current orders ----------
  const current = data.os.filter((o) => o.status === "pending" || istDate(o.deliveredAt ?? o.statusChangedAt) === today);
  const homeOrders: HomeOrder[] = current
    .map((o) => {
      const byProduct = new Map<string, HomeLine & { ml: number; no: number }>();
      for (const l of data.ol.filter((x) => x.orderId === o.id && x.version === o.version).sort((a, b) => a.lineNo - b.lineNo)) {
        const p = productOf({ sku_id: l.skuId, name: l.productName });
        if (!p || !shown.has(brandKey(p.brand))) continue;
        const row = byProduct.get(p.id) ?? { product: p.name, size: sizeLabel(p.volume_ml), unit: l.unit, qty: 0, free: 0, ml: p.volume_ml, no: l.lineNo };
        if (l.free) row.free += l.quantity;
        else {
          row.qty += l.quantity;
          row.unit = l.unit;
        }
        byProduct.set(p.id, row);
      }
      const lines = [...byProduct.values()].sort((a, b) => a.no - b.no).map(({ product, size, unit, qty, free }) => ({ product, size, unit, qty, free }));
      const delivered = o.status === "delivered";
      const at = delivered ? (o.deliveredAt ?? o.statusChangedAt) : o.createdAt;
      return { status: delivered ? ("delivered" as const) : ("received" as const), date: istDate(at), time: delivered ? istTime(at) : null, lines, sort: at.getTime() };
    })
    .filter((o) => o.lines.length > 0)
    .sort((a, b) => (a.status === b.status ? b.sort - a.sort : a.status === "received" ? -1 : 1))
    .map(({ sort: _sort, ...o }) => o);

  // ---------- dues per brand ----------
  const linesOf = new Map<string, typeof data.bl>();
  for (const l of data.bl) linesOf.set(l.billId, [...(linesOf.get(l.billId) ?? []), l]);
  const brandOfLine = (l: (typeof data.bl)[number]) => productOf({ sku_id: l.skuId, sku_code: l.skuCode, name: l.itemName })?.brand ?? "";
  const dues = brandDues(
    data.rows.bills
      .filter((b) => !b.cancelledAt)
      .map((b) => ({
        due: data.dueOf.get(b.id) ?? 0n,
        lines: (linesOf.get(b.id) ?? []).map((l) => ({ brand: brandOfLine(l), value: paise(l.taxable ?? l.lineTotal) + paise(l.taxAmount) })),
      })),
    s.app.brand,
  );

  // ---------- box totals (the main brand) ----------
  const billedOrders = new Set(data.rows.bills.filter((b) => !b.cancelledAt && b.orderId).map((b) => b.orderId!));
  const boxLines: BoxLine[] = [];
  const addBox = (date: string, p: BrandProduct | null, qty: number) => {
    if (p) boxLines.push({ date, brand: p.brand, size: sizeLabel(p.volume_ml), ml: p.volume_ml, qty });
  };
  for (const b of data.rows.bills) {
    if (b.cancelledAt || isOpeningBill(b)) continue;
    for (const l of linesOf.get(b.id) ?? []) if (!l.free) addBox(b.billDate, productOf({ sku_id: l.skuId, sku_code: l.skuCode, name: l.itemName }), Number(l.quantity));
  }
  for (const o of data.os) {
    if (o.status !== "delivered" || billedOrders.has(o.id)) continue;
    const on = istDate(o.deliveredAt ?? o.statusChangedAt);
    if (data.zohoUntil && on <= data.zohoUntil) continue;
    for (const l of data.ol) if (l.orderId === o.id && l.version === o.version && !l.free) addBox(on, productOf({ sku_id: l.skuId, name: l.productName }), l.quantity);
  }
  const main = boxTotals(boxLines, s.app.brand, today);

  return {
    shop: { name: s.name },
    orders: homeOrders,
    dues: s.brands.map((brand) => ({ brand, paise: Number(dues.get(brandKey(brand)) ?? 0n) })),
    boxes: main ? { [s.app.brand]: main } : null,
    support: branding?.support_phone ? { phone: branding.support_phone, hours: branding.support_hours ?? null } : null,
    points: data.points,
    news: null,
    tier: s.tier,
    schemes: data.schemes,
    scheme_ask: data.schemeAsk,
    new_shop: data.newShop,
    elite: s.tier === "elite" ? eliteHome(data, productOf) : null,
  };
}

/** Elite's Home tiles, from the rows Home already read. */
function eliteHome(
  data: { rows: Awaited<ReturnType<typeof partyFacts>>["rows"]; os: (typeof orders.$inferSelect)[]; ol: (typeof orderLines.$inferSelect)[]; L: Awaited<ReturnType<typeof partyFacts>>["L"] },
  productOf: (l: { sku_id: string | null; name: string }) => BrandProduct | null,
) {
  const t = ledgerTotals(data.L.bills, data.L.payments, data.L.allocations, data.L.adjustments);
  const last = data.os.filter((o) => o.status === "delivered").sort((a, b) => (b.deliveredAt ?? b.statusChangedAt).getTime() - (a.deliveredAt ?? a.statusChangedAt).getTime())[0];
  const lines = last
    ? data.ol
        .filter((l) => l.orderId === last.id && l.version === last.version)
        .sort((a, b) => a.lineNo - b.lineNo)
        .map((l) => {
          const p = productOf({ sku_id: l.skuId, name: l.productName });
          return { size: p ? sizeLabel(p.volume_ml) : l.productName, unit: l.unit, qty: l.free ? 0 : l.quantity, free: l.free ? l.quantity : 0 };
        })
    : [];
  const pay = data.rows.payments.filter((p) => !p.cancelledAt).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.createdAt.getTime() - a.createdAt.getTime())[0];
  return {
    balance: Number(t.balance),
    last_delivery: last ? { date: istDate(last.deliveredAt ?? last.statusChangedAt), text: linesText(lines) } : null,
    last_payment: pay ? { date: pay.paymentDate, number: pay.number, amount: Number(paise(pay.amount)) } : null,
  };
}

