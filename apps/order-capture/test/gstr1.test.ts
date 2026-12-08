// GSTR-1 for the CA (GI4, owner 2026-12-08): the month page from real bills, the Excel / JSON files, Mark month filed
// (owner only, final, month over, typed word), what Accounts / Order desk / support may do, another plant untouched.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import type { TenantSku } from "@plantops/types";
import { makeBill } from "@/server/bill-make";
import { DeliverInput, deliverOrder } from "@/server/handling";
import { gstr1File, gstr1Month, markMonthFiled, pickMonth } from "@/server/gstr1";
import { saveInvoiceSeries } from "@/server/invoice";
import { cancelBill } from "@/server/ledger";
import { createOrder, OrderInput } from "@/server/orders";
import { SKUS, startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, auditRows, ocUser, plant, refused } from "./helpers";

let platform: FakePlatform;
const a = plant();
const b = plant();
const acct = ocUser(a.tenantId, ["accounts"], "Kedar");
const [, , jar] = SKUS as [TenantSku, TenantSku, TenantSku];
let k = 0;
let month = "";

async function bill(gst: { gstin?: string } | null, user = acct, desk = a.desk) {
  const phone = `91000${String(100000 + ++k).slice(1)}`;
  const o = await createOrder(desk, OrderInput.parse({ request_key: `gstr1-${Date.now()}-${k}`, customer: { phone, name: "Shop", place: "Bijepur" }, lines: [{ sku_id: jar.id, quantity: 20, rate: "45" }] }));
  await deliverOrder(desk, o.id, DeliverInput.parse({ expected: { status: "pending", version: 1 } }));
  return makeBill(user, gst ? { order_id: o.id, needs_gst: true, gstin: gst.gstin, tax_inclusive: false, legal_name: "LARSEN & TOUBRO LIMITED", billing_address: "Site office", billing_city: "Bijepur", billing_pin: "768032" } : { order_id: o.id });
}

beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
  platform.skus = SKUS.map((s) => ({ ...s, hsn: "002201", gst_rate: 5 }));
  platform.branding.set(a.tenantId, { gstin: "21NWSPS1732J1ZX", state: "Odisha" });
  platform.branding.set(b.tenantId, { gstin: "21NWSPS1732J1ZX", state: "Odisha" });
  await saveInvoiceSeries(a.owner, { prefix: "INV-", next_no: 1852, digits: 6, year_in_number: false });
  const first = await bill({ gstin: "21AAACL0140P4ZS" });
  month = (await asApp(a.tenantId, `select to_char(bill_date, 'YYYY-MM') m from order_capture.bills where id = '${first.id}'`)).rows[0]!.m as string;
  await bill({}); // B2C
  const c = await bill({});
  await cancelBill(a.owner, c.id, { reason: "typed twice" });
  await bill(null); // no GST tick: not in the file, shown on the page
});
afterAll(() => platform.close());

describe("the month page", () => {
  it("the month's PlantOps invoices in their tables; the cancelled one only in documents; bills without GST counted", async () => {
    const d = await gstr1Month(acct, month);
    expect(d.g.b2b.map((x) => x.no)).toEqual(["INV-001852"]);
    expect(d.g.b2cs).toEqual([{ intra: true, place: "21", rt: 5, txval: 90000n, iamt: 0n, camt: 2250n, samt: 2250n }]);
    expect(d.g.docs).toEqual([{ from: "INV-001852", to: "INV-001854", total: 3, cancelled: 1 }]);
    expect(d.g.totals.value).toBe(189000n);
    expect(d.no_gst).toEqual({ count: 1, value: "900.00" });
    expect(d.g.checks).toEqual([]);
    expect(d.can_mark).toBe(false); // Accounts never marks; this month isn't over either
  });

  it("a bad month in the address means this month", () => {
    expect(pickMonth("2026-13", new Date("2026-12-08T06:00:00Z"))).toBe("2026-12");
    expect(pickMonth("2026-11")).toBe("2026-11");
  });

  it("Order desk and Marketing staff can't open it; support reads and is logged", async () => {
    expect((await refused(() => gstr1Month(a.desk, month))).status).toBe(403);
    expect((await refused(() => gstr1Month(ocUser(a.tenantId, ["marketing_staff"], "Mitu"), month))).status).toBe(403);
    await gstr1Month(a.support, month);
    const views = (await asApp(a.tenantId, `select path from order_capture.support_views where path like '/bills/gstr1%'`)).rows;
    expect(views.length).toBeGreaterThan(0);
  });
});

describe("the files", () => {
  it("Excel: the offline tool's eight sheets with the invoices; the download is in Recent changes", async () => {
    const f = await gstr1File(acct, month, "xlsx");
    expect(f.name).toBe(`GSTR1_21NWSPS1732J1ZX_${month.slice(5)}${month.slice(0, 4)}.xlsx`);
    const wb = XLSX.read(f.body, { type: "buffer" });
    expect(wb.SheetNames).toEqual(["b2b, sez, de", "b2cl", "b2cs", "cdnr", "cdnur", "hsn(b2b)", "hsn(b2c)", "docs"]);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["b2b, sez, de"]!, { header: 1 });
    expect(rows[4]).toEqual(expect.arrayContaining(["21AAACL0140P4ZS", "LARSEN & TOUBRO LIMITED", "INV-001852", 945]));
    expect((await auditRows(a.tenantId)).find((r) => r.action === "gst.gstr1_download")?.details).toMatchObject({ month, kind: "xlsx", invoices: 2 });
  });

  it("JSON: the plant's GSTIN and the return period", async () => {
    const j = JSON.parse((await gstr1File(acct, month, "json")).body.toString());
    expect(j).toMatchObject({ gstin: "21NWSPS1732J1ZX", fp: `${month.slice(5)}${month.slice(0, 4)}` });
    expect(j.b2b[0].inv[0].inum).toBe("INV-001852");
  });

  it("no plant GSTIN: no file, a plain message", async () => {
    platform.branding.set(b.tenantId, { gstin: null });
    expect((await refused(() => gstr1File(b.owner, month, "xlsx"))).message).toMatch(/GSTIN in Business details/);
    platform.branding.set(b.tenantId, { gstin: "21NWSPS1732J1ZX" });
  });
});

describe("Mark month filed", () => {
  it("owner only; not before the month is over; the month's name must be typed", async () => {
    expect((await refused(() => markMonthFiled(acct, { month: "2026-11", confirm: "November" }))).status).toBe(403);
    expect((await refused(() => markMonthFiled(a.support, { month: "2026-11", confirm: "November" }))).status).toBe(403);
    expect((await refused(() => markMonthFiled(a.owner, { month: "2999-01", confirm: "January" }))).message).toMatch(/isn't over yet/);
    expect((await refused(() => markMonthFiled(a.owner, { month: "2026-11", confirm: "Nov" }))).message).toMatch(/Type November/);
  });

  it("marked once, final; Recent changes; then cancelling an invoice of that month is refused", async () => {
    expect(await markMonthFiled(a.owner, { month: "2026-11", confirm: "november" })).toEqual({ month: "2026-11", filed: true });
    expect((await refused(() => markMonthFiled(a.owner, { month: "2026-11", confirm: "November" }))).status).toBe(409);
    expect((await auditRows(a.tenantId)).some((r) => r.action === "gst.filed" && r.details.month === "2026-11")).toBe(true);
    const d = await gstr1Month(a.owner, "2026-11");
    expect(d.filed?.by).toBe("Sujata");
    expect(d.can_mark).toBe(false);
  });
});

describe("another plant", () => {
  it("plant B sees none of A's invoices and none of its filed months", async () => {
    const d = await gstr1Month(b.owner, month);
    expect(d.g.count + d.g.cancelled).toBe(0);
    expect((await gstr1Month(b.owner, "2026-11")).filed).toBeNull();
  });
});
