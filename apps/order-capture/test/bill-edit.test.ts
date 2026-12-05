// Edit bill details, with a reason (owner 2026-12-05; migration 0032): owners and Accounts change a saved bill's details
// (salesperson, vehicle, reference, terms / due date, notes, private note), never its money; the history keeps every
// old value; a stale page gets 409; many bills at once sets the salesperson on bills with none, with suggestions; who
// may; what the database refuses; another plant sees nothing.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TenantSku } from "@plantops/types";
import { billEditForm, billEdits, changesText, editBill, noSalespersonBills, setSalespersonMany } from "@/server/bill-edit";
import { makeBill } from "@/server/bill-make";
import { salesBillStory } from "@/server/bill-find";
import { DeliverInput, deliverOrder } from "@/server/handling";
import { billDetail, cancelBill } from "@/server/ledger";
import { kit } from "@/server/kit";
import { createOrder, OrderInput } from "@/server/orders";
import { describeChange } from "@/lib/changes";
import { KEEPER_ID, NOMAIL_OWNER_ID, SKUS, startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, auditRows, dbError, ocUser, plant, refused } from "./helpers";

let platform: FakePlatform;
const a = plant();
const b = plant();
const acct = ocUser(a.tenantId, ["accounts"], "Anmol");
const [, , jar] = SKUS as [TenantSku, TenantSku, TenantSku];
let k = 0;

/** a PlantOps bill for a delivered order, salesperson as given (null = made while the people list was unavailable) */
async function bill(phone: string, name: string, salesperson: string | null, desk = a.desk) {
  const o = await createOrder(desk, OrderInput.parse({ request_key: `bill-edit-${++k}`, customer: { phone, name, place: "Bijepur" }, lines: [{ sku_id: jar.id, quantity: 2, rate: "55" }] }));
  await deliverOrder(a.desk, o.id, DeliverInput.parse({ expected: { status: "pending", version: 1 } }));
  if (salesperson) return makeBill(acct, { order_id: o.id, salesperson_id: salesperson, terms: "receipt" });
  // "None" can only happen while the plant's people can't be read (or before 2026-12-05)
  vi.spyOn(kit, "contacts").mockResolvedValueOnce(null);
  return makeBill(ocUser(a.tenantId, ["accounts"], `nobody-${k}`), { order_id: o.id, terms: "receipt" });
}

beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
});
afterAll(() => platform.close());

describe("edit one bill's details", () => {
  it("changes only what differs, keeps the old values, words it on the timeline and in Recent changes", async () => {
    const made = await bill("9111100001", "Maa Tarini Store", KEEPER_ID);
    const form = (await billEditForm(acct, made.id))!;
    expect(form.bill).toMatchObject({ number: made.number, salesperson: "Atharv", edits: 0, terms: "receipt" });

    const done = await editBill(acct, made.id, { edits_seen: 0, salesperson_id: NOMAIL_OWNER_ID, terms: "net15", vehicle: " Mini ", notes: "", reason: "Ravi took this order" });
    expect(Object.keys(done.changes).sort()).toEqual(["due_date", "salesperson", "terms", "vehicle"]); // notes were already empty
    const d = await billDetail(acct, made.id);
    expect(d).toMatchObject({ salesperson: "Ravi", terms: "net15", vehicle: "Mini", total: "110.00" });
    const due = new Date(`${d.bill_date}T00:00:00Z`);
    due.setUTCDate(due.getUTCDate() + 15);
    expect(d.due_date).toBe(due.toISOString().slice(0, 10));

    const edits = await billEdits(acct, made.id);
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({ by: "Anmol", reason: "Ravi took this order" });
    expect(changesText(edits[0]!.changes)).toMatch(/^Salesperson: Atharv → Ravi; Vehicle: \(none\) → Mini; Terms: Due on receipt → Net 15; Due date: .+ → .+$/);
    const story = await salesBillStory(acct, d);
    expect(story.steps.find((s) => s.title === "Details changed")?.detail).toMatch(/by Anmol · Salesperson: Atharv → Ravi.*reason: Ravi took this order/);
    const row = (await auditRows(a.tenantId)).find((r) => r.action === "bill.edit");
    expect(describeChange("bill.edit", row!.details)).toMatch(/details changed for Maa Tarini Store: salesperson, vehicle, terms, due date \(salesperson Atharv → Ravi\)\. Reason: Ravi took this order/);
  });

  it("refuses nothing changed, a missing reason, a due date before the bill, a stale page, a cancelled bill, someone not on the list", async () => {
    const made = await bill("9111100002", "Hotel Sai", KEEPER_ID);
    expect((await refused(() => editBill(acct, made.id, { edits_seen: 0, salesperson_id: KEEPER_ID, reason: "same person" }))).message).toBe("Nothing changed.");
    expect((await refused(() => editBill(acct, made.id, { edits_seen: 0, vehicle: "Mini", reason: "x" }))).message).toMatch(/at least 3 characters/);
    expect((await refused(() => editBill(acct, made.id, { edits_seen: 0, due_date: "2000-01-01", reason: "typo fix" }))).message).toMatch(/before the bill date/);
    expect((await refused(() => editBill(acct, made.id, { edits_seen: 0, salesperson_id: "00000000-0000-4000-8000-000000000000", reason: "typo fix" }))).status).toBe(400);
    await editBill(a.owner, made.id, { edits_seen: 0, reference_no: "PO-7", reason: "customer's PO" });
    const stale = await refused(() => editBill(acct, made.id, { edits_seen: 0, vehicle: "Pickup", reason: "went by pickup" }));
    expect([stale.status, stale.message]).toEqual([409, `${made.number} was just changed by Sujata. Reload the page and try again.`]);
    await cancelBill(a.owner, made.id, { reason: "typed twice" });
    expect((await refused(() => editBill(acct, made.id, { edits_seen: 1, vehicle: "Pickup", reason: "went by pickup" }))).status).toBe(409);
    expect(await billEditForm(acct, made.id)).toBeNull();
  });

  it("who may: owner and Accounts; not Order desk, plant staff or support; plant B can't reach plant A's bill", async () => {
    const made = await bill("9111100003", "Gupta General", KEEPER_ID);
    for (const u of [a.desk, a.staff, a.support]) expect((await refused(() => editBill(u, made.id, { edits_seen: 0, vehicle: "Mini", reason: "went by mini" }))).status).toBe(403);
    expect((await refused(() => editBill(ocUser(b.tenantId, ["accounts"], "Other"), made.id, { edits_seen: 0, vehicle: "Mini", reason: "went by mini" }))).status).toBe(404);
    // support reads the history
    await editBill(a.owner, made.id, { edits_seen: 0, private_note: "cash at gate", reason: "noted at delivery" });
    expect(await billEdits(a.support, made.id)).toHaveLength(1);
    // the private note's words only for people who see the private note on the bill (owner, Accounts)
    expect(changesText((await billEdits(acct, made.id))[0]!.changes)).toBe("Private note: (none) → cash at gate");
    expect(changesText((await billEdits(a.support, made.id))[0]!.changes)).toBe("Private note changed");
  });

  it("the database: only the detail columns can change, never the money; the history can't be changed or deleted", async () => {
    const made = await bill("9111100004", "DB Shop", KEEPER_ID);
    expect(await dbError(asApp(a.tenantId, `update order_capture.bills set total = 1 where id = '${made.id}'`))).toMatch(/permission denied/);
    expect(await dbError(asApp(a.tenantId, `update order_capture.bills set sub_total = 1 where id = '${made.id}'`))).toMatch(/permission denied/);
    await editBill(acct, made.id, { edits_seen: 0, vehicle: "Mini", reason: "went by mini" });
    expect(await dbError(asApp(a.tenantId, `update order_capture.bill_edits set reason = 'x' where bill_id = '${made.id}'`))).toMatch(/permission denied/);
    expect(await dbError(asApp(a.tenantId, `delete from order_capture.bill_edits where bill_id = '${made.id}'`))).toMatch(/permission denied/);
    expect(await dbError(asApp(a.tenantId, `insert into order_capture.bill_edits (tenant_id, bill_id, changes, reason, created_by, created_by_name) values ('${a.tenantId}', '${made.id}', '{}', 'empty', gen_random_uuid(), 'x')`))).toMatch(/check/);
    expect((await asApp(b.tenantId, `select count(*)::int as n from order_capture.bill_edits`)).rows[0]).toEqual({ n: 0 });
  });
});

describe("many bills at once: the salesperson on bills with none", () => {
  it("lists them with a suggestion (the customer's other bills, else who took the order), sets them, skips the rest", async () => {
    // Shop X has an earlier bill by Atharv; Shop Y's order was taken by Ravi (on the list); Shop Z: no clue
    await bill("9111100011", "Shop X", KEEPER_ID);
    const x = await bill("9111100011", "Shop X", null);
    const y = await bill("9111100012", "Shop Y", null, { ...a.desk, userId: NOMAIL_OWNER_ID, name: "Ravi" });
    const z = await bill("9111100013", "Shop Z", null);
    const list = await noSalespersonBills(acct);
    const sug = (id: string) => list.bills.find((r) => r.id === id)?.suggestion;
    expect(sug(x.id)).toEqual({ id: KEEPER_ID, name: "Atharv", why: "customer" });
    expect(sug(y.id)).toEqual({ id: NOMAIL_OWNER_ID, name: "Ravi", why: "order" });
    expect(sug(z.id)).toBeNull();
    expect(list.count).toBeGreaterThanOrEqual(3);

    const res = await setSalespersonMany(acct, { bills: [{ id: x.id, salesperson_id: KEEPER_ID }, { id: y.id, salesperson_id: NOMAIL_OWNER_ID }], reason: "November bills were saved without one" });
    expect(res.done).toEqual([x.number, y.number]);
    expect((await billDetail(acct, x.id)).salesperson).toBe("Atharv");
    expect((await billDetail(acct, y.id)).salesperson).toBe("Ravi");
    const [e] = await billEdits(acct, x.id);
    expect(e).toMatchObject({ reason: "November bills were saved without one", batch_id: res.batch });
    expect((await noSalespersonBills(acct)).bills.some((r) => r.id === x.id)).toBe(false);

    // a bill that has one now is skipped, not overwritten
    const again = await setSalespersonMany(acct, { bills: [{ id: x.id, salesperson_id: NOMAIL_OWNER_ID }, { id: z.id, salesperson_id: NOMAIL_OWNER_ID }], reason: "second go" });
    expect(again.done).toEqual([z.number]);
    expect(again.skipped).toEqual([{ number: x.number, why: "already has Atharv" }]);
    expect((await billDetail(acct, x.id)).salesperson).toBe("Atharv");
  });

  it("who may, and refusals", async () => {
    const w = await bill("9111100014", "Shop W", null);
    expect((await refused(() => setSalespersonMany(a.desk, { bills: [{ id: w.id, salesperson_id: KEEPER_ID }], reason: "desk tries" }))).status).toBe(403);
    expect((await refused(() => setSalespersonMany(a.support, { bills: [{ id: w.id, salesperson_id: KEEPER_ID }], reason: "support tries" }))).status).toBe(403);
    expect((await refused(() => setSalespersonMany(acct, { bills: [{ id: w.id, salesperson_id: "00000000-0000-4000-8000-000000000000" }], reason: "nobody" }))).status).toBe(400);
    expect((await refused(() => setSalespersonMany(acct, { bills: [], reason: "nothing ticked" }))).message).toMatch(/Tick at least one bill/);
    // plant B's Accounts can't set plant A's bill
    const other = await setSalespersonMany(ocUser(b.tenantId, ["accounts"], "Other"), { bills: [{ id: w.id, salesperson_id: KEEPER_ID }], reason: "wrong plant" });
    expect(other.done).toEqual([]);
    expect((await billDetail(acct, w.id)).salesperson).toBeNull();
  });
});
