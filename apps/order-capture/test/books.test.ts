// Books F1 on real rows (docs/FINANCIALS_PHASE_PLAN.md "F1 in detail"; migration 0030): the start date, other expenses
// (cash refused, dates checked, the look-alike warning, cancel with a reason), repeat expenses confirmed once a month
// (the database refuses a second), sorting costs with an audit line, bill copies, and the Profit & Loss from a purchase
// bill + a cash-book expense + other expenses + a write-off + Attendance's salary. Owner only (D3): Accounts, Order desk,
// plant staff and Store keepers are refused; PlantOps support reads (logged) and never writes; another plant sees nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rupees } from "@/lib/ledger";
import {
  addOtherExpense,
  addOtherExpenseCopy,
  addRepeat,
  booksPage,
  CancelInput,
  cancelOtherExpense,
  confirmRepeat,
  editRepeat,
  readOtherExpenseCopy,
  saveSort,
  setBooksStart,
  sortList,
} from "@/server/books";
import { addEntry, cashLists, startCashBook } from "@/server/cash";
import { kit } from "@/server/kit";
import { profitAndLoss, readPlParams } from "@/server/pl";
import { addVendor, recordPurchaseBill } from "@/server/purchase-entry";
import * as salaryLink from "@/server/salary-link";
import { asApp, auditRows, dbError, ocUser, plant, refused } from "./helpers";

const TODAY = "2026-11-28";
const a = plant();
const b = plant();
const accounts = ocUser(a.tenantId, ["accounts"], "Anmol");
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(500, 32), Buffer.from("\n%%EOF")]);
const exp = (over: Record<string, unknown> = {}) => ({ spent_on: "2026-11-04", pl_group: "power" as const, amount: "46850", paid_from: "bank" as const, paid_from_name: "SBI current", paid_to: "TPCODL", ...over });
const ids = { power: "", repeat: "", rentNov: "", item: "", cat: "" };

beforeEach(() => {
  vi.spyOn(kit, "branding").mockResolvedValue({ name: "Bluemins", brand_color: "#2a3a9a", logo_url: null, gstin: "21ABCDE1234F1Z5" } as never);
  vi.spyOn(kit, "plan").mockResolvedValue({ limits: { platform: {}, modules: {} } } as never);
});
afterEach(() => vi.restoreAllMocks());

describe("books: start date and who may open it", () => {
  it("nothing can be entered before the start date is set", async () => {
    expect((await refused(() => addOtherExpense(a.owner, exp(), TODAY))).message).toMatch(/start date first/);
    expect((await booksPage(a.owner, "2026-11", TODAY)).start).toBeNull();
  });

  it("only the owner sets it; not in the future; audited", async () => {
    for (const u of [accounts, a.desk, a.staff, a.keeper, a.support]) expect((await refused(() => setBooksStart(u, { start_date: "2026-04-01" }, TODAY))).status, u.name).toBe(403);
    expect((await refused(() => setBooksStart(a.owner, { start_date: "2026-12-01" }, TODAY))).status).toBe(400);
    expect(await setBooksStart(a.owner, { start_date: "2026-04-01" }, TODAY)).toEqual({ start_date: "2026-04-01" });
    expect((await booksPage(a.owner, "2026-11", TODAY)).start).toBe("2026-04-01");
    expect((await auditRows(a.tenantId)).filter((r) => r.action === "books.start")).toHaveLength(1);
  });

  it("Accounts, Order desk, plant staff and Store keepers can't even look (D3); support reads and is logged", async () => {
    for (const u of [accounts, a.desk, a.staff, a.keeper]) {
      expect((await refused(() => booksPage(u, "2026-11", TODAY))).status, u.name).toBe(403);
      expect((await refused(() => sortList(u))).status, u.name).toBe(403);
      expect((await refused(() => profitAndLoss(u, readPlParams({}, TODAY)))).status, u.name).toBe(403);
    }
    expect((await booksPage(a.support, "2026-11", TODAY)).start).toBe("2026-04-01");
    const views = (await asApp(a.tenantId, `select path from order_capture.support_views where path like '/books%'`)).rows;
    expect(views).toEqual([{ path: "/books?m=2026-11" }]);
  });
});

describe("other expenses", () => {
  it("cash is refused (cash book), a future date or one before the start too", async () => {
    expect((await refused(() => addOtherExpense(a.owner, exp({ paid_from: "cash" }), TODAY))).message).toMatch(/Cash book/);
    expect((await refused(() => addOtherExpense(a.owner, exp({ spent_on: "2026-11-29" }), TODAY))).message).toMatch(/future/);
    expect((await refused(() => addOtherExpense(a.owner, exp({ spent_on: "2026-03-31" }), TODAY))).message).toMatch(/start on 2026-04-01/);
    expect((await refused(() => addOtherExpense(accounts, exp(), TODAY))).status).toBe(403);
    expect((await refused(() => addOtherExpense(a.support, exp(), TODAY))).status).toBe(403);
  });

  it("the owner saves OE-0001; it shows on the month with its group total; audited", async () => {
    const s = await addOtherExpense(a.owner, exp(), TODAY);
    expect(s).toMatchObject({ ref: "OE-0001", amount: "46850.00", group: "power" });
    ids.power = s.id;
    const p = await booksPage(a.owner, "2026-11", TODAY);
    expect(p.expenses.map((e) => [e.ref, e.group, e.amount, e.paid_to])).toEqual([["OE-0001", "power", "46850.00", "TPCODL"]]);
    expect(p.totals).toEqual([{ group: "power", amount: "46850.00" }]);
    expect((await auditRows(a.tenantId)).find((r) => r.action === "books.expense")?.details).toMatchObject({ ref: "OE-0001", group: "Power", amount: "46850.00" });
  });

  it("the same amount within 3 days in a purchase bill or the cash book: 409 'Save anyway?', then saved when confirmed", async () => {
    const v = await addVendor(a.owner, { name: "Bhubaneswar Test Lab", gstin: "", state: "21", active: true } as never);
    await recordPurchaseBill(a.owner, { vendor_id: v.id, bill_date: "2026-11-17", adjustment: "0", lines: [{ item_name: "FSSAI lab test", quantity: "1", unit: "nos", rate: "6500", gst_rate: 0 }] } as never);
    const r = await refused(() => addOtherExpense(a.owner, exp({ spent_on: "2026-11-18", pl_group: "licences_testing", amount: "6500" }), TODAY));
    expect(r.status).toBe(409);
    expect(r.message).toMatch(/looks like Purchase bill PB-0001 \(Bhubaneswar Test Lab\) on 2026-11-17\. Save anyway\?/);
    expect((await addOtherExpense(a.owner, exp({ spent_on: "2026-11-18", pl_group: "licences_testing", amount: "6500", confirm_duplicate: true }), TODAY)).ref).toBe("OE-0002");
    // 4 days apart: no warning
    expect((await addOtherExpense(a.owner, exp({ spent_on: "2026-11-22", pl_group: "office", amount: "6500" }), TODAY)).ref).toBe("OE-0003");
  });

  it("cancel needs a reason (≥ 3 letters); once only; the row stays, crossed out; audited", async () => {
    expect(CancelInput.safeParse({ reason: "x" }).success).toBe(false);
    expect((await refused(() => cancelOtherExpense(accounts, ids.power, { reason: "wrong" }))).status).toBe(403);
    const oe3 = (await booksPage(a.owner, "2026-11", TODAY)).expenses.find((e) => e.ref === "OE-0003")!;
    await cancelOtherExpense(a.owner, oe3.id, { reason: "Entered twice" });
    expect((await refused(() => cancelOtherExpense(a.owner, oe3.id, { reason: "again" }))).status).toBe(409);
    const p = await booksPage(a.owner, "2026-11", TODAY);
    expect(p.expenses.find((e) => e.ref === "OE-0003")?.cancelled).toEqual({ by: "Sujata", reason: "Entered twice" });
    expect(p.totals.find((t) => t.group === "office")).toBeUndefined();
  });

  it("a bill copy: the owner adds a PDF and reads it back; support reads (logged); Accounts can't; another plant: not found", async () => {
    const c = await addOtherExpenseCopy(a.owner, ids.power, PDF, "tpcodl-oct.pdf");
    expect(c.content_type).toBe("application/pdf");
    expect((await readOtherExpenseCopy(a.owner, c.id)).data.equals(PDF)).toBe(true);
    expect((await readOtherExpenseCopy(a.support, c.id)).data.equals(PDF)).toBe(true);
    expect((await refused(() => readOtherExpenseCopy(accounts, c.id))).status).toBe(403);
    expect((await refused(() => readOtherExpenseCopy(b.owner, c.id))).status).toBe(404);
    expect((await refused(() => addOtherExpenseCopy(a.owner, ids.power, Buffer.from("<html>x</html>")))).status).toBe(415);
    expect((await booksPage(a.owner, "2026-11", TODAY)).expenses.find((e) => e.id === ids.power)?.copies).toHaveLength(1);
  });
});

describe("repeat expenses", () => {
  it("'Repeat every month' on an expense saves the repeat too, already confirmed for that month", async () => {
    const s = await addOtherExpense(a.owner, exp({ spent_on: "2026-11-05", pl_group: "rent", amount: "20000", paid_to: "Landlord", repeat: { name: "Rent" } }), TODAY);
    ids.rentNov = s.id;
    const p = await booksPage(a.owner, "2026-11", TODAY);
    const rent = p.repeats.find((r) => r.name === "Rent")!;
    ids.repeat = rent.id;
    expect(rent).toMatchObject({ day: 5, amount: "20000.00", group: "rent", active: true });
    expect(p.due.find((d) => d.id === rent.id)?.confirmed).toBe(s.ref);
  });

  it("confirmed once a month: a second is refused, by the server and by the database", async () => {
    expect((await refused(() => confirmRepeat(a.owner, ids.repeat, { month: "2026-11" }, TODAY))).message).toMatch(/already saved as OE-0004/);
    const err = await dbError(
      asApp(a.tenantId, `insert into order_capture.other_expenses (tenant_id, ref_no, spent_on, pl_group, amount, paid_from, repeat_id, repeat_month, created_by, created_by_name)
        values ('${a.tenantId}', 99, '2026-11-06', 'rent', 20000, 'bank', '${ids.repeat}', '2026-11-01', gen_random_uuid(), 'x')`),
    );
    expect(err).toMatch(/other_expenses_repeat_once|duplicate key/);
  });

  it("October: Confirm saves it on day 5 with a changed amount; Accounts can't; a switched-off repeat isn't due", async () => {
    expect((await refused(() => confirmRepeat(accounts, ids.repeat, { month: "2026-10" }, TODAY))).status).toBe(403);
    const s = await confirmRepeat(a.owner, ids.repeat, { month: "2026-10", amount: "19500" }, TODAY);
    expect(s).toMatchObject({ spent_on: "2026-10-05", amount: "19500.00", group: "rent" });
    const emi = await addRepeat(a.owner, { name: "Loan EMI", pl_group: "loan_emi", amount: "20000", paid_from: "bank", day: 7 });
    expect((await booksPage(a.owner, "2026-11", TODAY)).due.find((d) => d.id === emi.id)?.confirmed).toBeNull();
    await editRepeat(a.owner, emi.id, { active: false });
    expect((await booksPage(a.owner, "2026-11", TODAY)).due.find((d) => d.id === emi.id)).toBeUndefined();
    expect((await refused(() => confirmRepeat(a.owner, emi.id, { month: "2026-11" }, TODAY))).status).toBe(409);
    await editRepeat(a.owner, emi.id, { active: true });
    await confirmRepeat(a.owner, emi.id, { month: "2026-10" }, TODAY);
    expect((await auditRows(a.tenantId)).filter((r) => r.action.startsWith("books.repeat"))).toHaveLength(4);
  });
});

describe("sorting costs into groups", () => {
  it("purchase items and cash-book types with a guess from the name; Save writes and audits only real changes", async () => {
    await startCashBook(a.owner, { date: "2026-11-20", counted: "5000" }, "2026-11-20");
    const cat = (await cashLists(a.owner)).categories.find((c) => c.name === "Diesel")!;
    ids.cat = cat.id;
    await addEntry(a.owner, { kind: "expense", cash_date: "2026-11-21", amount: "1200", category_id: cat.id } as never, "2026-11-21");
    const s = await sortList(a.owner);
    const lab = s.items.find((i) => i.name === "FSSAI lab test")!;
    ids.item = lab.id;
    expect(lab).toMatchObject({ group: null, guess: "licences_testing", uses: 1 });
    expect(s.types.find((t) => t.id === cat.id)).toMatchObject({ group: null, guess: "van_running", uses: 1 });
    expect((await refused(() => saveSort(accounts, { rows: [{ kind: "item", id: lab.id, group: "other" }] }))).status).toBe(403);
    expect((await refused(() => saveSort(a.support, { rows: [{ kind: "item", id: lab.id, group: "other" }] }))).status).toBe(403);
    expect(await saveSort(a.owner, { rows: [{ kind: "item", id: lab.id, group: "licences_testing" }, { kind: "type", id: cat.id, group: "van_running" }] })).toEqual({ changed: 2 });
    expect(await saveSort(a.owner, { rows: [{ kind: "item", id: lab.id, group: "licences_testing" }] })).toEqual({ changed: 0 });
    const sorted = await sortList(a.owner);
    expect(sorted.items.find((i) => i.id === lab.id)).toMatchObject({ group: "licences_testing", guess: null });
    expect((await auditRows(a.tenantId)).filter((r) => r.action === "books.sort").map((r) => r.details.group)).toEqual(["Licences & testing", "Van running"]);
    expect((await refused(() => saveSort(b.owner, { rows: [{ kind: "item", id: lab.id, group: "other" }] }))).status).toBe(404);
  });
});

describe("the Profit & Loss on real rows", () => {
  it("before the start date nothing; Oct–Nov by group; November's salary not paid = blank profit", async () => {
    vi.spyOn(salaryLink, "fetchSalaryTotals").mockResolvedValue({
      state: "in",
      totals: { months: [{ month: "2026-10", cost_paise: 2_490_000_00, people: 9 }], paid: [], advances: [], last_paid_month: "2026-10" },
    });
    const r = await profitAndLoss(a.owner, readPlParams({ period: "custom", from: "2026-03-01", to: "2026-11-28" }, TODAY));
    expect(r).toMatchObject({ start: "2026-04-01", from: "2026-04-01", clipped: true });
    const pl = r.pl!;
    const nov = pl.columns.findIndex((c) => c.key === "2026-11");
    const oct = nov - 1;
    const v = (id: string) => pl.running.find((x) => x.id === id)!.values;
    expect(rupees(v("power")[nov]!)).toBe("46850.00");
    expect(rupees(v("licences_testing")[nov]!)).toBe("13000.00"); // the purchase bill (sorted) + OE-0002
    expect(rupees(v("rent")[nov]!)).toBe("20000.00");
    expect(rupees(v("rent")[oct]!)).toBe("19500.00");
    expect(rupees(v("van_running")[nov]!)).toBe("1200.00");
    expect(v("salary")[oct]).toBe(2_490_000_00n);
    expect(v("salary")[nov]).toBeNull();
    expect(pl.profit.values[nov]).toBeNull();
    expect(pl.notCost.find((x) => x.id === "loan_emi")!.values[oct]).toBe(2_000_000n);
    expect(pl.trust.salaryMissing).toContain("2026-11");
  });

  it("another plant: nothing at all", async () => {
    await setBooksStart(b.owner, { start_date: "2026-04-01" }, TODAY);
    vi.spyOn(salaryLink, "fetchSalaryTotals").mockResolvedValue({ state: "off" });
    const r = await profitAndLoss(b.owner, readPlParams({}, TODAY));
    expect(r.pl!.running.every((x) => x.id === "salary" || x.total === 0n)).toBe(true);
    expect((await booksPage(b.owner, "2026-11", TODAY)).expenses).toEqual([]);
    expect((await refused(() => cancelOtherExpense(b.owner, ids.power, { reason: "not mine" }))).status).toBe(404);
  });

  it("the app may change only the cost group on items / types (and cancel columns), as the grants say", async () => {
    expect((await asApp(a.tenantId, `update order_capture.purchase_items set pl_group = 'other' where id = '${ids.item}'`)).rowCount).toBe(1);
    expect((await asApp(a.tenantId, `update order_capture.expense_categories set pl_group = 'van_running' where id = '${ids.cat}'`)).rowCount).toBe(1);
    expect(await dbError(asApp(a.tenantId, `update order_capture.purchase_items set pl_group = 'nonsense' where id = '${ids.item}'`))).toMatch(/check constraint/);
  });
});
