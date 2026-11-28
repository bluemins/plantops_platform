// Stock prices and stock value (Books F2, docs/FINANCIALS_PHASE_PLAN.md "F2 + F3 in detail"). Pure: the server brings
// Floor Stock's quantities (counts only, scope stock_quantities) and Sales' own purchase lines and typed prices.
//   material price per counted unit = the latest purchase bill line on or before the date (rate after its discount,
//      before GST) × how many bought units one counted unit holds (Floor Stock's Contents, or the owner's factor) (F2-b/c);
//      else the owner's typed price (F2-d); else what it is made from (an empty bottle from preform), one step
//   finished goods per box = what one bottle's materials cost (with the damage allowance) × bottles per box + the owner's
//      extra per box (F2-e)
//   stock value = quantity counted × price; items without a price are listed, never valued (F2-g)
// Rupees per unit are plain numbers (a cap can cost ₹0.354); every value is rounded to whole paise once.
import type { StockQuantities } from "@plantops/types";
import { COGS_GROUPS, guessGroup, type PlGroup } from "./pl-groups";

export type QItem = StockQuantities["items"][number];
export type Measure = "pcs" | "g" | "kg" | "ml" | "L" | "m";
const TO_BASE: Record<Measure, number> = { pcs: 1, g: 1, kg: 1000, ml: 1, L: 1000, m: 1 };
const KIND: Record<Measure, string> = { pcs: "pieces", g: "weight", kg: "weight", ml: "volume", L: "volume", m: "length" };

/** A bought unit as a measure ("Kgs" → kg, "nos" → pcs, "ltr" → L); null = a pack word (roll, bundle, box). */
export function unitMeasure(unit: string | null | undefined): Measure | null {
  const u = (unit ?? "").trim().toLowerCase().replace(/[.\s]/g, "");
  if (["kg", "kgs", "kilo", "kilogram", "kilograms"].includes(u)) return "kg";
  if (["g", "gm", "gms", "gram", "grams"].includes(u)) return "g";
  if (["pcs", "pc", "piece", "pieces", "nos", "no", "number", "numbers", "unit", "units", "each"].includes(u)) return "pcs";
  if (["l", "ltr", "ltrs", "litre", "litres", "liter", "liters"].includes(u)) return "L";
  if (["ml", "mls"].includes(u)) return "ml";
  if (["m", "mtr", "mtrs", "metre", "metres", "meter", "meters"].includes(u)) return "m";
  return null;
}
const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

export type FactorHow = "typed" | "contents" | "same_unit";
/** How many bought units one counted unit holds, and how that was known; null = the owner has to say (F2-b). */
export function factorFor(item: QItem, boughtUnit: string | null, typed: number | null): { factor: number; how: FactorHow } | null {
  if (typed && typed > 0) return { factor: typed, how: "typed" };
  const m = unitMeasure(boughtUnit);
  if (item.content && m && KIND[m] === KIND[item.content.measure]) return { factor: (item.content.qty * TO_BASE[item.content.measure]) / TO_BASE[m], how: "contents" };
  if (!item.content && (same(boughtUnit, item.unit) || (m === "pcs" && unitMeasure(item.unit) === "pcs"))) return { factor: 1, how: "same_unit" };
  return null;
}

/** One purchase bill line of an item linked to a Floor Stock item. */
export type Bought = {
  stock_item_id: string;
  purchase_item_id: string;
  purchase_item: string;
  bill: string;
  bill_date: string;
  unit: string | null;
  /** bought quantity on the line */
  qty: number;
  /** the line's amount after its discount, before GST, in rupees */
  amount: number;
  /** the purchase item's stock_factor */
  factor: number | null;
  /** for "latest": the bill's created time (two bills on one day) */
  at: string;
};
export type Typed = { stock_item_id: string; kind: "typed" | "extra"; from_date: string; amount: number | null; at: string };

export type Price =
  | { state: "bought"; per_unit: number; bill: string; bill_date: string; purchase_item: string; rate: number; unit: string | null; factor: number; how: FactorHow }
  | { state: "units"; purchase_item: string; purchase_item_id: string; unit: string | null; bill: string }
  | { state: "typed"; per_unit: number; from: string }
  | { state: "made_from"; per_unit: number; from: string[] }
  | { state: "recipe"; per_unit: number; per_bottle: number; per_box: number; extra: number; parts: { name: string; cost: number }[] }
  | { state: "none"; why: "no_price" | "no_recipe_price" | "no_box_size" | "measure" | "not_counted_unit"; detail?: string };

export const hasPrice = (p: Price): p is Extract<Price, { per_unit: number }> => "per_unit" in p;

/** The latest row on or before a date (by date, then by when it was saved). */
function latest<T extends { at: string }>(rows: T[], dateOf: (r: T) => string, day: string): T | null {
  let best: T | null = null;
  for (const r of rows) {
    const d = dateOf(r);
    if (d > day) continue;
    if (!best || d > dateOf(best) || (d === dateOf(best) && r.at > best.at)) best = r;
  }
  return best;
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/** One bought unit (after the line discount, before GST). */
export const ratePerBought = (b: Bought) => (b.qty > 0 ? b.amount / b.qty : 0);

/** What one piece / gram / ml of a priced material costs, with Floor Stock's damage allowance (recipe cost). */
export function costPerBase(item: QItem, perUnit: number): number | null {
  if (!item.content) return perUnit; // counted in single pieces
  const usable = item.content.qty * TO_BASE[item.content.measure] * (1 - item.content.damage_pct / 100);
  return usable > 0 ? perUnit / usable : null;
}

/** Every item's price per counted unit on a date. */
export function pricesOn(items: QItem[], bought: Bought[], typed: Typed[], day: string): Map<string, Price> {
  const byId = new Map(items.map((i) => [i.item_id, i]));
  const out = new Map<string, Price>();

  const direct = (it: QItem): Price => {
    const line = latest(bought.filter((b) => b.stock_item_id === it.item_id), (b) => b.bill_date, day);
    if (line) {
      const f = factorFor(it, line.unit, line.factor);
      const rate = ratePerBought(line);
      if (f) return { state: "bought", per_unit: round4(rate * f.factor), bill: line.bill, bill_date: line.bill_date, purchase_item: line.purchase_item, rate: round4(rate), unit: line.unit, factor: f.factor, how: f.how };
    }
    const t = latest(typed.filter((x) => x.stock_item_id === it.item_id && x.kind === "typed"), (x) => x.from_date, day);
    if (t && t.amount !== null) return { state: "typed", per_unit: t.amount, from: t.from_date };
    if (line) return { state: "units", purchase_item: line.purchase_item, purchase_item_id: line.purchase_item_id, unit: line.unit, bill: line.bill };
    return { state: "none", why: "no_price" };
  };

  // materials first (a direct price, then "made from" one step), then finished goods from their recipes
  for (const it of items.filter((i) => i.kind === "stock")) out.set(it.item_id, direct(it));
  for (const it of items.filter((i) => i.kind === "stock" && i.recipe?.lines.length)) {
    const p = out.get(it.item_id)!;
    if (hasPrice(p) || p.state === "units") continue;
    let perPiece = 0;
    const from: string[] = [];
    let ok = true;
    for (const l of it.recipe!.lines) {
      const src = byId.get(l.material_item_id);
      const sp = src ? out.get(src.item_id) : undefined;
      if (!src || !sp || !hasPrice(sp) || sp.state === "made_from") {
        ok = false;
        break;
      }
      if (src.content ? KIND[src.content.measure] !== KIND[l.measure] : l.measure !== "pcs") {
        ok = false;
        break;
      }
      perPiece += l.qty * TO_BASE[l.measure] * (costPerBase(src, sp.per_unit) ?? 0);
      from.push(src.name);
    }
    if (!ok) continue;
    const piecesPerUnit = it.content ? (it.content.measure === "pcs" ? it.content.qty : null) : 1;
    if (piecesPerUnit === null) continue;
    out.set(it.item_id, { state: "made_from", per_unit: round4(perPiece * piecesPerUnit), from });
  }
  for (const it of items.filter((i) => i.kind === "finished")) {
    const extraRow = latest(typed.filter((x) => x.stock_item_id === it.item_id && x.kind === "extra"), (x) => x.from_date, day);
    const extra = extraRow?.amount ?? 0;
    const typedOwn = latest(typed.filter((x) => x.stock_item_id === it.item_id && x.kind === "typed"), (x) => x.from_date, day);
    if (!it.recipe?.lines.length) {
      out.set(it.item_id, typedOwn?.amount != null ? { state: "typed", per_unit: typedOwn.amount, from: typedOwn.from_date } : { state: "none", why: "no_price", detail: "no recipe" });
      continue;
    }
    if (!it.recipe.per_box) {
      out.set(it.item_id, { state: "none", why: "no_box_size" });
      continue;
    }
    const parts: { name: string; cost: number }[] = [];
    let missing: string | null = null;
    let measure: string | null = null;
    for (const l of it.recipe.lines) {
      const m = byId.get(l.material_item_id);
      const mp = m ? out.get(m.item_id) : undefined;
      if (!m || !mp || !hasPrice(mp)) {
        missing = m?.name ?? "a material";
        break;
      }
      if (m.content ? KIND[m.content.measure] !== KIND[l.measure] : l.measure !== "pcs") {
        measure = m.name;
        break;
      }
      const base = costPerBase(m, mp.per_unit);
      if (base === null) {
        measure = m.name;
        break;
      }
      parts.push({ name: m.name, cost: round4(l.qty * TO_BASE[l.measure] * base) });
    }
    if (missing) out.set(it.item_id, { state: "none", why: "no_recipe_price", detail: missing });
    else if (measure) out.set(it.item_id, { state: "none", why: "measure", detail: measure });
    else {
      const perBottle = parts.reduce((a, p) => a + p.cost, 0);
      out.set(it.item_id, { state: "recipe", per_unit: round4(perBottle * it.recipe.per_box + extra), per_bottle: round4(perBottle), per_box: it.recipe.per_box, extra, parts });
    }
  }
  return out;
}

export type StockGroup = "raw_material" | "packing" | "consumables" | "finished" | "other";
export const STOCK_GROUPS: StockGroup[] = ["raw_material", "packing", "consumables", "finished", "other"];
export const STOCK_GROUP_LABEL: Record<StockGroup, string> = { raw_material: "Raw material", packing: "Packing", consumables: "Consumables", finished: "Finished goods", other: "Other stock" };

/** Finished goods by section; a material by its linked purchase item's cost group, else the name's guess (returnables: other). */
export function stockGroupOf(it: QItem, linkedGroup: PlGroup | null): StockGroup {
  if (it.kind === "finished") return "finished";
  // returnable jars and dispensers (their own section in Floor Stock) are not stock for sale
  if (!linkedGroup && /returnable|dispenser/i.test(`${it.section} ${it.name}`)) return "other";
  const g = linkedGroup ?? guessGroup(it.name);
  return g && (COGS_GROUPS as readonly string[]).includes(g) ? (g as StockGroup) : "other";
}

/** Counted units incl. the loose pieces of the second number (labels: 14 bundle + 120). */
export function countedUnits(it: QItem, qty: number, second: number | null) {
  const c = it.content;
  if (c && c.second_is_pieces && c.measure === "pcs" && second && c.qty > 0) return qty + second / c.qty;
  return qty;
}

export type ValueRow = { item_id: string; name: string; unit: string; group: StockGroup; qty: number; second: number | null; per_unit: number | null; value: bigint | null; price: Price };
export type StockValue = { counted_on: string | null; rows: ValueRow[]; totals: Record<StockGroup, bigint>; total: bigint; unpriced: ValueRow[] };

/** Quantity × price for one count; items with no price are listed, not valued (F2-g). */
export function stockValue(items: QItem[], stock: StockQuantities["stocks"][number] | undefined, prices: Map<string, Price>, groupOf: (it: QItem) => StockGroup): StockValue {
  const totals = Object.fromEntries(STOCK_GROUPS.map((g) => [g, 0n])) as Record<StockGroup, bigint>;
  const rows: ValueRow[] = [];
  const byId = new Map(items.map((i) => [i.item_id, i]));
  for (const c of stock?.closing ?? []) {
    const it = byId.get(c.item_id);
    if (!it || (c.qty === 0 && !c.second)) continue;
    const price = prices.get(it.item_id) ?? { state: "none", why: "no_price" };
    const per = hasPrice(price) ? price.per_unit : null;
    const value = per === null ? null : BigInt(Math.round(countedUnits(it, c.qty, c.second) * per * 100));
    const group = groupOf(it);
    if (value !== null) totals[group] += value;
    rows.push({ item_id: it.item_id, name: it.name, unit: it.unit, group, qty: c.qty, second: c.second, per_unit: per, value, price });
  }
  rows.sort((a, b) => STOCK_GROUPS.indexOf(a.group) - STOCK_GROUPS.indexOf(b.group));
  return { counted_on: stock?.counted_on ?? null, rows, totals, total: STOCK_GROUPS.reduce((a, g) => a + totals[g], 0n), unpriced: rows.filter((r) => r.value === null) };
}

/** A purchase item's best Floor Stock match by name (shared words), for the Link suggestion; null = nothing close. */
export function suggestStockItem(purchaseName: string, items: QItem[]): QItem | null {
  const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9.]+/g, " ").split(" ").filter((w) => w.length > 1));
  const p = words(purchaseName);
  let best: { it: QItem; score: number } | null = null;
  for (const it of items) {
    if (it.kind !== "stock" || !it.active) continue;
    const w = words(it.name);
    const shared = [...w].filter((x) => p.has(x)).length;
    const score = shared / Math.max(w.size, 1);
    if (shared > 0 && score >= 0.5 && (!best || score > best.score)) best = { it, score };
  }
  return best?.it ?? null;
}

/** For the P&L: a count can stand for a day only when it was taken at most 6 days before it. */
export const COUNT_FRESH_DAYS = 6;
export function countFresh(countedOn: string | null, day: string) {
  if (!countedOn) return false;
  return (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${countedOn}T00:00:00Z`)) / 86_400_000 <= COUNT_FRESH_DAYS;
}
