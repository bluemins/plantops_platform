// Business details → Setup checklist, Sales' part (docs/SETUP_CHECKLIST_PHASE_PLAN.md SC-2), on real rows: each step moves
// from To do through In progress to Done as the owner does the work; another plant's rows never count; Floor Stock and
// Attendance answers stood in for; only the platform's "setup" ticket opens the endpoint; counts only, never money.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { StockQuantities } from "@plantops/types";
import { GET as setupRoute } from "@/app/api/plantops/setup/route";
import { addBankAccount, setBankBalance } from "@/server/bank";
import { addOtherExpense, addRepeat, saveSort, setBooksStart, sortList } from "@/server/books";
import { addListItem, startCashBook } from "@/server/cash";
import { kit } from "@/server/kit";
import { addVendor, recordPurchaseBill } from "@/server/purchase-entry";
import * as salaryLink from "@/server/salary-link";
import { monthList, setupFor } from "@/server/setup";
import { setOpeningStock } from "@/server/stock";
import * as stockLink from "@/server/stock-link";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asOwner, plant } from "./helpers";

const TODAY = "2026-11-28";
const a = plant();
const b = plant();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ITEMS: StockQuantities["items"] = [
  { item_id: id(1), name: "Preform 18.5 g", section: "Raw material", kind: "stock", unit: "pkt", second_unit: null, sku_id: null, active: true, content: { qty: 25, measure: "kg", second_is_pieces: false, damage_pct: 0 }, recipe: null },
  { item_id: id(3), name: "20 L jar", section: "Returnable items", kind: "stock", unit: "jar", second_unit: null, sku_id: null, active: true, content: null, recipe: null },
];
const counted = (on: string[]): stockLink.QuantitiesAnswer => ({
  state: "in",
  q: { items: ITEMS, stocks: on.map((d) => ({ asked: d, counted_on: d, closing: [{ item_id: id(1), qty: 12, second: null }, { item_id: id(3), qty: 480, second: null }] })), production: { from: null, to: null, counted_days: 0, items: [] } },
});
const paidMonths = (months: string[]): salaryLink.SalaryAnswer => ({ state: "in", totals: { months: months.map((month) => ({ month, cost_paise: 1, people: 1 })), paid: [], advances: [], last_paid_month: months.at(-1) ?? null } });
const stepsOf = async (tenantId: string) => Object.fromEntries((await setupFor(tenantId, TODAY)).steps.map((s) => [s.key, s]));
const V = { name: "Balaji Sales Sambalpur", gstin: "21AFFPJ6952A1ZY", terms: "Due on Receipt", active: true } as Parameters<typeof addVendor>[1];

let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
});
afterAll(() => platform.close());
beforeEach(() => {
  vi.spyOn(kit, "branding").mockResolvedValue({ name: "Bluemins", brand_color: "#2a3a9a", logo_url: null, gstin: "21ABCDE1234F1Z5" } as never);
  vi.spyOn(kit, "plan").mockResolvedValue({ limits: { platform: {}, modules: {} } } as never);
  vi.spyOn(stockLink, "fetchStockQuantities").mockImplementation(async (_t, on) => counted(on));
  vi.spyOn(salaryLink, "fetchSalaryTotals").mockResolvedValue(paidMonths(["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"]));
});
afterEach(() => vi.restoreAllMocks());

describe("month list", () => {
  it("short months, the year only when two years show, at most 4", () => {
    expect(monthList(["2026-09", "2026-10"])).toBe("Sep, Oct");
    expect(monthList(["2026-12", "2027-01"])).toBe("Dec 2026, Jan 2027");
    expect(monthList(["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"])).toBe("Apr, May, Jun, Jul +2 more");
  });
});

describe("a new plant", () => {
  it("everything to do or waiting; steps that don't apply are left out", async () => {
    const s = await stepsOf(b.tenantId);
    expect(s["books.start"]).toEqual({ key: "books.start", status: "todo" });
    for (const k of ["books.bank_opening", "books.bank_months", "books.power", "books.opening_stock", "books.salary"]) expect(s[k]!.status, k).toBe("waiting");
    expect(s["books.repeat"]!.status).toBe("todo");
    expect(s["cash.started"]!.status).toBe("todo");
    expect(s["cash.vehicles"]!.status).toBe("todo");
    // no GST bills, no GST vendors, no 20 L list, no delivered orders: not asked
    for (const k of ["gst.salesperson", "gst.waiting", "purchases.gst_tick", "cash.jar_month", "orders.unbilled"]) expect(s[k], k).toBeUndefined();
  });

  it("Floor Stock or Attendance off: their steps left out; not answering: unknown", async () => {
    vi.spyOn(stockLink, "fetchStockQuantities").mockResolvedValue({ state: "off" });
    vi.spyOn(salaryLink, "fetchSalaryTotals").mockResolvedValue({ state: "off" });
    await setBooksStart(b.owner, { start_date: "2026-04-01" }, TODAY);
    let s = await stepsOf(b.tenantId);
    expect(s["books.stock_prices"]).toBeUndefined();
    expect(s["books.salary"]).toBeUndefined();
    vi.spyOn(stockLink, "fetchStockQuantities").mockResolvedValue({ state: "unreachable" });
    vi.spyOn(salaryLink, "fetchSalaryTotals").mockResolvedValue({ state: "unreachable" });
    s = await stepsOf(b.tenantId);
    expect(s["books.stock_prices"]).toMatchObject({ status: "unknown", detail: "Floor Stock didn't answer just now" });
    expect(s["books.salary"]).toMatchObject({ status: "unknown", detail: "Attendance didn't answer just now" });
  });
});

describe("the owner works through the Books steps", () => {
  it("start date: bank, power and opening stock open up", async () => {
    await setBooksStart(a.owner, { start_date: "2026-04-01" }, TODAY);
    const s = await stepsOf(a.tenantId);
    expect(s["books.start"]!.status).toBe("done");
    expect(s["books.bank_opening"]).toMatchObject({ status: "todo", detail: "No bank account added yet" });
    expect(s["books.power"]).toMatchObject({ status: "todo", detail: "No electricity cost for Apr, May, Jun, Jul +3 more" });
    expect(s["books.opening_stock"]!.status).toBe("todo");
    // salary paid Apr–Sep; Oct not yet
    expect(s["books.salary"]).toMatchObject({ status: "doing", detail: "Not paid yet: Oct" });
    // a counted preform without a price; the 20 L jars may stay without one
    expect(s["books.stock_prices"]).toMatchObject({ status: "doing", detail: "1 counted item without a price" });
  });

  it("a bank account with its opening balance, then month ends: Missing shrinks to Done", async () => {
    const acc = await addBankAccount(a.owner, { name: "SBI current", last4: "4417", kind: "current", opening_balance: "210450" });
    let s = await stepsOf(a.tenantId);
    expect(s["books.bank_opening"]!.status).toBe("done");
    expect(s["books.bank_months"]).toMatchObject({ status: "todo", detail: "Missing: Apr, May, Jun, Jul +3 more" });
    for (const d of ["2026-04-30", "2026-05-31", "2026-06-30", "2026-07-31", "2026-08-31"]) await setBankBalance(a.owner, acc.id, { on_date: d, balance: "250000" }, TODAY);
    s = await stepsOf(a.tenantId);
    expect(s["books.bank_months"]).toMatchObject({ status: "doing", detail: "Missing: Sep, Oct" });
    // a second account without its opening balance
    await addBankAccount(a.owner, { name: "SBI savings", kind: "savings" });
    s = await stepsOf(a.tenantId);
    expect(s["books.bank_opening"]).toMatchObject({ status: "doing", detail: "1 of 2 accounts have it" });
  });

  it("electricity, repeat expenses, opening stock and sorting", async () => {
    for (const m of ["04", "05", "06", "07", "08", "09"])
      await addOtherExpense(a.owner, { spent_on: `2026-${m}-10`, pl_group: "power", amount: "46850", paid_from: "upi", paid_to: "TPCODL", confirm_duplicate: true } as never, TODAY);
    await addRepeat(a.owner, { name: "Rent", pl_group: "rent", amount: "15000", paid_from: "upi", day: 5 } as never);
    await setOpeningStock(a.owner, { values: { raw_material: "120000" } });
    const v = await addVendor(a.owner, V);
    await recordPurchaseBill(a.owner, { vendor_id: v.id, bill_date: "2026-11-05", adjustment: "0", lines: [{ item_name: "Preform 18.5 g", quantity: "25", unit: "kg", rate: "153.68", gst_rate: 18 }] } as never);
    let s = await stepsOf(a.tenantId);
    expect(s["books.power"]).toMatchObject({ status: "doing", detail: "No electricity cost for Oct" });
    expect(s["books.repeat"]!.status).toBe("done");
    expect(s["books.opening_stock"]!.status).toBe("done");
    expect(s["books.sort"]).toMatchObject({ status: "doing", detail: "1 cost not sorted yet" });
    const item = (await sortList(a.owner)).items.find((i) => i.name === "Preform 18.5 g")!;
    await saveSort(a.owner, { rows: [{ kind: "item", id: item.id, group: "raw_material" }] });
    s = await stepsOf(a.tenantId);
    expect(s["books.sort"]!.status).toBe("done");
    // the GST vendor's bill isn't ticked "GST bill" yet
    expect(s["purchases.gst_tick"]).toMatchObject({ status: "todo", detail: "1 of 1 bill not ticked" });
    await asOwner("update order_capture.purchase_bills set gst_bill = true where tenant_id = $1", [a.tenantId]);
    expect((await stepsOf(a.tenantId))["purchases.gst_tick"]!.status).toBe("done");
  });

  it("cash book started and a vehicle added", async () => {
    await startCashBook(a.owner, { date: "2026-11-20", counted: "5000" }, TODAY);
    await addListItem(a.owner, { list: "vehicle", name: "Mini" });
    const s = await stepsOf(a.tenantId);
    expect(s["cash.started"]!.status).toBe("done");
    expect(s["cash.vehicles"]!.status).toBe("done");
  });

  it("plant B's rows never count for A, nor A's for B", async () => {
    const s = await stepsOf(b.tenantId);
    expect(s["books.bank_opening"]).toMatchObject({ status: "todo", detail: "No bank account added yet" });
    expect(s["books.repeat"]!.status).toBe("todo");
    expect(s["cash.started"]!.status).toBe("todo");
    expect(s["purchases.gst_tick"]).toBeUndefined();
  });

  it("the answer carries keys, statuses and counts only: no rupees, names or phones", async () => {
    const text = JSON.stringify(await setupFor(a.tenantId, TODAY));
    expect(text).not.toMatch(/₹|46850|210450|Sujata|Balaji|TPCODL|SBI|Mini|\d{10}/);
  });
});

describe("GET /api/plantops/setup", () => {
  const ask = (token: string | null) => setupRoute(new Request("http://localhost:3005/api/plantops/setup", { headers: token ? { authorization: `Bearer ${token}` } : {} }));

  it("the platform's setup ticket gets the steps for that plant", async () => {
    const res = await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "setup" }, "order_capture", "60s"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { steps: { key: string; status: string }[] };
    expect(body.steps.find((s) => s.key === "books.start")).toEqual({ key: "books.start", status: "done" });
  });

  it("no ticket, a tile ticket, another module's ticket or a login token: 401", async () => {
    expect((await ask(null)).status).toBe(401);
    expect((await ask(await platform.summaryToken("order_capture", a.tenantId))).status).toBe(401);
    expect((await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "setup" }, "floor_stock", "60s"))).status).toBe(401);
    expect((await ask(await platform.loginToken(["tenant_admin"]))).status).toBe(401);
  });
});
