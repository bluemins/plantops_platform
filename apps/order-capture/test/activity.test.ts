// The owner's Activity log, Sales' part (docs/ACTIVITY_LOG_PHASE_PLAN.md): only the platform's "activity" ticket opens the
// endpoint; audit rows and order history in the chosen India dates, in Recent changes' words; cancels flagged with their
// reason; the bot's reads left out; another plant's rows never.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as activityRoute } from "@/app/api/plantops/activity/route";
import { salesActivity } from "@/server/activity";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, plant } from "./helpers";

const a = plant();
const b = plant();
const who = randomUUID();
let order = "";
let customer = "";
let payment = "";

let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
  const one = async (t: string, sql: string) => ((await asApp(t, sql)).rows[0] as { id: string }).id;
  customer = await one(a.tenantId, `insert into order_capture.customers (tenant_id, name, phone_typed, phone, place, created_by, created_by_name)
    values ('${a.tenantId}', 'Sahu Stores', '9876500001', '9876500001', 'Barpali', '${who}', 'Atharv') returning id`);
  order = await one(a.tenantId, `insert into order_capture.orders (tenant_id, ref_no, request_key, customer_id, customer_name, customer_phone, customer_place, total, entered_by, entered_by_name)
    values ('${a.tenantId}', 12, 'k-${randomUUID()}', '${customer}', 'Sahu Stores', '9876500001', 'Barpali', 510, '${who}', 'Atharv') returning id`);
  await asApp(a.tenantId, `insert into order_capture.order_events (tenant_id, order_id, kind, version, text, created_by, created_by_name, created_at) values
    ('${a.tenantId}', '${order}', 'created', 1, null, '${who}', 'Atharv', '2026-12-15T04:00:00Z'),
    ('${a.tenantId}', '${order}', 'cancelled', 1, 'customer said no', '${who}', 'Atharv', '2026-12-15T05:00:00Z')`);
  payment = randomUUID();
  await asApp(a.tenantId, `insert into order_capture.audit_log (tenant_id, actor, action, target, details, at) values
    ('${a.tenantId}', 'user:${who}', 'payment.cancel', '${payment}', '{"by":"Bindu","number":"P-0344","customer":"Maa Tarini","amount":"1200.00","reason":"wrong customer"}', '2026-12-16T05:30:00Z'),
    ('${a.tenantId}', 'user:${who}', 'customer.add', '${customer}', '{"by":"Atharv","name":"Sahu Stores","place":"Barpali","phone":"9876500001"}', '2026-12-15T03:00:00Z'),
    ('${a.tenantId}', 'bot:key', 'bot.context', null, '{}', '2026-12-15T03:00:00Z'),
    ('${a.tenantId}', 'user:${who}', 'customer.add', '${customer}', '{"by":"Atharv","name":"Old"}', '2026-12-10T03:00:00Z')`);
  await asApp(b.tenantId, `insert into order_capture.audit_log (tenant_id, actor, action, details, at) values ('${b.tenantId}', 'user:${who}', 'payment.cancel', '{"by":"Other plant"}', '2026-12-15T05:30:00Z')`);
});
afterAll(() => platform.close());

const ask = (token: string | null, q = "from=2026-12-15&to=2026-12-16") =>
  activityRoute(new Request(`http://localhost:3005/api/plantops/activity?${q}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }));
const ticket = (view = "activity", aud: "order_capture" | "floor_stock" = "order_capture", tenant = a.tenantId) => platform.sign({ purpose: "summary", tenant_id: tenant, view }, aud, "60s");

describe("Sales activity endpoint", () => {
  it("only the platform's activity ticket opens it", async () => {
    expect((await ask(null)).status).toBe(401);
    expect((await ask(await platform.summaryToken("order_capture", a.tenantId))).status).toBe(401);
    expect((await ask(await ticket("setup"))).status).toBe(401);
    expect((await ask(await ticket("activity", "floor_stock"))).status).toBe(401);
    expect((await ask(await ticket())).status).toBe(200);
  });

  it("bad dates and more than 31 days are refused", async () => {
    const t = await ticket();
    expect((await ask(t, "from=2026-12-16&to=2026-12-15")).status).toBe(400);
    expect((await ask(t, "from=2026-11-01&to=2026-12-16")).status).toBe(400);
    expect((await ask(t, "from=2026-02-30&to=2026-03-01")).status).toBe(400);
    expect((await ask(t, "from=2026-11-16&to=2026-12-16")).status).toBe(200);
  });

  it("audit rows and order history in the dates, newest first, in plain words; the bot's reads and other days left out", async () => {
    const res = await ask(await ticket());
    const body = (await res.json()) as { entries: { text: string; flag: boolean; reason: string | null; by: string; link: string | null; user_id: string | null }[]; more: boolean };
    expect(body.more).toBe(false);
    const texts = body.entries.map((e) => e.text);
    expect(texts).toHaveLength(4);
    expect(texts[0]).toContain("P-0344");
    expect(texts.some((t) => t.startsWith("New order O-0012 for Sahu Stores, Barpali"))).toBe(true);
    expect(texts.some((t) => t.startsWith("Cancelled order O-0012"))).toBe(true);
    expect(texts.join(" ")).not.toContain("Old");
    const cancel = body.entries[0]!;
    expect(cancel).toMatchObject({ flag: true, reason: "wrong customer", by: "Bindu", user_id: who });
    const added = body.entries.find((e) => e.text.startsWith("Added customer"))!;
    expect(added).toMatchObject({ flag: false, link: `/customers/${customer}` });
    expect(body.entries.find((e) => e.text.startsWith("New order"))!.link).toBe(`/o/${order}`);
    expect(body.entries.find((e) => e.text.startsWith("Cancelled order"))!).toMatchObject({ flag: true, reason: "customer said no" });
  });

  it("another plant's rows never show", async () => {
    const mine = await salesActivity(b.tenantId, new Date("2026-12-14T18:30:00Z"), new Date("2026-12-16T18:30:00Z"));
    expect(mine.map((e) => e.by)).toEqual(["Other plant"]);
  });
});
