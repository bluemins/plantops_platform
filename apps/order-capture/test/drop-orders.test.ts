// Bluemins Connect 0.7 (docs/CONNECT_VERSION_PLAN.md "Owner's new list"): orders from the app (Standard and Elite),
// the delivery day the shop asks for, one pending order per shop, the staff screens' Connect tag / wanted day / CSV,
// the staff alert, and the Elite-only Certificates list. Nothing with a rate or amount reaches the app.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const pending: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void pending.push(Promise.resolve().then(fn)) }));
import type { TenantSku } from "@plantops/types";
import { resetRateLimits } from "@plantops/module-kit/http";
import { GET as certificatesRoute } from "@/app/api/app/v1/certificates/route";
import { GET as formRoute } from "@/app/api/app/v1/order-form/route";
import { POST as ordersRoute } from "@/app/api/app/v1/orders/route";
import { wantedText } from "@/lib/wanted";
import { createCustomer } from "@/server/customers";
import { certificates, clearCertificateCache, toCertificates } from "@/server/drop/certificates";
import { dropApp } from "@/server/drop/config";
import { tokenHash } from "@/server/drop/login";
import { setDrop, SetDropInput } from "@/server/drop/manage";
import { appOrderNotification, deliveryDays } from "@/server/drop/orders";
import type { AppSession } from "@/server/drop/session";
import { exportCsv, listOrders } from "@/server/list";
import { saveRates } from "@/server/rates";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asOwner, plant } from "./helpers";

const sku = (name: string, ml: number) => ({ id: randomUUID(), name, sku_code: null, volume_ml: ml, units_per_pack: 12, pack_type: "case", status: "active" }) as TenantSku;
const b1 = sku("Bluemins 1L Water Bottle", 1000);
const b500 = sku("Bluemins 500ml Water Bottle", 500);
const m1 = sku("Mr.Charge 1 Litre Deionised Water", 1000);

let platform: FakePlatform;
const plants: { tenantId: string; extra?: Record<string, unknown> }[] = [];
function configure() {
  process.env.DROP_APPS = JSON.stringify(Object.fromEntries(plants.map((p, i) => [`app-${i}`, { tenant_id: p.tenantId, brand: "Bluemins", ...p.extra }])));
}
beforeAll(async () => {
  platform = await startFakePlatform();
  platform.skus = [b1, b500, m1];
  process.env.PLATFORM_URL = platform.url;
  process.env.DROP_CODE_SECRET = "s".repeat(40);
});
afterAll(async () => {
  await platform.close();
  for (const k of ["DROP_APPS", "DROP_CODE_SECRET"]) delete process.env[k];
});
beforeEach(() => {
  resetRateLimits();
  clearCertificateCache();
  configure();
});

async function appPlant(extra?: Record<string, unknown>) {
  const p = plant();
  plants.push({ tenantId: p.tenantId, extra });
  configure();
  await saveRates(p.owner, {
    rates: [
      { sku_id: b1.id, unit: "box", default_rate: "85", brand: "Bluemins" },
      { sku_id: b500.id, unit: "box", default_rate: "130", brand: "Bluemins" },
      { sku_id: m1.id, unit: "box", default_rate: "70", brand: "Mr.Charge" },
    ],
  });
  return { ...p, app: `app-${plants.length - 1}` };
}

let n = 0;
async function shop(p: Awaited<ReturnType<typeof appPlant>>, tier: "standard" | "elite" = "standard") {
  const phone = `98640${String(++n).padStart(5, "0")}`;
  const c = (await createCustomer(p.owner, { name: `Shop ${n}`, phone, place: "Bijepur" })).customer;
  await setDrop(p.owner, c.id, SetDropInput.parse({ enabled: true, tier }));
  const token = `dpt_${randomBytes(32).toString("base64url")}`;
  await asOwner(`insert into order_capture.app_sessions (tenant_id, customer_id, phone, token_sha256, expires_at) values ($1, $2, $3, $4, now() + interval '90 days')`, [
    p.tenantId,
    c.id,
    phone,
    tokenHash(token),
  ]);
  return { ...c, token };
}

const headers = (app: string, token: string) => ({ "x-drop-app": app, authorization: `Bearer ${token}`, "x-forwarded-for": "10.0.0.7" });
async function get(route: (r: Request) => Promise<Response>, path: string, app: string, token: string) {
  const res = await route(new Request(`http://localhost:3005/api/app/v1/${path}`, { headers: headers(app, token) }));
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) };
}
async function send(app: string, token: string, body: unknown) {
  const res = await ordersRoute(new Request("http://localhost:3005/api/app/v1/orders", { method: "POST", headers: { ...headers(app, token), "content-type": "application/json" }, body: JSON.stringify(body) }));
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) };
}
const key = () => randomBytes(16).toString("hex");

describe("delivery days", () => {
  const app = { orderCutoff: "16:00", noDeliveryDays: [0] };
  it("from tomorrow before the cut-off, six days, Sunday left out", () => {
    // Wed 16 Dec 2026, 10:00 India time
    const days = deliveryDays(app, new Date("2026-12-16T04:30:00Z"));
    expect(days.map((d) => d.date)).toEqual(["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-21", "2026-12-22", "2026-12-23"]);
    expect(days[0]!.tomorrow).toBe(true);
  });
  it("from the day after tomorrow once past the cut-off", () => {
    // Wed 16 Dec 2026, 16:00 India time
    const days = deliveryDays(app, new Date("2026-12-16T10:30:00Z"));
    expect(days[0]).toEqual({ date: "2026-12-18", tomorrow: false });
  });
  it("the plant's own closed days and cut-off", () => {
    const days = deliveryDays({ orderCutoff: "18:30", noDeliveryDays: [0, 6] }, new Date("2026-12-16T12:00:00Z")); // 17:30
    expect(days.map((d) => d.date).slice(0, 3)).toEqual(["2026-12-17", "2026-12-18", "2026-12-21"]);
  });
  it("wanted day in words", () => {
    expect(wantedText("2026-12-19", "morning")).toBe("Sat 19 Dec, morning");
    expect(wantedText("2026-12-21", "any")).toBe("Mon 21 Dec, any time");
    expect(wantedText(null, null)).toBeNull();
  });
});

describe("ordering from the app", () => {
  it("the form: the shop's brands only, last delivery's boxes, days; no rate anywhere", async () => {
    const p = await appPlant();
    const c = await shop(p);
    const form = await get(formRoute, "order-form", p.app, c.token);
    expect(form.status).toBe(200);
    expect(form.body.products.map((x: { sku_id: string }) => x.sku_id)).toEqual([b1.id, b500.id]);
    expect(form.body.products[0]).toEqual({ sku_id: b1.id, name: b1.name, size: "1L", pack: expect.any(String), unit: "box", brand: "Bluemins" });
    expect(form.body.last).toBeNull();
    expect(form.body.pending).toBeNull();
    expect(form.body.days).toHaveLength(6);
    expect(form.text).not.toMatch(/rate|price|amount|total|₹|"85|"130/i);
  });

  it("Standard shop sends an order: saved like a staff order, tagged, with the day; same key again = same order", async () => {
    const p = await appPlant();
    const c = await shop(p);
    const day = deliveryDays(dropApp(p.app)!)[1]!.date;
    const k = key();
    const body = { request_key: k, lines: [{ sku_id: b1.id, quantity: 25 }, { sku_id: b500.id, quantity: 10 }], wanted_date: day, wanted_half: "morning", note: "back gate\ncall first" };
    const first = await send(p.app, c.token, body);
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ created: true, ref: expect.stringMatching(/^O-\d{4}$/), wanted_date: day, wanted_half: "morning", lines: [{ product: b1.name, size: "1L", unit: "box", qty: 25, free: 0 }, { product: b500.name, size: "500ml", unit: "box", qty: 10, free: 0 }] });
    expect(first.text).not.toMatch(/rate|price|amount|total|₹/i);

    const { rows } = await asOwner<{ from_app: boolean; wanted_date: string; wanted_half: string; entered_by_name: string; order_note: string; total: string }>(
      `select from_app, wanted_date::text, wanted_half, entered_by_name, order_note, total::text from order_capture.orders where tenant_id = $1`,
      [p.tenantId],
    );
    expect(rows).toEqual([{ from_app: true, wanted_date: day, wanted_half: "morning", entered_by_name: "Bluemins Connect", order_note: "back gate call first", total: "3425.00" }]);

    await Promise.all(pending.splice(0));
    const alert = platform.notifications.find((x) => x.tenantId === p.tenantId && String(x.body.title ?? "").includes("(Connect)"));
    expect(alert?.body.title).toBe(`New order ${first.body.ref} (Connect): ₹3,425`);
    expect(alert?.body.body).toContain(`Wants it ${wantedText(day, "morning")}.`);
    const again = await send(p.app, c.token, body);
    expect(again.status).toBe(200);
    expect(again.body.ref).toBe(first.body.ref);
    expect(again.body.created).toBe(false);

    // a second order while one is pending: refused, and the form shows the pending one
    const second = await send(p.app, c.token, { ...body, request_key: key() });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("order_pending");
    expect(second.body.error.message).toContain(first.body.ref);
    const form = await get(formRoute, "order-form", p.app, c.token);
    expect(form.body.pending).toEqual({ ref: first.body.ref, wanted_date: day, wanted_half: "morning", lines: [{ product: b1.name, size: "1L", unit: "box", qty: 25, free: 0 }, { product: b500.name, size: "500ml", unit: "box", qty: 10, free: 0 }] });

    // staff see it with the tag and the day; the CSV has both columns
    const list = await listOrders(p.owner);
    expect(list.orders[0]).toMatchObject({ from_app: true, wanted: wantedText(day, "morning"), entered_by: "Bluemins Connect" });
    const csv = await exportCsv(p.owner);
    expect(csv).toContain("From app,Wanted delivery");
    expect(csv).toContain(`Yes,"${wantedText(day, "morning")}"`);
  });

  it("Elite shops order the same way; the customer's own last rate is used", async () => {
    const p = await appPlant();
    const c = await shop(p, "elite");
    const day = deliveryDays(dropApp(p.app)!)[0]!.date;
    const r = await send(p.app, c.token, { request_key: key(), lines: [{ sku_id: b1.id, quantity: 3 }], wanted_date: day, wanted_half: "any" });
    expect(r.status).toBe(201);
    const { rows } = await asOwner<{ rate: string }>(`select l.rate::text from order_capture.order_lines l join order_capture.orders o on o.id = l.order_id where o.tenant_id = $1`, [p.tenantId]);
    expect(rows).toEqual([{ rate: "85.00" }]);
  });

  it("takes the order exactly as the app sends it (`qty`, apps/drop Order.tsx), and refuses a line with both words or a bad number", async () => {
    const p = await appPlant();
    const c = await shop(p);
    const day = deliveryDays(dropApp(p.app)!)[0]!.date;
    const body = (line: object) => ({ request_key: key(), lines: [{ sku_id: b1.id, ...line }], wanted_date: day, wanted_half: "any" });
    for (const line of [{ qty: 0 }, { qty: 201 }, { qty: 1.5 }, { qty: 2, quantity: 3 }, { qty: 2, rate: "1" }, {}]) expect((await send(p.app, c.token, body(line))).status).toBe(400);
    const r = await send(p.app, c.token, body({ qty: 12 }));
    expect(r.status).toBe(201);
    expect(r.body.lines).toEqual([{ product: b1.name, size: "1L", unit: "box", qty: 12, free: 0 }]);
  });

  it("refuses another brand's product, a day not offered, more than 200 boxes and unknown fields", async () => {
    const p = await appPlant();
    const c = await shop(p);
    const day = deliveryDays(dropApp(p.app)!)[0]!.date;
    const ok = { request_key: key(), lines: [{ sku_id: b1.id, quantity: 1 }], wanted_date: day, wanted_half: "morning" };
    expect((await send(p.app, c.token, { ...ok, lines: [{ sku_id: m1.id, quantity: 1 }] })).body.error.code).toBe("not_offered");
    expect((await send(p.app, c.token, { ...ok, wanted_date: "2026-01-01" })).body.error.code).toBe("not_offered");
    expect((await send(p.app, c.token, { ...ok, lines: [{ sku_id: b1.id, quantity: 201 }] })).status).toBe(400);
    expect((await send(p.app, c.token, { ...ok, rate: "1" })).status).toBe(400);
    expect((await send(p.app, c.token, { ...ok, wanted_half: "night" })).status).toBe(400);
    const { rows } = await asOwner(`select 1 from order_capture.orders where tenant_id = $1`, [p.tenantId]);
    expect(rows).toHaveLength(0);
  });

  it("another plant's app can't see or order for this shop", async () => {
    const p = await appPlant();
    const other = await appPlant();
    const c = await shop(p);
    expect((await get(formRoute, "order-form", other.app, c.token)).status).toBe(401);
  });

  it("the staff alert says Connect and the day", () => {
    const s = { app: { name: "Bluemins Connect", tenantId: randomUUID() }, sessionId: randomUUID() } as AppSession;
    const order = { id: randomUUID(), ref: "O-0412", total: "3425.00", customer: { name: "Shree Stores", place: "Bijepur", phone: "9861000001" }, lines: [{ product: "Bluemins 1L", quantity: 25, unit: "box", free: false }], note: null } as never;
    const a = appOrderNotification(s, order, { created: true, ref: "O-0412", wanted_date: "2026-12-19", wanted_half: "morning", lines: [] });
    expect(a.title).toBe("New order O-0412 (Connect): ₹3,425");
    expect(a.body).toContain("Wants it Sat 19 Dec, morning.");
    expect(a.body).toContain("by Bluemins Connect");
  });
});

describe("Elite certificates", () => {
  const answer = {
    plant: { code: "001", name: "PureVibe" },
    documents: [
      { id: "a", name: "FSSAI licence", line: null, kind: "licence", certificate_no: "123", authority: "FSSAI", issued_on: "2026-01-01", expires_on: "2027-06-30", status: "valid", file: { url: "/public/001/files/abc_DEF-1", type: "pdf", size_bytes: 10 } },
      { id: "b", name: "Water test report", line: "Tested at NABL lab", kind: "report", certificate_no: null, authority: null, issued_on: null, expires_on: "2026-01-01", status: "renewal", file: null },
      { id: "c", name: "Bad link", status: "valid", file: { url: "https://evil.example/x", type: "pdf" } },
      { name: "", status: "valid" },
    ],
  };

  it("keeps a short list of fields, absolute file links from Document Store only, no file while renewing", () => {
    expect(toCertificates("https://docs.example", answer)).toEqual([
      { name: "FSSAI licence", line: null, authority: "FSSAI", certificate_no: "123", issued_on: "2026-01-01", expires_on: "2027-06-30", status: "valid", file: { url: "https://docs.example/public/001/files/abc_DEF-1", type: "pdf" } },
      { name: "Water test report", line: "Tested at NABL lab", authority: null, certificate_no: null, issued_on: null, expires_on: "2026-01-01", status: "renewal", file: null },
      { name: "Bad link", line: null, authority: null, certificate_no: null, issued_on: null, expires_on: null, status: "valid", file: null },
    ]);
    expect(toCertificates("https://docs.example", { nope: 1 })).toEqual([]);
  });

  it("Standard shops are refused; Elite without a documents address = not set up", async () => {
    const p = await appPlant();
    const std = await shop(p);
    const elite = await shop(p, "elite");
    expect((await get(certificatesRoute, "certificates", p.app, std.token)).status).toBe(403);
    expect((await get(certificatesRoute, "certificates", p.app, elite.token)).body).toEqual({ set_up: false, documents: [] });
  });

  it("Elite: read from Document Store's public list, cached 10 minutes", async () => {
    const p = await appPlant({ documents_url: "https://docs.example/" });
    const s = { app: dropApp(p.app)!, tier: "elite", customerId: randomUUID(), sessionId: randomUUID() } as AppSession;
    platform.branding.set(p.tenantId, { code: "001" });
    let calls = 0;
    const fetcher = (async (url: string) => {
      calls++;
      expect(url).toBe("https://docs.example/public/001/documents.json");
      return Response.json(answer);
    }) as unknown as typeof fetch;
    const first = await certificates(s, 1_000, fetcher);
    expect(first.set_up).toBe(true);
    expect(first.documents).toHaveLength(3);
    await certificates(s, 1_000 + 9 * 60_000, fetcher);
    expect(calls).toBe(1);
    await certificates(s, 1_000 + 11 * 60_000, fetcher);
    expect(calls).toBe(2);
  });
});
