// Bluemins Connect 0.8 + 0.9 (docs/CONNECT_VERSION_PLAN.md): schemes (free boxes added on app orders of Standard
// shops), damaged-box requests from Elite shops (photos, one tap replaces them as free boxes on the pending or next
// order), and new shops (one login screen: a number that is no customer gets a code and is in at once; Shop profile;
// the first delivery waits for staff's call). Nothing with a rate or amount reaches the app.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const pending: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void pending.push(Promise.resolve().then(fn)) }));
const codes: { to: string; code: string }[] = [];
vi.mock("@/server/thanks", async (orig) => ({
  ...(await orig<typeof import("@/server/thanks")>()),
  senderFor: () => ({ from: "whatsapp:+919000000001", contentSid: "HX" + "a".repeat(32), loginContentSid: "HX" + "c".repeat(32) }),
  twilioTemplate: async (_s: unknown, to: string, vars: Record<string, string>) => {
    codes.push({ to, code: vars["1"]! });
    return { ok: true, sid: "SM1" };
  },
}));
import type { TenantSku } from "@plantops/types";
import { resetRateLimits } from "@plantops/module-kit/http";
import { GET as deliveriesRoute } from "@/app/api/app/v1/deliveries/route";
import { GET as homeRoute } from "@/app/api/app/v1/home/route";
import { POST as startRoute } from "@/app/api/app/v1/login/start/route";
import { POST as verifyRoute } from "@/app/api/app/v1/login/verify/route";
import { GET as formRoute } from "@/app/api/app/v1/order-form/route";
import { POST as ordersRoute } from "@/app/api/app/v1/orders/route";
import { GET as profileGet, POST as profilePost } from "@/app/api/app/v1/profile/route";
import { POST as typeRoute } from "@/app/api/app/v1/profile/type/route";
import { POST as returnsRoute } from "@/app/api/app/v1/returns/route";
import { POST as photoRoute } from "@/app/api/app/v1/returns/[id]/photos/route";
import { recentChanges } from "@/server/audit";
import { createCustomer } from "@/server/customers";
import { checkSignup, signupView } from "@/server/drop/signup";
import { tokenHash } from "@/server/drop/login";
import { setDrop, SetDropInput } from "@/server/drop/manage";
import { deliveryDays } from "@/server/drop/orders";
import { dropApp } from "@/server/drop/config";
import { DeliverInput, deliverOrder, getOrder } from "@/server/handling";
import { createOrder, OrderInput } from "@/server/orders";
import { saveRates } from "@/server/rates";
import { decideReturn, listReturns, waitingReturns } from "@/server/returns";
import { addScheme, endScheme, listSchemes, schemeFree, schemeLines, istToday } from "@/server/schemes";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asOwner, plant } from "./helpers";

const sku = (name: string, ml: number) => ({ id: randomUUID(), name, sku_code: null, volume_ml: ml, units_per_pack: 12, pack_type: "case", status: "active" }) as TenantSku;
const b1 = sku("Bluemins 1L Water Bottle", 1000);
const b500 = sku("Bluemins 500ml Water Bottle", 500);

let platform: FakePlatform;
const plants: { tenantId: string; extra?: Record<string, unknown> }[] = [];
function configure() {
  process.env.DROP_APPS = JSON.stringify(Object.fromEntries(plants.map((p, i) => [`app-${i}`, { tenant_id: p.tenantId, brand: "Bluemins", ...p.extra }])));
}
beforeAll(async () => {
  platform = await startFakePlatform();
  platform.skus = [b1, b500];
  process.env.PLATFORM_URL = platform.url;
  process.env.DROP_CODE_SECRET = "s".repeat(40);
});
afterAll(async () => {
  await platform.close();
  for (const k of ["DROP_APPS", "DROP_CODE_SECRET"]) delete process.env[k];
});
beforeEach(() => {
  resetRateLimits();
  codes.length = 0;
  configure();
});
const settle = async () => void (await Promise.all(pending.splice(0)));

async function appPlant(extra?: Record<string, unknown>) {
  const p = plant();
  plants.push({ tenantId: p.tenantId, extra });
  configure();
  await saveRates(p.owner, {
    rates: [
      { sku_id: b1.id, unit: "box", default_rate: "85", brand: "Bluemins" },
      { sku_id: b500.id, unit: "box", default_rate: "130", brand: "Bluemins" },
    ],
  });
  return { ...p, app: `app-${plants.length - 1}` };
}

let n = 0;
async function shop(p: Awaited<ReturnType<typeof appPlant>>, tier: "standard" | "elite" = "standard") {
  const phone = `98650${String(++n).padStart(5, "0")}`;
  const c = (await createCustomer(p.owner, { name: `Shop ${n}`, phone, place: "Bijepur" })).customer;
  await setDrop(p.owner, c.id, SetDropInput.parse({ enabled: true, tier }));
  const token = `dpt_${randomBytes(32).toString("base64url")}`;
  await asOwner(`insert into order_capture.app_sessions (tenant_id, customer_id, phone, token_sha256, expires_at) values ($1, $2, $3, $4, now() + interval '90 days')`, [p.tenantId, c.id, phone, tokenHash(token)]);
  return { ...c, token };
}

const headers = (app: string, token?: string) => ({ "x-drop-app": app, ...(token ? { authorization: `Bearer ${token}` } : {}), "x-forwarded-for": "10.0.0.9" });
async function call(route: (r: Request) => Promise<Response>, path: string, app: string, token?: string, body?: unknown, raw?: Buffer) {
  const init: RequestInit = { method: body !== undefined || raw ? "POST" : "GET", headers: { ...headers(app, token), ...(body !== undefined ? { "content-type": "application/json" } : raw ? { "content-type": "image/jpeg" } : {}) } };
  if (body !== undefined) init.body = JSON.stringify(body);
  if (raw) init.body = new Uint8Array(raw);
  const res = await route(new Request(`http://localhost:3005/api/app/v1/${path}`, init));
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) };
}
async function getCustomer(_u: unknown, id: string) {
  const [c] = (await asOwner(`select name, place, active from order_capture.customers where id = $1`, [id])).rows as { name: string; place: string; active: boolean }[];
  return c!;
}
const key = () => randomBytes(16).toString("hex");
const day = (app: string) => deliveryDays(dropApp(app)!)[0]!.date;
// a 1×1 JPEG
const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=", "base64");

async function delivered(p: Awaited<ReturnType<typeof appPlant>>, c: { phone: string }, qty = 24) {
  const o = await createOrder(p.desk, OrderInput.parse({ request_key: key(), customer: { phone: c.phone }, lines: [{ sku_id: b1.id, quantity: qty, rate: "85" }] }));
  await deliverOrder(p.desk, o.id, DeliverInput.parse({ expected: { status: "pending", version: 1 } }));
  return o;
}

describe("schemes", () => {
  it("free boxes per full step of one product", () => {
    expect(schemeFree(24, { every: 12, free: 1 })).toBe(2);
    expect(schemeFree(23, { every: 12, free: 1 })).toBe(1);
    expect(schemeFree(11, { every: 12, free: 1 })).toBe(0);
    const active = new Map([[b1.id, { id: "x", every: 10, free: 2, ends_on: "2026-12-31" }]]);
    const free = schemeLines([{ sku_id: b1.id, quantity: 25, rate: "85" }, { sku_id: b500.id, quantity: 30, rate: "130" }], active as never);
    expect(free).toEqual([expect.objectContaining({ sku_id: b1.id, quantity: 4, rate: "85", free: true })]);
  });

  it("owner only; one at a time per product; End now", async () => {
    const p = await appPlant();
    const today = istToday();
    await expect(addScheme(p.desk, { sku_id: b1.id, every: 12, free: 1, starts_on: today, ends_on: "2099-01-01", customer_types: ["shop"] })).rejects.toMatchObject({ status: 403 });
    const s = await addScheme(p.owner, { sku_id: b1.id, every: 12, free: 1, starts_on: today, ends_on: "2099-01-01", customer_types: ["shop"] });
    await expect(addScheme(p.owner, { sku_id: b1.id, every: 6, free: 1, starts_on: today, ends_on: "2099-01-01", customer_types: ["shop"] })).rejects.toMatchObject({ status: 409 });
    await expect(addScheme(p.owner, { sku_id: b500.id, every: 1, free: 5, starts_on: today, ends_on: "2099-01-01", customer_types: ["shop"] })).rejects.toMatchObject({ status: 400 });
    expect((await listSchemes(p.owner))[0]).toMatchObject({ product: b1.name, every: 12, free: 1, types: ["shop"], state: "running" });
    // another type may have its own scheme on the same product and days
    await expect(addScheme(p.owner, { sku_id: b1.id, every: 6, free: 1, starts_on: today, ends_on: "2099-01-01", customer_types: ["hotel", "shop"] })).rejects.toMatchObject({ status: 409 });
    await addScheme(p.owner, { sku_id: b1.id, every: 6, free: 1, starts_on: today, ends_on: "2099-01-01", customer_types: ["hotel"] });
    await expect(addScheme(p.owner, { sku_id: b1.id, every: 6, free: 1, starts_on: today, ends_on: "2099-01-01", customer_types: [] })).rejects.toThrow();
    await endScheme(p.owner, s.id);
    expect((await listSchemes(p.owner)).find((x) => x.id === s.id)!.state).toBe("ended");
    const words = (await recentChanges(p.owner)).map((c) => c.text);
    expect(words.some((t) => t.startsWith("Scheme added: Bluemins 1L"))).toBe(true);
    expect(words.some((t) => t.startsWith("Scheme ended now"))).toBe(true);
  });

  it("a Standard shop's app order gets the free boxes; the shop sees the scheme but never a rate; Elite gets none", async () => {
    const p = await appPlant();
    await addScheme(p.owner, { sku_id: b1.id, every: 12, free: 1, starts_on: istToday(), ends_on: "2099-01-01", customer_types: ["shop"] });
    const c = await shop(p);
    // no kind of business told yet: no scheme, Home asks; one tap tells it
    expect((await call(formRoute, "order-form", p.app, c.token)).body.schemes).toEqual([]);
    expect((await call(homeRoute, "home", p.app, c.token)).body).toMatchObject({ schemes: [], scheme_ask: true });
    expect((await call(typeRoute, "profile/type", p.app, c.token, { business_type: "shop" })).status).toBe(200);
    expect((await call(typeRoute, "profile/type", p.app, c.token, { business_type: "hotel" })).body.error.code).toBe("type_set");
    expect((await call(homeRoute, "home", p.app, c.token)).body.scheme_ask).toBe(false);
    const form = await call(formRoute, "order-form", p.app, c.token);
    expect(form.body.schemes).toEqual([{ sku_id: b1.id, product: b1.name, every: 12, free: 1, ends_on: "2099-01-01" }]);
    const home = await call(homeRoute, "home", p.app, c.token);
    expect(home.body.schemes).toHaveLength(1);
    expect(home.text).not.toMatch(/"85|rate|price|₹/i);
    const sent = await call(ordersRoute, "orders", p.app, c.token, { request_key: key(), lines: [{ sku_id: b1.id, quantity: 25 }], wanted_date: day(p.app), wanted_half: "any" });
    expect(sent.status).toBe(201);
    expect(sent.body.lines).toEqual([expect.objectContaining({ product: b1.name, qty: 25, free: 2 })]);
    expect(sent.text).not.toMatch(/"85|rate|price|amount|total/i);
    await settle();
    const [o] = (await asOwner(`select id from order_capture.orders where tenant_id = $1 order by ref_no desc limit 1`, [p.tenantId])).rows as { id: string }[];
    const d = await getOrder(p.owner, o!.id);
    expect(d.lines.filter((l) => l.free)).toEqual([expect.objectContaining({ quantity: 2, total: "0.00" })]);
    // staff orders are not touched by a scheme
    const staff = await createOrder(p.desk, OrderInput.parse({ request_key: key(), customer: { phone: (await shop(p)).phone }, lines: [{ sku_id: b1.id, quantity: 24, rate: "85" }] }));
    expect(staff.lines.some((l) => l.free)).toBe(false);
    // a shop of another kind doesn't get the shops' scheme; an existing shop's profile fills an empty type
    const h = await shop(p);
    await call(profilePost, "profile", p.app, h.token, { business_type: "hotel", shop_name: "Hotel Sai", contact_name: "Ramesh", place: "Bijepur" });
    expect((await call(formRoute, "order-form", p.app, h.token)).body.schemes).toEqual([]);
    expect((await call(profileGet, "profile", p.app, h.token)).body).toMatchObject({ business_type: "hotel", type_locked: true });
    expect((await call(homeRoute, "home", p.app, h.token)).body.scheme_ask).toBe(false);
    const e = await shop(p, "elite");
    await call(typeRoute, "profile/type", p.app, e.token, { business_type: "shop" });
    expect((await call(homeRoute, "home", p.app, e.token)).body.scheme_ask).toBe(false);
    expect((await call(formRoute, "order-form", p.app, e.token)).body.schemes).toEqual([]);
    const eo = await call(ordersRoute, "orders", p.app, e.token, { request_key: key(), lines: [{ sku_id: b1.id, quantity: 24 }], wanted_date: day(p.app), wanted_half: "any" });
    expect(eo.body.lines[0].free).toBe(0);
  });
});

describe("damaged-box requests (Elite)", () => {
  it("report from a delivery with a photo; checks; Standard refused; staff see it; nothing leaks", async () => {
    const p = await appPlant();
    const e = await shop(p, "elite");
    const o = await delivered(p, e);
    const list = await call(deliveriesRoute, "deliveries", p.app, e.token);
    const dl = list.body.deliveries[0];
    expect(dl).toMatchObject({ ref: o.ref, can_report: true, returns: [] });
    expect(dl.lines[0].sku_id).toBe(b1.id);
    expect((await call(returnsRoute, "returns", p.app, e.token, { order: o.ref, sku_id: b1.id, boxes: 25, reason: "leaking" })).status).toBe(400);
    expect((await call(returnsRoute, "returns", p.app, e.token, { order: o.ref, sku_id: b500.id, boxes: 1, reason: "leaking" })).status).toBe(404);
    const r = await call(returnsRoute, "returns", p.app, e.token, { order: o.ref, sku_id: b1.id, boxes: 2, reason: "leaking", note: "two cases wet" });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ id: expect.any(String), ref: "R-0001", product: expect.stringContaining(b1.name), boxes: 2, order: o.ref });
    expect((await call(returnsRoute, "returns", p.app, e.token, { order: o.ref, sku_id: b1.id, boxes: 1, reason: "broken" })).body.error.code).toBe("already_sent");
    const ph = await call(photoRoute, `returns/${r.body.id}/photos`, p.app, e.token, undefined, JPEG);
    expect(ph.status).toBe(201);
    expect((await call(photoRoute, `returns/${r.body.id}/photos`, p.app, e.token, undefined, Buffer.from("%PDF-1.4 hello"))).status).toBe(415);
    // another shop can't add to it
    const other = await shop(p, "elite");
    expect((await call(photoRoute, `returns/${r.body.id}/photos`, p.app, other.token, undefined, JPEG)).status).toBe(404);
    // Standard shops can't report
    const st = await shop(p);
    const so = await delivered(p, st);
    expect((await call(returnsRoute, "returns", p.app, st.token, { order: so.ref, sku_id: b1.id, boxes: 1, reason: "leaking" })).status).toBe(403);
    await settle();
    const rows = await listReturns(p.desk);
    expect(rows[0]).toMatchObject({ ref: "R-0001", boxes: 2, state: "waiting", reason: "Leaking", note: "two cases wet" });
    expect(rows[0]!.photos).toHaveLength(1);
    expect(await waitingReturns(p.owner)).toBe(1);
    expect(platform.notifications.some((x) => x.body.kind === "order_capture.return_request")).toBe(true);
    const back = await call(deliveriesRoute, "deliveries", p.app, e.token);
    expect(back.body.deliveries[0].returns).toEqual([{ ref: "R-0001", sku_id: b1.id, product: expect.stringContaining(b1.name), boxes: 2, state: "waiting", text: null }]);
  });

  it("too late after 7 days", async () => {
    const p = await appPlant();
    const e = await shop(p, "elite");
    const o = await delivered(p, e);
    await asOwner(`update order_capture.orders set delivered_at = now() - interval '8 days' where id = $1`, [o.id]);
    expect((await call(returnsRoute, "returns", p.app, e.token, { order: o.ref, sku_id: b1.id, boxes: 1, reason: "seal" })).body.error.code).toBe("too_late");
    expect((await call(deliveriesRoute, "deliveries", p.app, e.token)).body.deliveries[0].can_report).toBe(false);
  });

  it("replace adds free boxes to the pending order at once, or to the next order; turn down tells the shop why", async () => {
    const p = await appPlant();
    const e = await shop(p, "elite");
    const o = await delivered(p, e);
    const r = await call(returnsRoute, "returns", p.app, e.token, { order: o.ref, sku_id: b1.id, boxes: 3, reason: "broken" });
    await expect(decideReturn(p.staff, r.body.id, { kind: "replace", boxes: 3 })).rejects.toMatchObject({ status: 403 });
    // no pending order: waits for the next one
    const d = await decideReturn(p.desk, r.body.id, { kind: "replace", boxes: 2 });
    expect(d).toMatchObject({ kind: "replace", boxes: 2, added_to: null });
    await expect(decideReturn(p.owner, r.body.id, { kind: "decline", reason: "no" + "pe" })).rejects.toMatchObject({ status: 409 });
    const next = await createOrder(p.desk, OrderInput.parse({ request_key: key(), customer: { phone: e.phone }, lines: [{ sku_id: b1.id, quantity: 10, rate: "85" }] }));
    expect(next.lines.find((l) => l.free)).toMatchObject({ sku_id: b1.id, quantity: 2 });
    expect((await listReturns(p.owner))[0]).toMatchObject({ state: "replaced", replaced_on: { ref: next.ref } });
    // a second delivery, reported while an order is pending: added to it now (a new version)
    await deliverOrder(p.desk, next.id, DeliverInput.parse({ expected: { status: "pending", version: 1 } }));
    const r2 = await call(returnsRoute, "returns", p.app, e.token, { order: next.ref, sku_id: b1.id, boxes: 1, reason: "dirty" });
    const third = await createOrder(p.desk, OrderInput.parse({ request_key: key(), customer: { phone: e.phone }, lines: [{ sku_id: b500.id, quantity: 5, rate: "130" }] }));
    const d2 = await decideReturn(p.owner, r2.body.id, { kind: "replace", boxes: 1 });
    expect(d2.added_to).toBe(third.ref);
    const now = await getOrder(p.owner, third.id);
    expect(now.version).toBe(2);
    expect(now.lines.find((l) => l.free)).toMatchObject({ sku_id: b1.id, quantity: 1, total: "0.00" });
    // turn down
    await deliverOrder(p.desk, third.id, DeliverInput.parse({ expected: { status: "pending", version: 2 } }));
    const r3 = await call(returnsRoute, "returns", p.app, e.token, { order: third.ref, sku_id: b500.id, boxes: 1, reason: "other" });
    await decideReturn(p.owner, r3.body.id, { kind: "decline", reason: "Photo shows no damage" });
    await settle();
    const list = await call(deliveriesRoute, "deliveries", p.app, e.token);
    const mine = list.body.deliveries.find((x: { ref: string }) => x.ref === third.ref);
    expect(mine.returns[0]).toMatchObject({ state: "declined", text: "Photo shows no damage" });
    expect(list.text).not.toMatch(/Sujata|Atharv/);
    const words = (await recentChanges(p.owner)).map((c) => c.text);
    expect(words.some((t) => t.includes("turned down: Photo shows no damage"))).toBe(true);
  });

  it("another plant never sees them", async () => {
    const a = await appPlant();
    const b = await appPlant();
    const e = await shop(a, "elite");
    const o = await delivered(a, e);
    await call(returnsRoute, "returns", a.app, e.token, { order: o.ref, sku_id: b1.id, boxes: 1, reason: "seal" });
    expect(await listReturns(b.owner)).toEqual([]);
  });
});

describe("new shops (one login screen)", () => {
  async function login(app: string, phone: string) {
    const s = await call(startRoute, "login/start", app, undefined, { phone });
    await settle();
    const code = codes.find((c) => c.to.endsWith(phone))?.code;
    return { start: s, code, verify: code ? await call(verifyRoute, "login/verify", app, undefined, { phone, code }) : null };
  }

  it("off by default: a number that is no customer gets nothing (same answer)", async () => {
    const p = await appPlant();
    const r = await login(p.app, "9876500001");
    expect(r.start.status).toBe(200);
    expect(r.code).toBeUndefined();
  });

  it("on: code → a customer at once, logged in as Standard; profile fills it; first delivery waits for the call", async () => {
    const p = await appPlant({ new_shops: true });
    const r = await login(p.app, "9876500002");
    expect(r.verify!.status).toBe(200);
    expect(r.verify!.body).toMatchObject({ token: expect.stringMatching(/^dpt_/), new_shop: true, shop: { name: "New shop 98765 00002" } });
    await settle();
    expect(platform.notifications.some((x) => x.body.kind === "order_capture.app_signup")).toBe(true);
    const token = r.verify!.body.token as string;
    const empty = await call(profileGet, "profile", p.app, token);
    expect(empty.body).toEqual({ business_type: null, shop_name: "", contact_name: "", place: "", landmark: "", saved: false, type_locked: false });
    expect((await call(homeRoute, "home", p.app, token)).body).toMatchObject({ tier: "standard", new_shop: true });
    expect((await call(profilePost, "profile", p.app, token, { business_type: "hotel", shop_name: "Hotel Sai Palace", contact_name: "Ramesh Sahu", place: "Barpali", landmark: "Near bus stand" })).status).toBe(200);
    const [cid] = (await asOwner(`select id from order_capture.customers where tenant_id = $1 and phone = '9876500002'`, [p.tenantId])).rows as { id: string }[];
    const c = await getCustomer(p.owner, cid!.id);
    expect(c).toMatchObject({ name: "Hotel Sai Palace", place: "Barpali" });
    // an order from the app is saved, but Mark delivered waits for the call
    const o = await call(ordersRoute, "orders", p.app, token, { request_key: key(), lines: [{ sku_id: b1.id, quantity: 5 }], wanted_date: day(p.app), wanted_half: "any" });
    expect(o.status).toBe(201);
    const [row] = (await asOwner(`select id from order_capture.orders where tenant_id = $1 and customer_id = $2`, [p.tenantId, cid!.id])).rows as { id: string }[];
    await expect(deliverOrder(p.desk, row!.id, DeliverInput.parse({ expected: { status: "pending", version: 1 } }))).rejects.toMatchObject({ status: 409 });
    await expect(checkSignup(p.staff, cid!.id, { kind: "accepted" })).rejects.toMatchObject({ status: 403 });
    await checkSignup(p.desk, cid!.id, { kind: "accepted" });
    await expect(checkSignup(p.owner, cid!.id, { kind: "accepted" })).rejects.toMatchObject({ status: 409 });
    await deliverOrder(p.desk, row!.id, DeliverInput.parse({ expected: { status: "pending", version: 1 } }));
    const v = await signupView(p.owner, cid!.id);
    expect(v).toMatchObject({ profile: { business: "Hotel", contact_name: "Ramesh Sahu", landmark: "Near bus stand" }, check: { kind: "accepted", by: "Atharv" } });
    // after the call, a new profile save is kept but no longer changes the customer
    await call(profilePost, "profile", p.app, token, { business_type: "hotel", shop_name: "Something Else", contact_name: "Ramesh", place: "Bargarh" });
    expect((await getCustomer(p.owner, cid!.id)).name).toBe("Hotel Sai Palace");
    // and the same number logs in as itself next time
    const again = await login(p.app, "9876500002");
    expect(again.verify!.body.new_shop).toBeUndefined();
  });

  it("not a real shop: switched off, logged out, pending orders cancelled", async () => {
    const p = await appPlant({ new_shops: true });
    const r = await login(p.app, "9876500003");
    const token = r.verify!.body.token as string;
    await call(ordersRoute, "orders", p.app, token, { request_key: key(), lines: [{ sku_id: b1.id, quantity: 5 }], wanted_date: day(p.app), wanted_half: "any" });
    const [cid] = (await asOwner(`select id from order_capture.customers where tenant_id = $1 and phone = '9876500003'`, [p.tenantId])).rows as { id: string }[];
    const done = await checkSignup(p.owner, cid!.id, { kind: "rejected", reason: "Wrong number, nobody knows them" });
    expect(done.cancelled).toHaveLength(1);
    expect((await call(homeRoute, "home", p.app, token)).status).toBe(401);
    expect((await getCustomer(p.owner, cid!.id)).active).toBe(false);
    // switched off = no code any more either
    codes.length = 0;
    expect((await login(p.app, "9876500003")).code).toBeUndefined();
  });

  it("the day's cap and existing customers", async () => {
    const p = await appPlant({ new_shops: true, new_shops_per_day: 1 });
    expect((await login(p.app, "9876500004")).code).toBeDefined();
    expect((await login(p.app, "9876500005")).code).toBeUndefined();
    // a switched-off existing customer never becomes a new shop
    const q = await appPlant({ new_shops: true });
    const old = await createCustomer(q.owner, { name: "Old shop", phone: "9876500006", place: "Bijepur" });
    await setDrop(q.owner, old.customer.id, SetDropInput.parse({ enabled: false }));
    expect((await login(q.app, "9876500006")).code).toBeUndefined();
  });
});
