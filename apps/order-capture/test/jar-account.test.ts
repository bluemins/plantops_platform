// The 20 L tile (docs/JAR_ACCOUNT_PHASE_PLAN.md; owner, 2026-12-19): 20 L dues and money kept apart from the boxes. One
// customer who buys both has two accounts; a payment belongs to one of them and is never guessed; nothing about 20 L is in
// Sales' bills, payments, dues, customer list, Accounts desk or Receivables. Who sees what; another plant sees nothing.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ledgerCancelNotification, paymentNotification } from "@/server/notify";
import { addCollection, collectionsList, collectionSearch, jarImport, jarPreview, postLine, turnDownLine, type JarImportInput } from "@/server/collections";
import { startCashBook } from "@/server/cash";
import { createCustomer, listCustomers } from "@/server/customers";
import { deskCustomerDues } from "@/server/accounts-desk";
import { jarAccount, jarCheck, jarCsvRows, jarDueOf, jarList, jarOwed, jarTile, movePayment } from "@/server/jar-account";
import { monthImport, monthPreview, monthUndo } from "@/server/jar-month";
import { readJarSheet } from "@/lib/jar-import";
import { account, billsList, cancelBill, cancelPayment, paymentsList, receivePayment, writeOff } from "@/server/ledger";
import { asOwner, auditRows, ocUser, plant, refused } from "./helpers";

const HEAD = ["Ref. No.", "Customer Name", "Payment Preference", "Status", "Mobile No.", "Group", "Total Due"];
const row = (ref: number, name: string, mobile: string, due: number) => [ref, name, "Daily", "-", mobile, "5   Bijepur Area", due];
const sheetOf = (rows: unknown[][]) => [HEAD, ...rows, ["", "", "", "", "", "Total", rows.reduce((t, r) => t + (r[6] as number), 0)]];
const BOTH = "8114733613";
const DAY = "2026-12-10";

/** Ekart: 20 L only (owes 500). Fancy Store: buys both (80 for 20 L, box bill 850). Plain Shop: boxes only (300). */
async function setup() {
  const p = { ...plant() };
  const u = { accounts: ocUser(p.tenantId, ["accounts"], "Anmol"), marketing: ocUser(p.tenantId, ["marketing_staff"], "Kedar") };
  const fancy = (await createCustomer(p.owner, { name: "Fancy Store", phone: BOTH, place: "Bijepur" })).customer.id;
  const plain = (await createCustomer(p.owner, { name: "Plain Shop", phone: "9437000009", place: "Bijepur" })).customer.id;
  let n = 0;
  const boxBill = async (customer: string, total: number, date = "2026-11-01") =>
    (await asOwner<{ id: string }>(`insert into order_capture.bills (tenant_id, source, number, ref_no, bill_date, due_date, customer_id, customer_name, sub_total, total, created_by, created_by_name)
      values ($1, 'plantops', $2, $3, $4::date, $4::date, $5, 'X', $6, $6, gen_random_uuid(), 'Sujata') returning id`, [p.tenantId, `B-000${++n}`, n, date, customer, total])).rows[0]!.id;
  const fancyBill = await boxBill(fancy, 850);
  await boxBill(plain, 300);
  const s = readJarSheet(sheetOf([row(3287, "Ekart", "9658363636", 500), row(1521, "Seth Fancy", BOTH, 80)]));
  const first: JarImportInput = { file_name: "oct.xlsx", rows: s.rows, file_total: s.file_total, choices: {}, place: "Bijepur" };
  const pv = await jarPreview(p.owner, first);
  await jarImport(p.owner, { ...first, expect: { create: pv.counts.create, add: pv.counts.add, imported: pv.totals.imported } }, "2026-10-05");
  const ekart = (await asOwner<{ id: string }>(`select id from order_capture.customers where tenant_id = $1 and phone = '9658363636'`, [p.tenantId])).rows[0]!.id;
  const pay = (customer_id: string, amount: string, acc?: "sales" | "jar", bill_ids: string[] = []) => receivePayment(p.owner, { customer_id, amount, payment_date: DAY, mode: "cash", bill_ids, ...(acc ? { account: acc } : {}) });
  const box = async (id: string) => (await account(p.owner, { kind: "customer", id })).totals;
  const jar = async (id: string) => (await jarAccount(p.owner, id)).totals;
  return { p, ...u, fancy, plain, ekart, fancyBill, boxBill, pay, box, jar };
}

describe("20 L kept apart from the boxes", () => {
  it("Sales shows boxes only: bills, dues, customer list, Accounts desk; the 20 L tile shows 20 L only", async () => {
    const s = await setup();
    const bills = await billsList(s.p.owner, { show: "open" });
    expect(bills.bills.map((b) => b.number).sort()).toEqual(["B-0001", "B-0002"]);
    expect(bills.summary!.due).toBe("1150.00");
    expect([(await s.box(s.fancy)).due, (await s.jar(s.fancy)).due]).toEqual(["850.00", "80.00"]);
    const names = (await listCustomers(s.p.owner, {})).customers.map((c) => c.name);
    expect(names).toEqual(["Fancy Store", "Plain Shop"]); // Ekart buys only 20 L
    const search = await listCustomers(s.p.owner, { q: "ekart" });
    expect([search.customers.length, search.jarFound]).toEqual([0, 1]);
    expect((await listCustomers(s.p.owner, { q: "ekart", withJar: true })).customers.length).toBe(1); // New order still finds them
    expect(JSON.stringify(await deskCustomerDues(s.p.owner), (_, v) => (typeof v === "bigint" ? String(v) : v))).not.toMatch(/Ekart/);
    const list = await jarList(s.p.owner);
    expect(list.customers.map((c) => [c.name, c.due, c.boxes])).toEqual([["Ekart", "500.00", false], ["Fancy Store", "80.00", true]]);
    expect(list.totals).toMatchObject({ count: 2, owing: 2, due: "580.00" });
    expect([await jarOwed(s.p.tenantId), await jarDueOf(s.p.owner, s.plain), await jarDueOf(s.p.owner, s.fancy)]).toEqual([58000n, null, "80.00"]);
    const a = await jarAccount(s.p.owner, s.fancy);
    expect([a.boxes_due, a.dues.map((d) => d.name)]).toEqual(["850.00", ["Opening due"]]);
    expect(JSON.stringify(a)).not.toMatch(/B-0001/);
    expect((await jarAccount(s.p.owner, s.ekart)).boxes_due).toBeNull();
  });

  it("20 L is view only for everyone but the owner: no payment, cancel or write-off by Accounts (owner, 2026-12-19)", async () => {
    const s = await setup();
    const p = await s.pay(s.ekart, "100", "jar");
    const mixed = await s.pay(s.fancy, "60"); // an older payment for boxes that also paid 20 L, from before the two accounts
    const due20 = (await jarAccount(s.p.owner, s.fancy)).dues[0]!.id;
    await asOwner(`update order_capture.payment_allocations set bill_id = $2 where payment_id = $1`, [mixed.id, due20]);
    const box = await s.pay(s.plain, "10");
    const give = { customer_id: s.ekart, amount: "5", payment_date: DAY, mode: "cash" as const };
    for (const u of [s.accounts, s.marketing, s.p.desk, s.p.support]) {
      expect((await refused(() => receivePayment(u, { ...give, account: "jar" }))).status).toBe(403);
      expect((await refused(() => cancelBill(u, due20, { reason: "not mine" }))).status).toBe(403);
      for (const id of [p.id, mixed.id]) expect((await refused(() => cancelPayment(u, id, { reason: "not mine" }))).status).toBe(403);
      expect((await refused(() => writeOff(u, s.fancy, { bill_ids: [due20], written_off_on: DAY, reason: "not mine" }))).status).toBe(403);
    }
    expect((await refused(() => receivePayment(s.accounts, { ...give, account: "jar" }))).message).toMatch(/view only/);
    expect((await jarList(s.accounts)).totals!.due).toBe("420.00"); // they still see it: 400 + 20
    // boxes are unchanged: Accounts take and cancel payments
    await receivePayment(s.accounts, { ...give, customer_id: s.plain });
    await cancelPayment(s.accounts, box.id, { reason: "typed twice" });
  });

  it("a payment stays in its own account: 20 L money never pays a box bill, and the rest is 20 L paid ahead", async () => {
    const s = await setup();
    const p = await s.pay(s.fancy, "100", "jar");
    expect(p).toMatchObject({ account: "jar", advance: "20.00" });
    expect([await s.box(s.fancy), await s.jar(s.fancy)]).toMatchObject([{ due: "850.00", advance: "0.00" }, { due: "0.00", advance: "20.00" }]);
    const q = await s.pay(s.fancy, "900");
    expect(q).toMatchObject({ account: "sales", bills: ["B-0001"], advance: "50.00" });
    expect([await s.box(s.fancy), await s.jar(s.fancy)]).toMatchObject([{ due: "0.00", advance: "50.00" }, { due: "0.00", advance: "20.00" }]);
    // a bill of the other account can't be ticked; 20 L money needs a 20 L customer
    await refused(() => s.pay(s.fancy, "10", "jar", [s.fancyBill]));
    expect((await refused(() => s.pay(s.plain, "10", "jar"))).status).toBe(400);
    // each list has its own money
    expect((await paymentsList(s.p.owner, {})).payments.map((x) => x.amount)).toEqual(["900.00"]);
    expect((await paymentsList(s.p.owner, { account: "jar" })).payments.map((x) => x.amount)).toEqual(["100.00"]);
    // the statement ends at the account's own balance, in 20 L words
    const st = (await jarAccount(s.p.owner, s.fancy)).statement;
    expect([st.closing, st.rows.map((r) => r.name)]).toEqual(["-20.00", ["Opening due", p.number]]);
    await cancelPayment(s.p.owner, p.id, { reason: "typed twice" });
    expect([(await s.box(s.fancy)).due, (await s.jar(s.fancy)).due]).toEqual(["0.00", "80.00"]);
  });

  it("collected from a customer who buys both: staff must say which one; the post lowers only that account", async () => {
    const s = await setup();
    await startCashBook(s.p.owner, { date: "2026-12-09", counted: "0" }, DAY);
    const line = (customer_id: string, amount: string, acc?: "sales" | "jar") => ({ customer_id, amount, mode: "cash" as const, ...(acc ? { account: acc } : {}) });
    expect((await refused(() => addCollection(s.accounts, { cash_date: DAY, lines: [line(s.fancy, "50")] }, DAY))).message).toMatch(/buys boxes and 20 L/);
    expect((await refused(() => addCollection(s.accounts, { cash_date: DAY, lines: [line(s.plain, "50", "jar")] }, DAY))).message).toMatch(/isn't a 20 L customer/);
    const f = (await collectionSearch(s.accounts, "fancy"))[0]!;
    expect([f.jar, f.boxes, f.due, f.jar_due]).toEqual([true, true, "850.00", "80.00"]);
    // paid for both = two amounts; one-account customers aren't asked
    await addCollection(s.accounts, { cash_date: DAY, lines: [line(s.fancy, "50", "jar"), line(s.fancy, "200", "sales"), line(s.ekart, "100"), line(s.plain, "30")] }, DAY);
    const lines = (await collectionsList(s.accounts)).lines;
    const at = (amount: string) => lines.find((l) => l.amount === amount)!;
    expect(["50.00", "200.00", "100.00", "30.00"].map((x) => [at(x).account, at(x).both])).toEqual([["jar", true], ["sales", true], ["jar", false], ["sales", false]]);
    expect((await jarList(s.p.owner)).totals!.waiting).toBe("150.00"); // the box money isn't 20 L money
    expect((await jarTile(s.p.tenantId)).badges.map((b) => b.text)).toEqual(["2 customers", "2 owe", "2 to post"]);
    // 20 L is view only for everyone but the owner (2026-12-19): Accounts post the boxes lines only
    for (const x of ["50.00", "100.00"]) {
      expect((await refused(() => postLine(s.accounts, at(x).id, { bill_ids: [] }))).message).toMatch(/view only/);
      expect((await refused(() => postLine(s.accounts, at(x).id, { bill_ids: [], customer_id: s.plain }))).status).toBe(403);
      expect((await refused(() => turnDownLine(s.accounts, at(x).id, { reason: "not mine" }))).status).toBe(403);
    }
    for (const x of ["50.00", "200.00", "100.00"]) await postLine(x === "200.00" ? s.accounts : s.p.owner, at(x).id, { bill_ids: [] });
    expect([(await s.box(s.fancy)).due, (await s.jar(s.fancy)).due, (await s.jar(s.ekart)).due]).toEqual(["650.00", "30.00", "400.00"]);
    // posted on the other account after all (picked again when posting), and on another customer who buys both: asked
    await addCollection(s.accounts, { cash_date: DAY, lines: [line(s.fancy, "10", "jar"), line(s.ekart, "5")] }, DAY);
    const more = (await collectionsList(s.accounts)).lines;
    await postLine(s.p.owner, more.find((l) => l.amount === "10.00")!.id, { bill_ids: [], account: "sales" });
    expect((await s.box(s.fancy)).due).toBe("640.00");
    const five = more.find((l) => l.amount === "5.00")!.id;
    expect((await refused(() => postLine(s.p.owner, five, { customer_id: s.fancy, bill_ids: [] }))).message).toMatch(/Choose which one/);
    // a line from before the split: no account kept, so posting asks
    await asOwner(`update order_capture.collection_lines set account = null, customer_id = $2 where id = $1`, [five, s.fancy]);
    expect((await collectionsList(s.accounts)).lines.find((l) => l.id === five)!.account).toBeNull();
    expect((await refused(() => postLine(s.accounts, five, { bill_ids: [] }))).message).toMatch(/Choose which one/);
    expect((await refused(() => postLine(s.accounts, five, { bill_ids: [], account: "jar" }))).status).toBe(403);
    await postLine(s.p.owner, five, { bill_ids: [], account: "jar" });
    expect((await s.jar(s.fancy)).due).toBe("25.00");
  });

  it("the owner moves a payment to the other account, with a reason", async () => {
    const s = await setup();
    const p = await s.pay(s.fancy, "100"); // typed on boxes, was for 20 L
    expect((await jarCheck(s.p.owner)).map((c) => [c.name, c.boxes.due, c.jar.due, c.payments.map((x) => x.account)])).toEqual([["Fancy Store", "750.00", "80.00", ["sales"]]]);
    for (const u of [s.accounts, s.marketing, s.p.desk, s.p.support]) expect((await refused(() => movePayment(u, p.id, { to: "jar", reason: "for jars" }))).status).toBe(403);
    expect(await movePayment(s.p.owner, p.id, { to: "jar", reason: "for jars" })).toMatchObject({ paid: ["Opening due"], advance: "20.00" });
    expect([await s.box(s.fancy), await s.jar(s.fancy)]).toMatchObject([{ due: "850.00", advance: "0.00" }, { due: "0.00", advance: "20.00" }]);
    expect((await refused(() => movePayment(s.p.owner, p.id, { to: "jar", reason: "again" }))).status).toBe(409);
    await movePayment(s.p.owner, p.id, { to: "sales", reason: "no, boxes" });
    expect([await s.box(s.fancy), await s.jar(s.fancy)]).toMatchObject([{ due: "750.00", advance: "0.00" }, { due: "80.00", advance: "0.00" }]);
    expect((await auditRows(s.p.tenantId)).filter((a) => a.action === "payment.move").length).toBe(2);
    const plain = await s.pay(s.plain, "10");
    expect((await refused(() => movePayment(s.p.owner, plain.id, { to: "jar", reason: "for jars" }))).status).toBe(400);
    const other = plant();
    expect((await refused(() => movePayment(other.owner, p.id, { to: "jar", reason: "for jars" }))).status).toBe(404);
  });

  it("older payments: the one-time sort, and one that paid both counts in each account for its part", async () => {
    const s = await setup();
    const only = await s.pay(s.ekart, "100", "jar"); // paid only a 20 L due
    const early = await s.pay(s.ekart, "600", "jar"); // 400 on dues, 200 ahead
    const boxes = await s.pay(s.fancy, "50");
    const mixed = await s.pay(s.fancy, "100"); // made to look like before the split: 60 on 20 L, 40 on boxes
    const ob = (await asOwner<{ id: string }>(`select id from order_capture.bills where tenant_id = $1 and number = 'OB20-1521'`, [s.p.tenantId])).rows[0]!.id;
    await asOwner(`update order_capture.payments set account = 'sales' where tenant_id = $1`, [s.p.tenantId]);
    await asOwner(`update order_capture.payment_allocations set amount = 40 where tenant_id = $1 and payment_id = $2`, [s.p.tenantId, mixed.id]);
    await asOwner(`insert into order_capture.payment_allocations (tenant_id, payment_id, bill_id, amount, allocated_on, created_by, created_by_name) values ($1, $2, $3, 60, $4, gen_random_uuid(), 'S')`, [s.p.tenantId, mixed.id, ob, DAY]);
    // the migration's own statement
    const sql = readFileSync(path.resolve(import.meta.dirname, "../db/migrations/0041_jar_account.sql"), "utf8");
    await asOwner(sql.slice(sql.indexOf("with net as ("), sql.indexOf("alter table order_capture.payments add constraint")));
    const acc = new Map((await asOwner<{ id: string; account: string }>(`select id, account from order_capture.payments where tenant_id = $1`, [s.p.tenantId])).rows.map((r) => [r.id, r.account]));
    expect([only, early, boxes, mixed].map((x) => acc.get(x.id))).toEqual(["jar", "jar", "sales", "sales"]);
    // 850 − 50 − 40 and 80 − 60: both together are exactly the old balance
    expect([await s.box(s.fancy), await s.jar(s.fancy)]).toMatchObject([{ due: "760.00", advance: "0.00" }, { due: "20.00", advance: "0.00" }]);
    expect((await jarAccount(s.p.owner, s.fancy)).payments).toMatchObject([{ number: mixed.number, amount: "60.00", shared: true }]);
    const pay = (await jarCheck(s.p.owner))[0]!.payments.find((x) => x.id === mixed.id)!;
    expect([pay.amount, pay.split]).toEqual(["100.00", { boxes: "40.00", jar: "60.00" }]);
    await movePayment(s.p.owner, mixed.id, { to: "sales", reason: "all boxes" });
    expect([(await s.box(s.fancy)).due, (await s.jar(s.fancy)).due]).toEqual(["700.00", "80.00"]);
  });

  it("month update: 20 L money paid ahead is used; undo gives it back; box bills and box money don't matter", async () => {
    const s = await setup();
    await s.pay(s.ekart, "700", "jar"); // 500 due, 200 ahead
    await s.pay(s.plain, "999");
    const m = readJarSheet(sheetOf([row(3287, "Ekart", "9658363636", 100), row(1521, "Seth Fancy", BOTH, 80)]), { negative: true });
    const i = { file_name: "nov.xlsx", month: "2026-11", rows: m.rows, file_total: m.file_total, choices: {} };
    const bring = async () => {
      const pv = await monthPreview(s.p.owner, i, DAY);
      expect(pv.rows.find((r) => r.ref === "3287")).toMatchObject({ action: "billed", plantops: "-200.00", bill: "300.00" });
      return monthImport(s.p.owner, { ...i, expect: { billed: pv.counts.billed, total: pv.totals.billed } }, DAY);
    };
    await bring();
    expect(await s.jar(s.ekart)).toMatchObject({ due: "100.00", advance: "0.00" });
    expect((await jarAccount(s.p.owner, s.ekart)).dues[0]).toMatchObject({ name: "Nov 2026 dues", status: "part_paid", due: "100.00" });
    await monthUndo(s.p.owner, "2026-11", { reason: "wrong file" });
    expect(await s.jar(s.ekart)).toMatchObject({ due: "0.00", advance: "200.00" });
    await bring();
    await s.pay(s.ekart, "100", "jar"); // a real payment after it: the month stays
    expect((await refused(() => monthUndo(s.p.owner, "2026-11", { reason: "wrong file" }))).status).toBe(409);
  });

  it("write off 20 L dues: not mixed with bills, not in Sales' written-off list", async () => {
    const s = await setup();
    const a = await jarAccount(s.p.owner, s.fancy);
    expect((await refused(() => writeOff(s.p.owner, s.fancy, { bill_ids: [a.open[0]!.id, s.fancyBill], written_off_on: DAY, reason: "closed" }))).status).toBe(400);
    await writeOff(s.p.owner, s.fancy, { bill_ids: [a.open[0]!.id], written_off_on: DAY, reason: "closed" });
    expect([(await s.jar(s.fancy)).due, (await s.box(s.fancy)).due, (await s.box(s.fancy)).written_off]).toEqual(["0.00", "850.00", "0.00"]);
    expect((await jarAccount(s.p.owner, s.fancy)).dues[0]!.status).toBe("written_off");
  });

  it("who: Marketing staff see dues without a total or payments; others nothing; another plant nothing", async () => {
    const s = await setup();
    expect((await jarList(s.marketing)).totals).toBeNull();
    expect((await jarAccount(s.marketing, s.ekart)).totals.due).toBe("500.00");
    expect((await jarList(s.accounts)).totals!.due).toBe("580.00");
    expect((await refused(() => paymentsList(s.marketing, { account: "jar" }))).status).toBe(403);
    expect((await refused(() => receivePayment(s.marketing, { customer_id: s.ekart, amount: "5", payment_date: DAY, mode: "cash", bill_ids: [], account: "jar" }))).status).toBe(403);
    for (const u of [s.p.desk, s.p.staff, s.p.keeper]) expect((await refused(() => jarList(u))).status).toBe(403);
    for (const u of [s.accounts, s.marketing, s.p.support]) expect((await refused(() => jarCsvRows(u))).status).toBe(403);
    expect((await jarCsvRows(s.p.owner)).length).toBe(3);
    const other = plant();
    expect((await jarList(other.owner)).customers).toEqual([]);
    expect((await refused(() => jarAccount(other.owner, s.ekart))).status).toBe(404);
    expect(await jarTile(other.tenantId)).toEqual({ badges: [] }); // no 20 L customers = no tile
    expect(await jarOwed(other.tenantId)).toBeNull();
    expect((await jarTile(s.p.tenantId)).badges.every((b) => !b.text.includes("₹"))).toBe(true);
  });

  it("alerts say 20 L, never a bill, and open the 20 L pages", async () => {
    const s = await setup();
    const p = await s.pay(s.ekart, "100", "jar");
    const n = paymentNotification(s.accounts, p);
    expect([n.title, n.link]).toEqual([expect.stringMatching(/^20 L payment/), `/jar/payments?q=${p.number}`]);
    expect(n.body).toMatch(/Paid 20 L dues/);
    expect(n.body).not.toMatch(/OB20/);
    expect(ledgerCancelNotification(s.p.owner, "payment", p.id, { number: p.number, customer: "E", amount: "100.00", reason: "x", account: "jar" }).link).toMatch(/^\/jar\/payments/);
  });
});
