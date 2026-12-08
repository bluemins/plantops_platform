// GST tax invoices made in PlantOps (GI1; owner 2026-12-08, docs/GST_INVOICE_PHASE_PLAN.md): until the owner sets the
// number series GST bills go to Zoho as before; after it every GST bill gets the next number in its own insert
// (INV-001852 after Zoho's INV-001851), consecutive and unique even when two are saved at once, never reused after a
// cancel; the next number only goes up; ≤ 16 characters; owner-only settings (support reads); each format's own settings;
// the signature upload; a filed month refuses cancelling; the printed data; another plant is untouched.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TenantSku } from "@plantops/types";
import { gstQueue, makeBill } from "@/server/bill-make";
import { DeliverInput, deliverOrder } from "@/server/handling";
import {
  invoicePrintExtras,
  invoiceSettings,
  readSignatureFile,
  saveFormatSettings,
  saveInvoiceDefaults,
  saveInvoiceSeries,
  uploadSignature,
} from "@/server/invoice";
import { billDetail, cancelBill } from "@/server/ledger";
import { createOrder, OrderInput } from "@/server/orders";
import { SKUS, startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, auditRows, dbError, ocUser, plant, refused } from "./helpers";

let platform: FakePlatform;
const a = plant();
const b = plant();
const acct = ocUser(a.tenantId, ["accounts"], "Kedar");
const [, , jar] = SKUS as [TenantSku, TenantSku, TenantSku];
let k = 0;
// a 1×1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function delivered(desk = a.desk, name = "LARSEN & TOUBRO LIMITED") {
  // its own phone each time: a customer may have only one pending order
  const phone = `90000${String(100000 + ++k).slice(1)}`;
  const o = await createOrder(desk, OrderInput.parse({ request_key: `gst-inv-${Date.now()}-${k}`, customer: { phone, name, place: "Bijepur" }, lines: [{ sku_id: jar.id, quantity: 20, rate: "45" }] }));
  await deliverOrder(desk, o.id, DeliverInput.parse({ expected: { status: "pending", version: 1 } }));
  return o;
}
const gstBill = async (user = acct, desk = a.desk) =>
  makeBill(user, { order_id: (await delivered(desk)).id, needs_gst: true, gstin: "21AAACL0140P4ZS", tax_inclusive: false, legal_name: "LARSEN & TOUBRO LIMITED", billing_address: "Site office", billing_city: "Bijepur", billing_pin: "768032", lines: [{ line_no: 1, description: "Oct month" }] });

beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
  platform.skus = SKUS.map((s) => ({ ...s, hsn: "002201", gst_rate: 5 }));
  const plantDetails = { gstin: "21NWSPS1732J1ZX", address: "Katha No 171/466, Plot No.53/1622", city: "Bijepur", state: "Odisha", pincode: "768032" };
  platform.branding.set(a.tenantId, plantDetails);
  platform.branding.set(b.tenantId, plantDetails);
});
afterAll(() => platform.close());

describe("GST invoices: numbering", () => {
  it("no series yet: a GST bill has no invoice number and waits for Zoho, as before", async () => {
    const made = await gstBill();
    expect(made.invoice_no).toBeNull();
    expect((await gstQueue(acct)).not_sent.map((x) => x.id)).toContain(made.id);
  });

  it("the owner continues Zoho's series: INV-001852, INV-001853 …; they never go to Zoho", async () => {
    expect(await saveInvoiceSeries(a.owner, { prefix: "INV-", next_no: 1852, digits: 6, year_in_number: false })).toEqual({ next_invoice: "INV-001852", changed: true });
    const one = await gstBill();
    const two = await gstBill();
    expect([one.invoice_no, two.invoice_no]).toEqual(["INV-001852", "INV-001853"]);
    expect((await billDetail(acct, one.id)).invoice_no).toBe("INV-001852");
    const q = await gstQueue(acct);
    expect([...q.not_sent, ...q.sent, ...q.done].map((x) => x.id)).not.toContain(one.id);
    expect((await auditRows(a.tenantId)).find((r) => r.action === "bill.make" && r.details.number === one.number)?.details.invoice_no).toBe("INV-001852");
    // a bill without the GST tick never gets a number
    const plain = await makeBill(acct, { order_id: (await delivered()).id });
    expect(plain.invoice_no).toBeNull();
  });

  it("two bills saved at the same moment get two different, consecutive numbers", async () => {
    const [x, y, z] = await Promise.all([gstBill(), gstBill(), gstBill()]);
    expect([x!.invoice_no, y!.invoice_no, z!.invoice_no].sort()).toEqual(["INV-001854", "INV-001855", "INV-001856"]);
  });

  it("a cancelled invoice keeps its number; the next bill gets a new one", async () => {
    const c = await gstBill();
    expect(c.invoice_no).toBe("INV-001857");
    await cancelBill(a.owner, c.id, { reason: "typed twice" });
    expect((await gstBill()).invoice_no).toBe("INV-001858");
  });

  it("the next number only goes up: at or below a used number refused; raising it skips ahead", async () => {
    expect((await refused(() => saveInvoiceSeries(a.owner, { prefix: "INV-", next_no: 1858, digits: 6, year_in_number: false }))).message).toMatch(/INV-001858 is already used.*1859 or more/);
    await saveInvoiceSeries(a.owner, { prefix: "INV-", next_no: 1900, digits: 6, year_in_number: false });
    expect((await gstBill()).invoice_no).toBe("INV-001900");
  });

  it("at most 16 characters; a year-in-number series starts at its own number", async () => {
    expect((await refused(() => saveInvoiceSeries(a.owner, { prefix: "PUREVIBE-I", next_no: 1, digits: 8, year_in_number: false }))).message).toMatch(/at most 16/);
    await saveInvoiceSeries(a.owner, { prefix: "PV/", next_no: 1, digits: 4, year_in_number: true });
    expect((await gstBill()).invoice_no).toMatch(/^PV\/\d\d-\d\d\/0001$/);
  });

  it("the database refuses changing a number and a number on a bill without GST", async () => {
    const [row] = (await asApp(a.tenantId, `select id from order_capture.bills where invoice_no is not null limit 1`)).rows as { id: string }[];
    expect(await dbError(asApp(a.tenantId, `update order_capture.bills set invoice_no = 'X' where id = '${row!.id}'`))).toMatch(/permission denied/);
    expect(await dbError(asApp(a.tenantId, `insert into order_capture.bills (tenant_id, source, number, bill_date, customer_name, sub_total, total, created_by, created_by_name, invoice_no, invoice_series_id, invoice_seq, invoice_fy) select tenant_id, 'plantops', 'B-9999', current_date, 'X', 1, 1, gen_random_uuid(), 'x', 'INV-X', id, 1, '2026-27' from order_capture.invoice_series limit 1`))).toMatch(/violates check constraint/);
  });
});

describe("GST invoices: settings and who may", () => {
  it("owner only; PlantOps support reads; Accounts and Order desk refused", async () => {
    for (const u of [acct, a.desk, a.support]) {
      expect((await refused(() => saveInvoiceSeries(u, { prefix: "INV-", next_no: 5000, digits: 6, year_in_number: false }))).status).toBe(403);
      expect((await refused(() => saveFormatSettings(u, "standard", { show_bank: false, show_signature: true }))).status).toBe(403);
      expect((await refused(() => uploadSignature(u, PNG))).status).toBe(403);
    }
    expect((await invoiceSettings(a.support)).series?.prefix).toBe("PV/");
    expect((await refused(() => invoiceSettings(acct))).status).toBe(403);
  });

  it("each format keeps its own settings; defaults and business name", async () => {
    await saveFormatSettings(a.owner, "detailed", { show_bank: true, bank_holder: "PureVibe Enterprises", bank_name: "SBI", bank_account: "123456789", bank_branch_ifsc: "Bijepur & SBIN0000001", declaration: "We declare…", jurisdiction: "Bargarh", show_signature: true, footer: "This is a Computer Generated Invoice" });
    await saveFormatSettings(a.owner, "standard", { show_bank: false, show_signature: false });
    expect((await refused(() => saveFormatSettings(a.owner, "standard", { show_bank: true, show_signature: true }))).message).toMatch(/account no/);
    await saveInvoiceDefaults(a.owner, { default_format: "detailed", invoice_name: "PureVibe Enterprises" });
    const s = await invoiceSettings(a.owner);
    expect(s.default_format).toBe("detailed");
    expect(s.formats.detailed).toMatchObject({ bank_account: "123456789", jurisdiction: "Bargarh", changed_by: "Sujata" });
    expect(s.formats.standard).toMatchObject({ show_bank: false, show_signature: false, bank_account: null });
    expect((await auditRows(a.tenantId)).map((r) => r.action)).toEqual(expect.arrayContaining(["invoice.series", "invoice.format", "invoice.defaults"]));
  });

  it("signature: a picture up to 1 MB (a PDF or junk refused); the newest is used", async () => {
    expect((await refused(() => uploadSignature(a.owner, Buffer.from("%PDF-1.4 x")))).status).toBe(415);
    expect((await refused(() => uploadSignature(a.owner, Buffer.from("hello")))).status).toBe(415);
    await uploadSignature(a.owner, PNG);
    const f = await readSignatureFile(a.support);
    expect(f?.contentType).toBe("image/png");
    expect((await invoiceSettings(a.owner)).signature?.by).toBe("Sujata");
  });
});

describe("GST invoices: cancelling and printing", () => {
  it("a month marked filed refuses cancelling its invoice; a bill without a number is unaffected", async () => {
    const inv = await gstBill();
    const month = (await billDetail(acct, inv.id)).bill_date.slice(0, 7);
    await asApp(a.tenantId, `insert into order_capture.gst_filed_months (tenant_id, month, created_by, created_by_name) values ('${a.tenantId}', '${month}', gen_random_uuid(), 'Sujata')`);
    const r = await refused(() => cancelBill(a.owner, inv.id, { reason: "wrong" }));
    expect(r.status).toBe(409);
    expect(r.message).toMatch(/credit note/);
    const plain = await makeBill(acct, { order_id: (await delivered()).id });
    await cancelBill(a.owner, plain.id, { reason: "wrong" });
  });

  it("the print data: plant address and GSTIN, the format's settings, the signature, Odisha (21); a bill without a number has none", async () => {
    const inv = await gstBill();
    const x = await invoicePrintExtras(acct, inv.id, null);
    expect(x).toMatchObject({ format: "detailed", destination: "Bijepur", plant: { name: "PureVibe Enterprises", gstin: "21NWSPS1732J1ZX", city: "Bijepur", state_code: "21", state_name: "Odisha" }, settings: { jurisdiction: "Bargarh" } });
    expect(x!.signature).toMatch(/^data:image\/png;base64,/);
    expect((await invoicePrintExtras(acct, inv.id, "standard"))?.signature).toBeNull(); // standard: signature switched off above
    const plain = await makeBill(acct, { order_id: (await delivered()).id });
    expect(await invoicePrintExtras(acct, plain.id, null)).toBeNull();
    expect((await refused(() => invoicePrintExtras(a.desk, inv.id, null))).status).toBe(403);
  });
});

describe("GST invoices: another plant", () => {
  it("plant B has no series: its GST bills get no number and see none of A's settings", async () => {
    const accB = ocUser(b.tenantId, ["accounts"], "Kedar");
    const made = await gstBill(accB, b.desk);
    expect(made.invoice_no).toBeNull();
    const s = await invoiceSettings(b.owner);
    expect(s).toMatchObject({ series: null, signature: null, default_format: "standard", invoices_made: 0 });
  });
});
