// Bluemins Connect C3, Elite customers (docs/CONNECT_VERSION_PLAN.md section 4, C3): the owner's Standard / Elite choice
// (owner only, shop switched on, kept in the history, Recent changes), Elite periods that earn no points, poll answers
// while Elite, the Elite-only endpoints (Standard shops refused; deliveries, payments and the statement equal to Sales'
// own statement; nothing of another shop), Home's Elite tiles, and the payment push only to Elite shops.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { TenantSku } from "@plantops/types";
import { resetRateLimits } from "@plantops/module-kit/http";
import { GET as deliveriesRoute } from "@/app/api/app/v1/deliveries/route";
import { GET as homeRoute } from "@/app/api/app/v1/home/route";
import { GET as paymentsRoute } from "@/app/api/app/v1/payments/route";
import { GET as sessionRoute } from "@/app/api/app/v1/session/route";
import { GET as statementRoute } from "@/app/api/app/v1/statement/route";
import { answerPoints } from "@/lib/polls";
import { elitePeriods, isEliteOn, purchasePoints, type PointsSetting } from "@/lib/points";
import { createCustomer } from "@/server/customers";
import { yearBack } from "@/server/drop/elite";
import { tokenHash } from "@/server/drop/login";
import { dropCard, dropShops, setDrop, SetDropInput } from "@/server/drop/manage";
import { owesText, pushPayment } from "@/server/drop/push";
import { account, receivePayment, ReceivePaymentInput } from "@/server/ledger";
import { saveRates } from "@/server/rates";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asOwner, auditRows, plant, refused } from "./helpers";

const sku = (name: string, ml: number) => ({ id: randomUUID(), name, sku_code: null, volume_ml: ml, units_per_pack: 12, pack_type: "case", status: "active" }) as TenantSku;
const b1 = sku("Bluemins 1L Water Bottle", 1000);
const m1 = sku("Mr.Charge 1 Litre Deionised Water", 1000);

let platform: FakePlatform;
const plants: string[] = [];
const IST = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
const today = () => IST(new Date());

function configure() {
  process.env.DROP_APPS = JSON.stringify(Object.fromEntries(plants.map((t, i) => [`app-${i}`, { tenant_id: t, brand: "Bluemins" }])));
}
beforeAll(async () => {
  platform = await startFakePlatform();
  platform.skus = [b1, m1];
  process.env.PLATFORM_URL = platform.url;
  process.env.DROP_CODE_SECRET = "s".repeat(40);
});
afterAll(async () => {
  await platform.close();
  for (const k of ["DROP_APPS", "DROP_CODE_SECRET"]) delete process.env[k];
});
beforeEach(() => {
  resetRateLimits();
  configure();
});

let n = 0;
async function elitePlant() {
  const p = plant();
  plants.push(p.tenantId);
  configure();
  await saveRates(p.owner, { rates: [{ sku_id: m1.id, unit: "box", default_rate: "", brand: "Mr.Charge" }] });
  return { ...p, app: `app-${plants.length - 1}` };
}

/** A switched-on shop with a logged-in phone (and a phone signed up for pushes). */
async function shop(p: Awaited<ReturnType<typeof elitePlant>>, tier: "standard" | "elite" = "standard") {
  const phone = `98630${String(++n).padStart(5, "0")}`;
  const c = (await createCustomer(p.owner, { name: `Shop ${n}`, phone, place: "Bijepur" })).customer;
  await setDrop(p.owner, c.id, SetDropInput.parse({ enabled: true, tier }));
  const token = `dpt_${randomBytes(32).toString("base64url")}`;
  const { rows } = await asOwner<{ id: string }>(
    `insert into order_capture.app_sessions (tenant_id, customer_id, phone, token_sha256, expires_at) values ($1, $2, $3, $4, now() + interval '90 days') returning id`,
    [p.tenantId, c.id, phone, tokenHash(token)],
  );
  await asOwner(`insert into order_capture.app_devices (tenant_id, session_id, fcm_token) values ($1, $2, $3)`, [p.tenantId, rows[0]!.id, `fcm-${randomBytes(24).toString("hex")}`]);
  return { ...c, token };
}

const WHO = randomUUID();
let refNo = 0;
async function deliveredOrder(t: string, c: { id: string; phone: string }, lines: [TenantSku, number, number, boolean?][]) {
  const total = lines.reduce((s, [, q, r, f]) => s + (f ? 0 : q * r), 0);
  const { rows } = await asOwner<{ id: string }>(
    `insert into order_capture.orders (tenant_id, ref_no, request_key, customer_id, customer_name, customer_phone, customer_place, status, total, entered_by, entered_by_name, status_changed_at, delivered_at, delivered_by, delivered_by_name)
     values ($1, $2, $3, $4, 'Shop', $5, 'Bijepur', 'delivered', $6, '${WHO}', 'Atharv', now(), now(), '${WHO}', 'Atharv') returning id`,
    [t, 5000 + ++refNo, `k-${randomUUID()}`, c.id, c.phone, total],
  );
  for (const [i, [s, q, r, f]] of lines.entries())
    await asOwner(`insert into order_capture.order_lines (tenant_id, order_id, version, line_no, sku_id, product_name, unit, quantity, rate, line_total, free) values ($1, $2, 1, $3, $4, $5, 'box', $6, $7, $8, $9)`, [
      t, rows[0]!.id, i + 1, s.id, s.name, q, r, f ? 0 : q * r, !!f,
    ]);
  return { id: rows[0]!.id, total };
}
async function bill(t: string, customer: string, total: number, orderId: string | null = null) {
  const number = `B-${String(++refNo).padStart(4, "0")}`;
  const { rows } = await asOwner<{ id: string }>(
    `insert into order_capture.bills (tenant_id, source, number, ref_no, bill_date, customer_id, customer_name, order_id, sub_total, total, created_by, created_by_name)
     values ($1, 'plantops', $2, $3, $4, $5, 'Shop', $6, $7, $7, '${WHO}', 'Sujata') returning id`,
    [t, number, refNo, today(), customer, orderId, total],
  );
  return { id: rows[0]!.id, number };
}

const req = (path: string, app: string, token: string) =>
  new Request(`http://localhost:3005/api/app/v1/${path}`, { headers: { "x-drop-app": app, authorization: `Bearer ${token}`, "x-forwarded-for": "10.0.0.3" } });
async function call(route: (r: Request) => Promise<Response>, path: string, app: string, token: string) {
  const res = await route(req(path, app, token));
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) };
}

const setting = (start: string): PointsSetting => ({ effective_from: start, start_date: start, rupees_per_point: 2000n, late_days: 5, poll_points: 10, redeem_months: [1], rewards: [] });

describe("Elite rules (pure)", () => {
  it("Elite periods from the tier history: from the day made Elite, up to the day made Standard", () => {
    const periods = elitePeriods([
      { on: "2027-01-05", tier: "elite" },
      { on: "2027-01-20", tier: "standard" },
      { on: "2027-02-01", tier: "elite" },
    ]);
    expect(periods).toEqual([{ from: "2027-01-05", to: "2027-01-20" }, { from: "2027-02-01", to: null }]);
    expect(isEliteOn(periods, "2027-01-04")).toBe(false);
    expect(isEliteOn(periods, "2027-01-05")).toBe(true);
    expect(isEliteOn(periods, "2027-01-19")).toBe(true);
    expect(isEliteOn(periods, "2027-01-20")).toBe(false);
    expect(isEliteOn(periods, "2027-03-01")).toBe(true);
    // Elite and back on the same day: no Elite day at all
    expect(elitePeriods([{ on: "2027-01-05", tier: "elite" }, { on: "2027-01-05", tier: "standard" }])).toEqual([]);
  });

  it("no points for payments set against bills while Elite; earned again after going back to Standard", () => {
    const bills = [{ id: "b", source: "plantops" as const, bill_date: "2027-01-02", delivered_on: "2027-01-02", total: 100000n, main_value: 100000n, cancelled: false }];
    const payments = [1, 2, 3].map((i) => ({ id: `p${i}`, payment_date: "2027-01-03", cancelled: false }));
    const allocations = [
      { payment_id: "p1", bill_id: "b", amount: 20000n, allocated_on: "2027-01-03" }, // Standard
      { payment_id: "p2", bill_id: "b", amount: 20000n, allocated_on: "2027-01-10" }, // Elite
      { payment_id: "p3", bill_id: "b", amount: 20000n, allocated_on: "2027-01-20" }, // Standard again
    ];
    const elite = [{ from: "2027-01-05", to: "2027-01-20" }];
    expect(purchasePoints(bills, payments, allocations, [setting("2027-01-01")], elite).map((e) => e.on)).toEqual(["2027-01-03", "2027-01-20"]);
    expect(purchasePoints(bills, payments, allocations, [setting("2027-01-01")]).length).toBe(3);
  });

  it("a poll answer while Elite: 0 points, reason elite", () => {
    const base = { pointsOn: true, pollPoints: 10, today: "2027-01-06", countedOn: [], lastDeliveredOn: "2027-01-05" };
    expect(answerPoints(base)).toEqual({ points: 10, reason: "counted" });
    expect(answerPoints({ ...base, elite: true })).toEqual({ points: 0, reason: "elite" });
  });

  it("the push's due words; 12 months back", () => {
    expect(owesText(125000n)).toBe("You now owe ₹1,250.");
    expect(owesText(0n)).toBe("Nothing is due now.");
    expect(owesText(-50000n)).toBe("You have ₹500 paid in advance.");
    expect(yearBack("2026-12-18")).toBe("2025-12-18");
  });
});

describe("Elite on the database and the routes", () => {
  it("the database takes the tier and the 'elite' poll reason, and nothing else", async () => {
    const p = await elitePlant();
    const s = await shop(p, "elite");
    const bad = asOwner(`insert into order_capture.app_access_changes (tenant_id, customer_id, enabled, tier, changed_by, changed_by_name) values ($1, $2, true, 'gold', $3, 'x')`, [p.tenantId, s.id, WHO]);
    await expect(bad).rejects.toThrow(/check/);
    const { rows } = await asOwner<{ tier: string }>(`select tier from order_capture.app_access_changes where tenant_id = $1 and customer_id = $2`, [p.tenantId, s.id]);
    expect(rows).toEqual([{ tier: "elite" }]);
  });

  it("owner makes a shop Elite and back: only while switched on, Order desk refused, kept in the history and Recent changes", async () => {
    const p = await elitePlant();
    const s = await shop(p);
    expect((await refused(() => setDrop(p.desk, s.id, SetDropInput.parse({ enabled: true, tier: "elite" })))).status).toBe(403);
    expect(await setDrop(p.owner, s.id, SetDropInput.parse({ enabled: true, tier: "elite" }))).toEqual({ changed: true });
    expect(await setDrop(p.owner, s.id, SetDropInput.parse({ enabled: true, tier: "elite" }))).toEqual({ changed: false });
    let card = await dropCard(p.owner, s.id);
    expect(card.tier).toBe("elite");
    expect(card.tier_since).toMatchObject({ by: "Sujata" });
    // changing the brands or switching off keeps the tier
    await setDrop(p.owner, s.id, SetDropInput.parse({ enabled: true, brands: ["Mr.Charge"] }));
    await setDrop(p.owner, s.id, SetDropInput.parse({ enabled: false }));
    expect((await dropCard(p.owner, s.id)).tier).toBe("elite");
    // switched off: the type can't change
    expect((await refused(() => setDrop(p.owner, s.id, SetDropInput.parse({ enabled: false, tier: "standard" })))).status).toBe(409);
    await setDrop(p.owner, s.id, SetDropInput.parse({ enabled: true, tier: "standard" }));
    card = await dropCard(p.owner, s.id);
    expect(card.tier).toBe("standard");
    const tierRows = (await auditRows(p.tenantId)).filter((r) => r.action === "drop.tier");
    expect(tierRows.map((r) => (r.details as { tier: string }).tier)).toEqual(["elite", "standard"]);
    // the shops list: tier per shop and the Elite count
    await setDrop(p.owner, (await shop(p, "elite")).id, SetDropInput.parse({ enabled: true }));
    const list = await dropShops(p.owner);
    expect(list.counts.elite).toBe(1);
    expect(list.shops.map((x) => x.tier).sort()).toEqual(["elite", "standard"]);
  });

  it("a Standard shop: the Elite endpoints are refused; session and Home say standard, with no Elite figures", async () => {
    const p = await elitePlant();
    const s = await shop(p);
    for (const [route, path] of [[deliveriesRoute, "deliveries"], [paymentsRoute, "payments"], [statementRoute, "statement"]] as const) {
      const r = await call(route, path, p.app, s.token);
      expect(r.status).toBe(403);
      expect(r.body.error.code).toBe("not_allowed");
    }
    expect((await call(sessionRoute, "session", p.app, s.token)).body.tier).toBe("standard");
    const home = await call(homeRoute, "home", p.app, s.token);
    expect(home.body).toMatchObject({ tier: "standard", elite: null });
  });

  it("an Elite shop: deliveries with bills, payments with the bills they paid, the statement = Sales' statement, Home's tiles", async () => {
    const p = await elitePlant();
    const s = await shop(p, "elite");
    const other = await shop(p, "elite");
    const o1 = await deliveredOrder(p.tenantId, s, [[b1, 20, 120], [b1, 2, 0, true], [m1, 5, 100]]);
    const b1Bill = await bill(p.tenantId, s.id, o1.total, o1.id);
    const b2Bill = await bill(p.tenantId, s.id, 3000);
    await deliveredOrder(p.tenantId, other, [[b1, 99, 120]]);
    await bill(p.tenantId, other.id, 11880);
    const paid = await receivePayment(p.owner, ReceivePaymentInput.parse({ customer_id: s.id, amount: "1000", payment_date: today(), mode: "upi", reference: "UPI-SECRET-REF" }));

    const d = await call(deliveriesRoute, "deliveries", p.app, s.token);
    expect(d.status).toBe(200);
    expect(d.body.deliveries).toHaveLength(1);
    expect(d.body.deliveries[0].lines).toEqual([
      { product: b1.name, size: "1L", unit: "box", qty: 20, free: 2, sku_id: b1.id },
      { product: m1.name, size: "1L", unit: "box", qty: 5, free: 0, sku_id: m1.id },
    ]);
    // ₹2,900 bill: ₹1,000 paid on the oldest bill (B for the order) → part paid
    expect(d.body.deliveries[0].bill).toMatchObject({ number: b1Bill.number, total: 290000, due: 190000, state: "part_paid" });

    const pay = await call(paymentsRoute, "payments", p.app, s.token);
    expect(pay.body.payments).toEqual([{ date: today(), number: paid.number, amount: 100000, mode: "UPI", bills: [{ number: b1Bill.number, amount: 100000 }], advance: 0 }]);
    expect(pay.body.balance).toBe(490000);
    expect(pay.text).not.toMatch(/UPI-SECRET-REF|Sujata|Atharv/);

    const st = await call(statementRoute, "statement", p.app, s.token);
    const sales = (await account(p.owner, { kind: "customer", id: s.id }, { from: yearBack(today()), to: today() })).statement;
    expect(st.body.closing).toBe(Math.round(Number(sales.closing) * 100));
    expect(st.body.rows.map((r: { number: string; balance: number }) => [r.number, r.balance])).toEqual(sales.rows.map((r) => [r.number, Math.round(Number(r.balance) * 100)]));
    expect(st.body.rows.map((r: { number: string }) => r.number).sort()).toEqual([b1Bill.number, b2Bill.number, paid.number].sort());
    // nothing of the other shop anywhere
    for (const t of [d.text, pay.text, st.text]) expect(t).not.toMatch(/11880|118800|1188000/);
    // a range the wrong way round
    const bad = await statementRoute(req(`statement?from=${today()}&to=2020-01-01`, p.app, s.token));
    expect(bad.status).toBe(400);

    const home = await call(homeRoute, "home", p.app, s.token);
    expect(home.body.tier).toBe("elite");
    expect(home.body.elite).toEqual({
      balance: 490000,
      last_delivery: { date: today(), text: "1L × 20 box, 1L × 2 free, 1L × 5 box" },
      last_payment: { date: today(), number: paid.number, amount: 100000 },
    });
    expect(home.body.points).toBeNull();
  });

  it("the payment push: only to Elite shops, with the amount and what they still owe; once per payment", async () => {
    const p = await elitePlant();
    const std = await shop(p);
    const el = await shop(p, "elite");
    await bill(p.tenantId, std.id, 5000);
    await bill(p.tenantId, el.id, 5000);
    const ps = await receivePayment(p.owner, ReceivePaymentInput.parse({ customer_id: std.id, amount: "1000", payment_date: today(), mode: "cash" }));
    const pe = await receivePayment(p.owner, ReceivePaymentInput.parse({ customer_id: el.id, amount: "1250", payment_date: today(), mode: "cash" }));
    expect(await pushPayment(p.tenantId, ps.id)).toBe(0);
    expect(await pushPayment(p.tenantId, pe.id)).toBe(1);
    expect(await pushPayment(p.tenantId, pe.id)).toBe(0);
    const { rows } = await asOwner<{ kind: string; title: string; body: string; tab: string }>(`select kind, title, body, tab from order_capture.app_push_outbox where tenant_id = $1`, [p.tenantId]);
    expect(rows).toEqual([{ kind: "payment_received", title: "Payment received", body: `Payment received ₹1,250 (${pe.number}). Thank you. You now owe ₹3,750.`, tab: "payments" }]);
    // another plant's payment id finds nothing here
    const q = await elitePlant();
    expect(await pushPayment(q.tenantId, pe.id)).toBe(0);
  });

  it("another plant's app can't open this plant's Elite shop", async () => {
    const p = await elitePlant();
    const s = await shop(p, "elite");
    const q = await elitePlant();
    expect((await call(paymentsRoute, "payments", q.app, s.token)).status).toBe(401);
  });
});
