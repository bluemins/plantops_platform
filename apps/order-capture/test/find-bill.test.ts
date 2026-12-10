// "Find a bill" (owner, 2026-12-05; docs/FIND_BILL_PHASE_PLAN.md): one box finds any sales or purchase bill by a number
// (B-, INV-, Zoho bill no., PB-, the vendor's invoice no.); a bill page shows its status line and the dated steps.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { purchaseSteps, salesSteps, storyMessage, storyStatus, type SalesStoryFacts } from "@/lib/bill-story";
import { makeBill } from "@/server/bill-make";
import { findBills, findTarget, purchaseBillStory, salesBillStory } from "@/server/bill-find";
import { DeliverInput, deliverOrder } from "@/server/handling";
import { kit } from "@/server/kit";
import { billDetail, cancelPayment, istToday, receivePayment, setGstInvoice } from "@/server/ledger";
import { createOrder, OrderInput } from "@/server/orders";
import { addVendor, payVendor, recordPurchaseBill } from "@/server/purchase-entry";
import { addPromise } from "@/server/promises";
import { purchaseBillDetail } from "@/server/purchases";
import { SKUS, startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, ocUser, plant, refused } from "./helpers";

describe("the status line", () => {
  const today = "2026-12-05";
  it("says paid / part paid / not paid with the days late or left", () => {
    expect(storyStatus({ status: "overdue", due_date: "2026-11-23", paid: "5000.00", today })).toEqual({ text: "Part paid · overdue 12 days", tone: "bad" });
    expect(storyStatus({ status: "overdue", due_date: "2026-12-04", paid: "0.00", today })).toEqual({ text: "Not paid · overdue 1 day", tone: "bad" });
    expect(storyStatus({ status: "due", due_date: "2026-12-08", paid: "0.00", today })).toEqual({ text: "Not paid · due in 3 days", tone: "warn" });
    expect(storyStatus({ status: "part_paid", due_date: "2026-12-30", paid: "1.00", today })).toEqual({ text: "Part paid · due in 25 days", tone: "info" });
    expect(storyStatus({ status: "due", due_date: today, paid: "0.00", today }).text).toBe("Not paid · due today");
    expect(storyStatus({ status: "due", due_date: null, paid: "0.00", today }).text).toBe("Not paid");
    expect(storyStatus({ status: "paid", due_date: "2026-11-01", paid: "10.00", today })).toEqual({ text: "Paid in full", tone: "ok" });
    expect(storyStatus({ status: "cancelled", due_date: null, paid: "0.00", today }).text).toBe("Cancelled");
    expect(storyStatus({ status: "written_off", due_date: null, paid: "0.00", today }).text).toBe("Written off");
  });
});

describe("the steps (pure)", () => {
  const base: SalesStoryFacts = {
    today: "2026-12-05",
    can_read_order: true,
    bill: { number: "B-0412", source: "plantops", opening_balance: false, bill_date: "2026-11-02", due_date: "2026-11-17", total: "8260.00", created_at: "2026-11-02T05:50:00.000Z", created_by: "Anmol", gst: true },
    order: { id: "o1", ref: "O-0388", entered_at: "2026-10-30T05:12:00.000Z", entered_by: "Bindu", products: "40 box Bluemins 1L", delivered_at: "2026-11-01T10:35:00.000Z", delivered_by: "Dillip", batch_no: "B1101" },
    gst: { sent_at: "2026-11-02T12:40:00.000Z", sent_by: "Anmol", invoice_no: "INV-000318", invoice_at: "2026-11-03T04:00:00.000Z", invoice_by: "Anmol" },
    payments: [{ number: "P-0233", date: "2026-11-10", amount: "5000.00", mode: "upi", by: "Anmol", from_zoho: false, created_at: "2026-11-10T06:00:00.000Z" }],
    adjustments: [],
    cancelled: null,
    status: "overdue",
    due: "3260.00",
  };

  it("order entered → delivered → bill → Zoho → INV → payment → due passed → not paid yet (India times)", () => {
    expect(salesSteps(base).map((s) => [s.title, s.detail, s.tone])).toEqual([
      ["Order O-0388 entered", "30 Oct, 10:42 · by Bindu · 40 box Bluemins 1L", "done"],
      ["Delivered", "1 Nov, 16:05 · by Dillip · Batch B1101", "done"],
      ["Bill made · ₹8,260", "2 Nov, 11:20 · by Anmol · GST bill", "done"],
      ["Sent to Zoho for the GST invoice", "2 Nov, 18:10 · by Anmol", "done"],
      ["GST invoice INV-000318 noted", "3 Nov, 09:30 · by Anmol", "done"],
      ["Payment P-0233 · ₹5,000", "10 Nov · UPI · by Anmol", "done"],
      ["Due date passed", "17 Nov · ₹3,260 still due", "warn"],
      ["Fully paid, order O-0388 closed", "Not yet", "todo"],
    ]);
  });

  it("a reader who can't see orders gets no order link or products", () => {
    const s = salesSteps({ ...base, can_read_order: false })[0]!;
    expect(s).toEqual({ title: "Order O-0388 entered", detail: "30 Oct, 10:42 · by Bindu", tone: "done" });
  });

  it("paid: the last payment's date closes it; a GST bill not sent yet points to the queue", () => {
    const paid = salesSteps({ ...base, status: "paid", due: "0.00", payments: [...base.payments, { ...base.payments[0]!, number: "P-0240", date: "2026-11-20", amount: "3260.00" }] });
    expect(paid.at(-1)).toEqual({ title: "Fully paid, order O-0388 closed", detail: "20 Nov", tone: "done" });
    expect(paid.some((s) => s.title === "Due date passed")).toBe(false);
    const queued = salesSteps({ ...base, status: "due", due: "8260.00", payments: [], gst: { sent_at: null, sent_by: null, invoice_no: null, invoice_at: null, invoice_by: null } });
    expect(queued.find((s) => s.tone === "todo")).toMatchObject({ title: "GST invoice not made yet", href: "/bills/gst" });
    expect(queued.slice(-2).map((s) => [s.title, s.detail])).toEqual([["Due date", "17 Nov"], ["Fully paid, order O-0388 closed", "Not yet"]]);
  });

  it("an undone payment and a cancelled bill end the story", () => {
    const s = salesSteps({
      ...base,
      status: "cancelled",
      payments: [...base.payments, { ...base.payments[0]!, amount: "-5000.00", date: "2026-11-12", cancel_reason: "cheque bounced", created_at: "2026-11-12T06:00:00.000Z" }],
      cancelled: { at: "2026-11-12T07:00:00.000Z", by: "Rocky", reason: "wrong customer" },
    });
    expect(s.slice(-2).map((x) => [x.title, x.detail, x.tone])).toEqual([
      ["Payment P-0233 undone · ₹5,000", "12 Nov · by Anmol · reason: cheque bounced", "bad"],
      ["Bill cancelled", "12 Nov, 12:30 · by Rocky · wrong customer", "bad"],
    ]);
  });

  it("a Zoho bill says so; a written-off bill is closed", () => {
    const s = salesSteps({ ...base, order: null, gst: null, bill: { ...base.bill, source: "zoho", bill_date: "2025-09-14" }, payments: [], status: "written_off", due: "0.00", adjustments: [{ kind: "write_off", amount: "8260.00", reason: "shop closed", date: "2026-11-20", by: "Rocky" }] });
    expect(s.map((x) => x.title)).toEqual(["Bill in Zoho · ₹8,260", "Written off · ₹8,260", "Closed: written off"]);
    expect(s[0]!.detail).toBe("dated 14 Sept 2025 · brought into PlantOps by Anmol");
  });

  it("Copy as WhatsApp message: status, amounts, promise and every step with who did it (for staff)", () => {
    const text = storyMessage({
      heading: "Bill B-0412", party: "Maa Tarini Stores", bill_date: "2026-11-02", due_date: "2026-11-17", today: "2026-12-05",
      status: { text: "Part paid · overdue 18 days", tone: "bad" }, total: "8260.00", paid: "5000.00", due: "3260.00", owed: "Due",
      promise: "Promised: 8 Dec, ₹3,260 (noted by Anmol)", steps: salesSteps(base),
    });
    expect(text).toBe([
      "*Bill B-0412* · Maa Tarini Stores",
      "Bill date 2 Nov · due 17 Nov",
      "Part paid · overdue 18 days",
      "Total ₹8,260 · Paid ₹5,000 · Due ₹3,260",
      "Promised: 8 Dec, ₹3,260 (noted by Anmol)",
      "",
      "✓ Order O-0388 entered · 30 Oct, 10:42 · by Bindu · 40 box Bluemins 1L",
      "✓ Delivered · 1 Nov, 16:05 · by Dillip · Batch B1101",
      "✓ Bill made · ₹8,260 · 2 Nov, 11:20 · by Anmol · GST bill",
      "✓ Sent to Zoho for the GST invoice · 2 Nov, 18:10 · by Anmol",
      "✓ GST invoice INV-000318 noted · 3 Nov, 09:30 · by Anmol",
      "✓ Payment P-0233 · ₹5,000 · 10 Nov · UPI · by Anmol",
      "! Due date passed · 17 Nov · ₹3,260 still due",
      "… Fully paid, order O-0388 closed · Not yet",
    ].join("\n"));
  });

  it("purchase bill: recorded, copy, payments, due", () => {
    const s = purchaseSteps({
      today: "2026-12-05",
      bill: { number: "PB-0057", source: "plantops", bill_date: "2026-11-28", due_date: "2026-12-08", total: "42480.00", created_at: "2026-11-28T09:42:00.000Z", created_by: "Anmol", gst: true },
      copies: [{ content_type: "application/pdf", by: "Anmol", at: "2026-11-28T09:44:00.000Z" }],
      payments: [],
      cancelled: null,
      status: "due",
      due: "42480.00",
    });
    expect(s.map((x) => [x.title, x.detail, x.tone])).toEqual([
      ["Purchase bill recorded · ₹42,480", "28 Nov, 15:12 · by Anmol · GST bill", "done"],
      ["Bill copy attached (PDF)", "28 Nov, 15:14 · by Anmol", "done"],
      ["Due date", "8 Dec", "todo"],
      ["Paid in full", "Not yet", "todo"],
    ]);
  });
});

describe("finding bills (database)", () => {
  let platform: FakePlatform;
  const [b1l] = SKUS as [(typeof SKUS)[0]];
  const a = plant();
  const b = plant();
  const acct = ocUser(a.tenantId, ["accounts"], "Anmol");
  let billId = "";
  let pbId = "";

  beforeAll(async () => {
    platform = await startFakePlatform();
    process.env.PLATFORM_URL = platform.url;
  });
  afterAll(() => platform.close());
  beforeEach(() => {
    vi.spyOn(kit, "branding").mockResolvedValue({ name: "Bluemins", brand_color: "#2a3a9a", logo_url: null, gstin: "21ABCDE1234F1Z5" } as never);
  });
  afterEach(() => vi.restoreAllMocks());

  it("setup: an order delivered (batch PV144), billed, GST invoice no. typed, part paid; a purchase bill", async () => {
    const o = await createOrder(a.desk, OrderInput.parse({
      request_key: `find-${Date.now()}`,
      customer: { phone: "9876543210", name: "Maa Tarini Store", place: "Bhanjanagar" },
      lines: [{ sku_id: b1l.id, quantity: 3, rate: "140" }],
    }));
    await deliverOrder(a.desk, o.id, DeliverInput.parse({ expected: { status: "pending", version: 1 }, batch_no: "PV144" }));
    billId = (await makeBill(acct, { order_id: o.id })).id;
    await setGstInvoice(acct, billId, { zoho_gst_invoice_no: "INV-000318" });
    const customerId = ((await asApp(a.tenantId, "select id from order_capture.customers")).rows[0] as { id: string }).id;
    await receivePayment(acct, { customer_id: customerId, amount: "100", payment_date: "2026-11-10", mode: "upi", bill_ids: [billId] });
    const v = await addVendor(acct, { name: "Kalinga Polymers", gstin: "21AFFPJ6952A1ZY", terms: "Due on Receipt", active: true } as Parameters<typeof addVendor>[1]);
    pbId = (await recordPurchaseBill(acct, { vendor_id: v.id, bill_date: "2026-11-28", vendor_invoice_no: "KP/318/26-27", adjustment: "0", lines: [{ item_name: "Preform 18.5 g", quantity: "10", unit: "kg", rate: "100", gst_rate: 18 }] } as Parameters<typeof recordPurchaseBill>[1])).id;
  });

  it("the GST invoice no. finds its bill and opens it straight away", async () => {
    const f = await findBills(acct, "inv-000318");
    expect(f.bills).toHaveLength(1);
    expect(f.bills[0]).toMatchObject({ kind: "sales", id: billId, number: "B-0001", matched: { label: "GST invoice", value: "INV-000318" }, exact: true, party: "Maa Tarini Store", total: "420.00", due: "320.00" });
    expect(f.bills[0]!.status_text).toMatch(/^Part paid/);
    expect(findTarget(f)).toBe(`/bills/${billId}`);
  });

  it("part of a number lists every kind of bill that holds it", async () => {
    const f = await findBills(a.owner, "318");
    expect(f.bills.map((x) => [x.kind, x.number, x.matched?.label ?? null, x.exact])).toEqual([
      ["sales", "B-0001", "GST invoice", false], // billed today: newest first
      ["purchase", "PB-0001", "Vendor's invoice", false],
    ]);
    expect(findTarget(f)).toBeNull();
    expect((await findBills(a.owner, "pb-0001")).bills.map((x) => x.id)).toEqual([pbId]);
    expect(findTarget(await findBills(a.owner, "KP/318/26-27"))).toBe(`/purchases/bills/${pbId}`);
  });

  it("too short or no match: an empty list; % and _ are plain letters", async () => {
    expect((await findBills(a.owner, "B")).bills).toEqual([]);
    expect((await findBills(a.owner, "%%")).bills).toEqual([]);
    expect((await findBills(a.owner, "B-9999")).bills).toEqual([]);
  });

  it("owner, Accounts, support only; another plant never sees these bills", async () => {
    for (const who of [a.desk, a.staff, a.keeper, ocUser(a.tenantId, ["marketing_staff"]), ocUser(a.tenantId, ["delivery_staff"])])
      expect((await refused(() => findBills(who, "318"))).status, who.name).toBe(403);
    expect((await findBills(a.support, "318")).bills).toHaveLength(2);
    expect((await findBills(b.owner, "318")).bills).toEqual([]);
    expect((await findBills(b.owner, "B-0001")).bills).toEqual([]);
  });

  it("the sales bill's story: every step from the saved rows, with who and when", async () => {
    const story = await salesBillStory(acct, await billDetail(acct, billId));
    expect(story.paid).toBe("100.00");
    expect(story.steps.map((s) => s.title)).toEqual([
      "Order O-0001 entered",
      "Delivered",
      "Bill made · ₹420",
      "GST invoice INV-000318 noted",
      "Payment P-0001 · ₹100",
      ...(story.steps.some((s) => s.title === "Due date passed") ? ["Due date passed"] : story.steps.some((s) => s.title === "Due date") ? ["Due date"] : []),
      "Fully paid, order O-0001 closed",
    ]);
    expect(story.steps[1]!.detail).toMatch(/by .* · Batch PV144$/);
    expect(story.steps[3]!.detail).toMatch(/ · by Anmol$/);
    expect(story.steps[4]!.detail).toBe("10 Nov · UPI · by Anmol");
  });

  it("the customer's promise to pay shows in the status box (Accounts desk readers only)", async () => {
    const customerId = ((await asApp(a.tenantId, "select id from order_capture.customers")).rows[0] as { id: string }).id;
    const on = new Date(Date.parse(istToday()) + 3 * 86_400_000).toISOString().slice(0, 10);
    await addPromise(acct, { customer_key: `c:${customerId}`, promised_on: on, amount: "320" });
    const story = await salesBillStory(acct, await billDetail(acct, billId));
    expect(story.promise).toMatch(/^Promised: \d+ \w+, ₹320 \(noted by Anmol\)$/);
    // Marketing staff read the Accounts desk since v0.106.2 (owner 2026-12-09), promises included
    const marketing = ocUser(a.tenantId, ["marketing_staff"]);
    expect((await salesBillStory(marketing, await billDetail(marketing, billId))).promise).toMatch(/₹320/);
  });

  it("a cancelled payment shows as undone with its reason", async () => {
    const pid = ((await asApp(a.tenantId, "select id from order_capture.payments")).rows[0] as { id: string }).id;
    await cancelPayment(acct, pid, { reason: "typed twice" });
    const story = await salesBillStory(acct, await billDetail(acct, billId));
    expect(story.paid).toBe("0.00");
    expect(story.steps.find((s) => s.title.startsWith("Payment P-0001 undone"))?.detail).toMatch(/reason: typed twice$/);
    expect(story.status.text).toMatch(/^Not paid/);
  });

  it("the purchase bill's story; paid in full after Pay vendor", async () => {
    const before = await purchaseBillStory(acct, await purchaseBillDetail(acct, pbId));
    expect(before.steps.map((s) => s.title)).toEqual(["Purchase bill recorded · ₹1,180", "No bill copy yet", ...(before.steps.length === 4 ? [before.steps[2]!.title] : []), "Paid in full"]);
    const vendorId = ((await asApp(a.tenantId, "select id from order_capture.vendors")).rows[0] as { id: string }).id;
    await payVendor(acct, { vendor_id: vendorId, payment_date: "2026-11-30", amount: "1180", mode: "bank", paid_from: null, reference: null, note: null, bill_ids: [pbId] });
    const after = await purchaseBillStory(acct, await purchaseBillDetail(acct, pbId));
    expect(after.status.text).toBe("Paid in full");
    expect(after.steps.slice(-2).map((s) => [s.title, s.detail])).toEqual([["Paid PM-0001 · ₹1,180", "30 Nov · Bank · by Anmol"], ["Paid in full", "30 Nov"]]);
  });
});
