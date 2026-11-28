// Books F2, the pure rules (docs/FINANCIALS_PHASE_PLAN.md "F2 + F3 in detail"): bought units → counted units (Floor
// Stock's Contents or the owner's number), the latest purchase bill on or before a date, a typed price as fallback, "made
// from" one step, finished goods from the recipe (+ damage, × bottles per box, + extra per box), stock value with loose
// pieces and unpriced items listed, groups, the name suggestion, a fresh count, and the P&L's cost of goods used.
import { describe, expect, it } from "vitest";
import type { StockQuantities } from "@plantops/types";
import { buildPl } from "@/lib/pl";
import { countFresh, factorFor, pricesOn, stockGroupOf, stockValue, suggestStockItem, unitMeasure, type Bought, type QItem, type Typed } from "@/lib/stock-value";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number, over: Partial<QItem>): QItem => ({ item_id: id(n), name: `Item ${n}`, section: "Raw material", kind: "stock", unit: "pkt", second_unit: null, sku_id: null, active: true, content: null, recipe: null, ...over });

const PREFORM = item(1, { name: "Preform 18.5 g", unit: "pkt", content: { qty: 25, measure: "kg", second_is_pieces: false, damage_pct: 0.01 } });
const CAP = item(2, { name: "Cap D Blue", unit: "box", section: "Consumable", content: { qty: 8000, measure: "pcs", second_is_pieces: false, damage_pct: 0 } });
const LABEL = item(3, { name: "Label BM 1L", unit: "bundle", second_unit: "count", section: "Consumable", content: { qty: 500, measure: "pcs", second_is_pieces: true, damage_pct: 0 } });
const BOTTLE = item(4, { name: "Empty bottle 1L", unit: "pkt", content: { qty: 200, measure: "pcs", second_is_pieces: false, damage_pct: 0 }, recipe: { per_box: null, lines: [{ material_item_id: id(1), qty: 18.5, measure: "g" }] } });
const JAR = item(5, { name: "20 L jar (returnable)", unit: "jar", section: "Returnable" });
const BOX = item(6, { name: "Bluemins 1 L", unit: "box", kind: "finished", section: "Finished goods", recipe: { per_box: 12, lines: [{ material_item_id: id(2), qty: 1, measure: "pcs" }, { material_item_id: id(3), qty: 1, measure: "pcs" }] } });
const BOX2 = item(7, { name: "Mr.Charge 1 L", unit: "box", kind: "finished", recipe: { per_box: 12, lines: [{ material_item_id: id(5), qty: 1, measure: "pcs" }] } });
const ITEMS = [PREFORM, CAP, LABEL, BOTTLE, JAR, BOX, BOX2];

const bought = (stock: QItem, over: Partial<Bought>): Bought => ({ stock_item_id: stock.item_id, purchase_item_id: id(100 + Number(stock.item_id.slice(-2))), purchase_item: stock.name, bill: "PB-0001", bill_date: "2026-10-01", unit: "kg", qty: 1, amount: 1, factor: null, at: "2026-10-01T10:00:00Z", ...over });
const BOUGHT: Bought[] = [
  bought(PREFORM, { bill: "PB-0040", bill_date: "2026-10-10", unit: "kg", qty: 500, amount: 16000 }), // ₹32.00 a kg
  bought(PREFORM, { bill: "PB-0046", bill_date: "2026-11-12", unit: "Kgs", qty: 500, amount: 16960 }), // ₹33.92 a kg
  bought(CAP, { bill: "PB-0044", bill_date: "2026-11-04", unit: "nos", qty: 16000, amount: 6400 }), // ₹0.40 a piece
  bought(LABEL, { bill: "PB-0045", bill_date: "2026-11-05", unit: "roll", qty: 10, amount: 3000 }), // per roll: units don't match
];
const TYPED: Typed[] = [
  { stock_item_id: LABEL.item_id, kind: "typed", from_date: "2026-04-01", amount: 150, at: "2026-11-01T00:00:00Z" }, // only when units don't match? no: bought wins when it can
  { stock_item_id: BOX.item_id, kind: "extra", from_date: "2026-11-01", amount: 4.82, at: "2026-11-01T00:00:00Z" },
];

describe("units", () => {
  it("bought units as measures", () => {
    expect([unitMeasure("Kgs"), unitMeasure("kg."), unitMeasure("nos"), unitMeasure("Ltr"), unitMeasure("roll"), unitMeasure(null)]).toEqual(["kg", "kg", "pcs", "L", null, null]);
  });
  it("1 counted unit = N bought units: Contents, the owner's number, the same unit, or unknown", () => {
    expect(factorFor(PREFORM, "kg", null)).toEqual({ factor: 25, how: "contents" });
    expect(factorFor(PREFORM, "g", null)).toEqual({ factor: 25000, how: "contents" });
    expect(factorFor(CAP, "nos", null)).toEqual({ factor: 8000, how: "contents" });
    expect(factorFor(LABEL, "roll", null)).toBeNull();
    expect(factorFor(LABEL, "roll", 4)).toEqual({ factor: 4, how: "typed" });
    expect(factorFor(JAR, "jar", null)).toEqual({ factor: 1, how: "same_unit" });
    expect(factorFor(PREFORM, "pcs", null)).toBeNull(); // weight vs pieces
  });
});

describe("prices on a date", () => {
  const nov = pricesOn(ITEMS, BOUGHT, TYPED, "2026-11-28");
  it("the latest bill on or before the date, × the counted unit", () => {
    expect(nov.get(PREFORM.item_id)).toMatchObject({ state: "bought", per_unit: 848, bill: "PB-0046", rate: 33.92, factor: 25, how: "contents" });
    expect(pricesOn(ITEMS, BOUGHT, TYPED, "2026-11-01").get(PREFORM.item_id)).toMatchObject({ per_unit: 800, bill: "PB-0040" });
    expect(pricesOn(ITEMS, BOUGHT, TYPED, "2026-10-01").get(PREFORM.item_id)).toEqual({ state: "none", why: "no_price" });
    expect(nov.get(CAP.item_id)).toMatchObject({ state: "bought", per_unit: 3200 });
  });
  it("units that don't match fall back to a typed price; without one they say so", () => {
    expect(nov.get(LABEL.item_id)).toEqual({ state: "typed", per_unit: 150, from: "2026-04-01" });
    const noTyped = pricesOn(ITEMS, BOUGHT, [], "2026-11-28");
    expect(noTyped.get(LABEL.item_id)).toMatchObject({ state: "units", purchase_item: "Label BM 1L", unit: "roll" });
    const withFactor = pricesOn(ITEMS, BOUGHT.map((b) => (b.stock_item_id === LABEL.item_id ? { ...b, factor: 0.5 } : b)), [], "2026-11-28");
    expect(withFactor.get(LABEL.item_id)).toMatchObject({ state: "bought", per_unit: 150, how: "typed" });
  });
  it("made from preform (one step): 18.5 g a bottle × 200 bottles a packet", () => {
    const p = nov.get(BOTTLE.item_id)!;
    const perGram = 848 / (25000 * (1 - 0.0001));
    expect(p).toMatchObject({ state: "made_from", from: ["Preform 18.5 g"] });
    expect("per_unit" in p && p.per_unit).toBeCloseTo(18.5 * perGram * 200, 3);
  });
  it("a finished box from its recipe: (cap ₹0.40 + label ₹0.30) × 12 + ₹4.82 extra", () => {
    expect(nov.get(BOX.item_id)).toMatchObject({ state: "recipe", per_bottle: 0.7, per_box: 12, extra: 4.82, per_unit: 13.22 });
    expect(pricesOn(ITEMS, BOUGHT, TYPED, "2026-10-31").get(BOX.item_id)).toMatchObject({ state: "none", why: "no_recipe_price", detail: "Cap D Blue" });
    expect(nov.get(BOX2.item_id)).toEqual({ state: "none", why: "no_recipe_price", detail: "20 L jar (returnable)" });
    expect(nov.get(JAR.item_id)).toEqual({ state: "none", why: "no_price" });
  });
});

describe("stock value", () => {
  const stock: StockQuantities["stocks"][number] = {
    asked: "2026-11-28",
    counted_on: "2026-11-27",
    closing: [
      { item_id: PREFORM.item_id, qty: 12, second: null },
      { item_id: LABEL.item_id, qty: 14, second: 250 },
      { item_id: BOX.item_id, qty: 900, second: null },
      { item_id: JAR.item_id, qty: 480, second: null },
      { item_id: CAP.item_id, qty: 0, second: null },
    ],
  };
  const groupOf = (it: QItem) => stockGroupOf(it, it.item_id === CAP.item_id ? "packing" : null);
  it("quantity × price by group, loose pieces counted, the unpriced listed, the count date said", () => {
    const v = stockValue(ITEMS, stock, pricesOn(ITEMS, BOUGHT, TYPED, "2026-11-28"), groupOf);
    expect(v.counted_on).toBe("2026-11-27");
    expect(v.totals.raw_material).toBe(1_017_600n); // 12 × ₹848
    expect(v.totals.packing).toBe(217_500n); // label by its name's guess: (14 + 250/500) × ₹150
    expect(v.totals.finished).toBe(1_189_800n); // 900 × ₹13.22
    expect(v.total).toBe(1_017_600n + 217_500n + 1_189_800n);
    expect(v.unpriced.map((r) => r.name)).toEqual(["20 L jar (returnable)"]);
    expect(v.rows.some((r) => r.item_id === CAP.item_id)).toBe(false); // nothing counted
  });
  it("groups, the name suggestion, a fresh count", () => {
    expect([stockGroupOf(BOX, null), stockGroupOf(PREFORM, null), stockGroupOf(JAR, null), stockGroupOf(CAP, "consumables")]).toEqual(["finished", "raw_material", "other", "consumables"]);
    expect(suggestStockItem("Preform 18.5g (Shree)", ITEMS)?.name).toBe("Preform 18.5 g");
    expect(suggestStockItem("Freight", ITEMS)).toBeNull();
    expect([countFresh("2026-10-25", "2026-10-31"), countFresh("2026-10-24", "2026-10-31"), countFresh(null, "2026-10-31")]).toEqual([true, false, false]);
  });
});

describe("the P&L's cost of goods used", () => {
  it("opening + bought − closing where stock is known at both ends; else what was bought", () => {
    const values: Record<string, bigint> = { "2026-09-30": 24_150_000n, "2026-10-31": 26_604_000n };
    const pl = buildPl(
      { sales: [], costs: [{ date: "2026-10-05", group: "raw_material", amount: 31_800_000n, source: "purchase", label: "Preform" }, { date: "2026-11-05", group: "raw_material", amount: 30_300_000n, source: "purchase", label: "Preform" }], writeOffs: [], salary: { state: "off" }, stockAt: (d) => values[d] ?? null },
      "2026-10-01",
      "2026-11-28",
    );
    expect(pl.cogsTotal.values).toEqual([24_150_000n + 31_800_000n - 26_604_000n, 30_300_000n]);
    expect(pl.openingStock.values).toEqual([24_150_000n, null]);
    expect(pl.closingStock.values).toEqual([26_604_000n, null]);
    expect(pl.trust).toMatchObject({ stockUsed: ["2026-10"], stockNotKnown: ["2026-11"] });
  });
});
