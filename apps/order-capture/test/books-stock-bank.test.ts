// Books F2 + F3 on real rows (docs/FINANCIALS_PHASE_PLAN.md "F2 + F3 in detail"; migration 0031), with Floor Stock's
// answer stood in for (scope stock_quantities: counts only): link a purchase item to a Floor Stock item, its price from
// the latest bill × Floor Stock's Contents, typed prices and the extra per box, stock value, opening stock, the P&L's
// cost of goods used; bank accounts, month-end balances (correction with a reason), statement copies, an expense paid
// from an account. Owner only (D3); support reads (logged); another plant sees nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StockQuantities } from "@plantops/types";
import { rupees } from "@/lib/ledger";
import {
  AccountInput,
  addBankAccount,
  addBankStatementCopy,
  bankPage,
  editBankAccount,
  monthEndsSince,
  readBankStatementCopy,
  setBankBalance,
} from "@/server/bank";
import { addOtherExpense, booksPage, saveSort, setBooksStart, sortList } from "@/server/books";
import { kit } from "@/server/kit";
import { profitAndLoss, readPlParams } from "@/server/pl";
import { addVendor, recordPurchaseBill } from "@/server/purchase-entry";
import * as salaryLink from "@/server/salary-link";
import { linkPurchaseItem, setOpeningStock, setStockFactor, setStockPrice, stockPricesPage, stockValuePage } from "@/server/stock";
import * as stockLink from "@/server/stock-link";
import { asApp, auditRows, ocUser, plant, refused } from "./helpers";

const TODAY = "2026-11-28";
const a = plant();
const b = plant();
const accounts = ocUser(a.tenantId, ["accounts"], "Anmol");
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(300, 32), Buffer.from("\n%%EOF")]);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PREFORM = id(1);
const BOX = id(2);
const JAR = id(3);
const ITEMS: StockQuantities["items"] = [
  { item_id: PREFORM, name: "Preform 18.5 g", section: "Raw material", kind: "stock", unit: "pkt", second_unit: null, sku_id: null, active: true, content: { qty: 25, measure: "kg", second_is_pieces: false, damage_pct: 0 }, recipe: null },
  { item_id: BOX, name: "Bluemins 1 L", section: "Finished goods", kind: "finished", unit: "box", second_unit: null, sku_id: null, active: true, content: null, recipe: { per_box: 12, lines: [{ material_item_id: PREFORM, qty: 18.5, measure: "g" }] } },
  { item_id: JAR, name: "20 L jar", section: "Returnable items", kind: "stock", unit: "jar", second_unit: null, sku_id: null, active: true, content: null, recipe: null },
];
/** Floor Stock: counts from 1 Oct; 12 packets of preform until 28 Nov (10 then), 100 boxes, 480 jars. */
const answer = (on: string[]): stockLink.QuantitiesAnswer => ({
  state: "in",
  q: {
    items: ITEMS,
    stocks: on.map((d) => ({
      asked: d,
      counted_on: d >= "2026-10-01" ? d : null,
      closing: d >= "2026-10-01" ? [{ item_id: PREFORM, qty: d >= TODAY ? 10 : 12, second: null }, { item_id: BOX, qty: 100, second: null }, { item_id: JAR, qty: 480, second: null }] : [],
    })),
    production: { from: null, to: null, counted_days: 0, items: [] },
  },
});
const ids = { pitem: "", bank: "", bal: "" };

beforeEach(() => {
  vi.spyOn(kit, "branding").mockResolvedValue({ name: "Bluemins", brand_color: "#2a3a9a", logo_url: null, gstin: "21ABCDE1234F1Z5" } as never);
  vi.spyOn(kit, "plan").mockResolvedValue({ limits: { platform: {}, modules: {} } } as never);
  vi.spyOn(stockLink, "fetchStockQuantities").mockImplementation(async (tenantId, on) => (tenantId === a.tenantId ? answer(on) : { state: "in", q: { items: [], stocks: on.map((d) => ({ asked: d, counted_on: null, closing: [] })), production: { from: null, to: null, counted_days: 0, items: [] } } }));
  vi.spyOn(salaryLink, "fetchSalaryTotals").mockResolvedValue({ state: "off" });
});
afterEach(() => vi.restoreAllMocks());

describe("F2 stock prices", () => {
  it("setup: books from 1 Apr; a preform bill of 500 kg at ₹33.92 on 15 Oct, sorted as raw material", async () => {
    await setBooksStart(a.owner, { start_date: "2026-04-01" }, TODAY);
    const v = await addVendor(a.owner, { name: "Shree Preforms", gstin: "", state: "21", active: true } as never);
    await recordPurchaseBill(a.owner, { vendor_id: v.id, bill_date: "2026-10-15", adjustment: "0", lines: [{ item_name: "Preform 18.5 g (Shree)", quantity: "500", unit: "kg", rate: "33.92", gst_rate: 18 }] } as never);
    ids.pitem = (await sortList(a.owner)).items.find((i) => i.name === "Preform 18.5 g (Shree)")!.id;
    await saveSort(a.owner, { rows: [{ kind: "item", id: ids.pitem, group: "raw_material" }] });
  });

  it("only the owner looks (support reads, logged); a suggestion by name; linking gives ₹33.92 × 25 kg = ₹848 a packet", async () => {
    for (const u of [accounts, a.desk, a.staff, a.keeper]) expect((await refused(() => stockPricesPage(u, TODAY))).status, u.name).toBe(403);
    const before = await stockPricesPage(a.owner, TODAY);
    expect(before.items.find((i) => i.item_id === PREFORM)).toMatchObject({ suggestion: { id: ids.pitem }, price: { state: "none" } });
    for (const u of [accounts, a.support]) expect((await refused(() => linkPurchaseItem(u, { purchase_item_id: ids.pitem, stock_item_id: PREFORM }))).status, u.name).toBe(403);
    expect((await refused(() => linkPurchaseItem(a.owner, { purchase_item_id: ids.pitem, stock_item_id: id(99) }))).status).toBe(404);
    expect((await refused(() => linkPurchaseItem(a.owner, { purchase_item_id: ids.pitem, stock_item_id: BOX }))).message).toMatch(/finished product/);
    expect(await linkPurchaseItem(a.owner, { purchase_item_id: ids.pitem, stock_item_id: PREFORM })).toEqual({ changed: true });
    const after = await stockPricesPage(a.support, TODAY);
    expect(after.items.find((i) => i.item_id === PREFORM)!.price).toMatchObject({ state: "bought", per_unit: 848, rate: 33.92, factor: 25, how: "contents" });
    // the box from its recipe: 18.5 g of preform a bottle × 12
    const box = after.items.find((i) => i.item_id === BOX)!.price;
    expect(box.state).toBe("recipe");
    expect("per_unit" in box && box.per_unit).toBeCloseTo(18.5 * (848 / 25000) * 12, 3);
    expect((await asApp(a.tenantId, `select path from order_capture.support_views where path = '/books/stock'`)).rows).toHaveLength(1);
    expect((await auditRows(a.tenantId)).find((r) => r.action === "books.stock_link")?.details).toMatchObject({ purchase_item: "Preform 18.5 g (Shree)", stock_item: "Preform 18.5 g" });
  });

  it("the owner's number overrides Contents; a typed price and an extra per box from a date; never in the future", async () => {
    await setStockFactor(a.owner, { purchase_item_id: ids.pitem, factor: "20" });
    expect((await stockPricesPage(a.owner, TODAY)).items.find((i) => i.item_id === PREFORM)!.price).toMatchObject({ per_unit: 678.4, how: "typed" });
    await setStockFactor(a.owner, { purchase_item_id: ids.pitem, factor: null });
    await setStockPrice(a.owner, { stock_item_id: BOX, kind: "extra", from_date: "2026-11-01", amount: "4.82" }, TODAY);
    expect((await refused(() => setStockPrice(a.owner, { stock_item_id: PREFORM, kind: "extra", from_date: "2026-11-01", amount: "1" }, TODAY))).message).toMatch(/only for finished/);
    expect((await refused(() => setStockPrice(a.owner, { stock_item_id: JAR, kind: "typed", from_date: "2026-11-29", amount: "1" }, TODAY))).message).toMatch(/future/);
    const page = await stockPricesPage(a.owner, TODAY);
    expect(page.items.find((i) => i.item_id === BOX)!.price).toMatchObject({ state: "recipe", extra: 4.82 });
    expect(page.items.find((i) => i.item_id === JAR)!.price).toEqual({ state: "none", why: "no_price" });
  });

  it("stock value on a date: by group, the jar not valued and listed; opening stock on the start date", async () => {
    const v = await stockValuePage(a.owner, TODAY, TODAY);
    expect(v.value!.counted_on).toBe(TODAY);
    expect(rupees(v.value!.totals.raw_material)).toBe("8480.00");
    expect(v.value!.unpriced.map((r) => r.name)).toEqual(["20 L jar"]);
    expect(v.value!.rows.find((r) => r.item_id === JAR)!.group).toBe("other");
    expect((await refused(() => setOpeningStock(accounts, { values: { raw_material: "120000" } }))).status).toBe(403);
    expect(await setOpeningStock(a.owner, { values: { raw_material: "120000", packing: "45000", consumables: "0", finished: "25000", other: "0" } })).toEqual({ changed: 3 });
    expect(await setOpeningStock(a.owner, { values: { raw_material: "120000", packing: "45000", consumables: "0", finished: "25000", other: "0" } })).toEqual({ changed: 0 });
    expect(rupees((await stockValuePage(a.owner, TODAY, TODAY)).opening!.packing)).toBe("45000.00");
  });

  it("the P&L: November's cost of goods = what was used (12 → 10 packets, boxes worth more); October not counted at its start = what was bought", async () => {
    const r = await profitAndLoss(a.owner, readPlParams({ period: "custom", from: "2026-10-01", to: TODAY }, TODAY));
    const pl = r.pl!;
    expect(pl.trust).toMatchObject({ stockUsed: ["2026-11"], stockNotKnown: ["2026-10"] });
    expect(rupees(pl.cogsTotal.values[0]!)).toBe("16960.00");
    // nothing bought in Nov; 2 packets × ₹848 used, less the boxes' value rising by the ₹4.82 extra from 1 Nov (100 × ₹4.82)
    expect(rupees(pl.cogsTotal.values[1]!)).toBe("1214.00");
    expect(r.stock.unpriced).toEqual(["20 L jar"]);
  });
});

describe("F3 bank accounts", () => {
  it("only the owner adds one (last 4 digits only) with its balance on 31 Mar; same name twice refused", async () => {
    expect((await refused(() => addBankAccount(accounts, { name: "SBI current", kind: "current" }))).status).toBe(403);
    expect(AccountInput.safeParse({ name: "SBI current", last4: "44171", kind: "current" }).success).toBe(false); // the route refuses; the database too
    ids.bank = (await addBankAccount(a.owner, { name: "SBI current", last4: "4417", kind: "current", opening_balance: "210450" })).id;
    expect((await refused(() => addBankAccount(a.owner, { name: "sbi CURRENT", kind: "savings" }))).status).toBe(409);
    const p = await bankPage(a.owner, TODAY);
    expect(p.accounts[0]).toMatchObject({ name: "SBI current", last4: "4417", balances: [{ on_date: "2026-03-31", balance: "210450.00", change: null }] });
    expect(p.accounts[0]!.missing).toEqual(monthEndsSince("2026-04-01", TODAY));
    expect(monthEndsSince("2026-04-01", TODAY)).toHaveLength(7); // 30 Apr … 31 Oct
  });

  it("month ends only, after the month is over; a second balance needs a reason; the latest wins; audited", async () => {
    expect((await refused(() => setBankBalance(a.owner, ids.bank, { on_date: "2026-10-15", balance: "1" }, TODAY))).message).toMatch(/month end/);
    expect((await refused(() => setBankBalance(a.owner, ids.bank, { on_date: "2026-11-30", balance: "1" }, TODAY))).message).toMatch(/after the month has ended/);
    ids.bal = (await setBankBalance(a.owner, ids.bank, { on_date: "2026-10-31", balance: "-96700" }, TODAY)).id!;
    expect((await refused(() => setBankBalance(a.owner, ids.bank, { on_date: "2026-10-31", balance: "296700" }, TODAY))).message).toMatch(/Give a reason/);
    await setBankBalance(a.owner, ids.bank, { on_date: "2026-10-31", balance: "296700", reason: "Typing mistake" }, TODAY);
    expect(await setBankBalance(a.owner, ids.bank, { on_date: "2026-10-31", balance: "296700.00", reason: "again" }, TODAY)).toEqual({ id: null, unchanged: true });
    const acc = (await bankPage(a.owner, TODAY)).accounts[0]!;
    expect(acc.balances.at(-1)).toMatchObject({ on_date: "2026-10-31", balance: "296700.00", change: "86250.00", corrected: { reason: "Typing mistake", by: "Sujata" } });
    expect(acc.missing).not.toContain("2026-10-31");
    expect((await auditRows(a.tenantId)).filter((r) => r.action === "books.bank_balance_fix")).toHaveLength(1);
  });

  it("a statement copy: owner adds, owner and support read; Accounts can't; another plant: not found", async () => {
    const latest = (await bankPage(a.owner, TODAY)).accounts[0]!.balances.at(-1)!;
    const f = await addBankStatementCopy(a.owner, latest.id, PDF, "oct.pdf");
    expect((await readBankStatementCopy(a.support, f.id)).data.equals(PDF)).toBe(true);
    expect((await refused(() => readBankStatementCopy(accounts, f.id))).status).toBe(403);
    expect((await refused(() => readBankStatementCopy(b.owner, f.id))).status).toBe(404);
    expect((await bankPage(a.owner, TODAY)).accounts[0]!.balances.at(-1)!.files).toHaveLength(1);
  });

  it("an other expense paid from the account keeps its name; UPI with an account, another plant's or a switched-off account refused", async () => {
    const e = await addOtherExpense(a.owner, { spent_on: "2026-11-04", pl_group: "power", amount: "46850", paid_from: "bank", bank_account_id: ids.bank }, TODAY);
    expect((await booksPage(a.owner, "2026-11", TODAY)).expenses.find((x) => x.id === e.id)?.paid_from_name).toBe("SBI current");
    expect((await refused(() => addOtherExpense(a.owner, { spent_on: "2026-11-04", pl_group: "power", amount: "1", paid_from: "upi", bank_account_id: ids.bank }, TODAY))).message).toMatch(/Paid from: Bank/);
    await setBooksStart(b.owner, { start_date: "2026-04-01" }, TODAY);
    expect((await refused(() => addOtherExpense(b.owner, { spent_on: "2026-11-04", pl_group: "power", amount: "1", paid_from: "bank", bank_account_id: ids.bank }, TODAY))).message).toMatch(/isn't on the list/);
    await editBankAccount(a.owner, ids.bank, { active: false });
    expect((await refused(() => addOtherExpense(a.owner, { spent_on: "2026-11-05", pl_group: "power", amount: "2", paid_from: "bank", bank_account_id: ids.bank }, TODAY))).message).toMatch(/isn't on the list/);
    expect((await bankPage(b.owner, TODAY)).accounts).toEqual([]);
  });
});
