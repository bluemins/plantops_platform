// WhatsApp leads in Sales (owner, 2026-12-09; docs/WHATSAPP_LEADS_PHASE_PLAN.md): the status rule (made / matched within
// 7 days / cancelled / not interested / opened again), the bot's lead address (key, plant from the key only, same id =
// same lead, phone check, still on with ordering off, one bell without the phone number), who may see and work leads,
// plant isolation, the staff actions' rules, and Make order linking the order to the lead.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@plantops/module-kit/http";
import { leadState } from "@/lib/leads";
import { hashBotKey } from "@/server/bot";
import { addLeadEvent, customerListLeads, LeadEventInput, leadLetter, leadPage, leadPrefill, leadsTab } from "@/server/leads";
import { createOrder, formProducts, OrderInput } from "@/server/orders";
import { SKUS, startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, auditRows, ocUser, plant, refused } from "./helpers";

const pending: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void pending.push(Promise.resolve().then(fn)) }));
const settle = async () => {
  await Promise.all(pending.splice(0));
};
const { POST: leadsRoute } = await import("@/app/api/bot/v1/leads/route");

let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
});
afterAll(() => platform.close());
beforeEach(() => {
  platform.skus = SKUS;
  platform.notifications.length = 0;
  resetRateLimits();
});
afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.ORDER_BOT_KEYS;
  delete process.env.ORDER_BOT_ORDERS;
});

const [b1l] = SKUS as [(typeof SKUS)[0]];
const H = 3_600_000;

describe("lead status rule", () => {
  const chat = new Date("2026-12-09T15:44:00Z");
  const at = (h: number) => new Date(chat.getTime() + h * H);
  it("an order made from the lead wins; a cancelled one doesn't count", () => {
    const made = leadState(chat, [{ kind: "order", at: at(1), order: { id: "o1", ref: "O-0301", cancelled: false } }], []);
    expect(made).toMatchObject({ status: "order", order: { ref: "O-0301", how: "made" } });
    const cancelled = leadState(chat, [{ kind: "order", at: at(1), order: { id: "o1", ref: "O-0301", cancelled: true } }], []);
    expect(cancelled.status).toBe("waiting");
  });
  it("an order for that phone within 7 days counts (typed by hand); after 7 days, before the chat or cancelled doesn't", () => {
    const o = (h: number, cancelled = false) => ({ id: `o${h}`, ref: `O-${h}`, at: at(h), cancelled });
    expect(leadState(chat, [], [o(5)])).toMatchObject({ status: "order", order: { how: "matched", ref: "O-5" } });
    expect(leadState(chat, [], [o(7 * 24)]).status).toBe("order");
    expect(leadState(chat, [], [o(7 * 24 + 1)]).status).toBe("waiting");
    expect(leadState(chat, [], [o(-1)]).status).toBe("waiting");
    expect(leadState(chat, [], [o(2, true)]).status).toBe("waiting");
  });
  it("the newest Not interested / Open again decides; an order later still wins", () => {
    const not = { kind: "not_interested" as const, at: at(1) };
    expect(leadState(chat, [not], []).status).toBe("not_interested");
    expect(leadState(chat, [not, { kind: "reopen", at: at(2) }], []).status).toBe("waiting");
    expect(leadState(chat, [not], [{ id: "o", ref: "O-9", at: at(30), cancelled: false }]).status).toBe("order");
  });
});

const newKey = () => `ocb_${randomBytes(32).toString("base64url")}`;
function botPlant() {
  const p = plant();
  const key = newKey();
  const entry = { id: randomUUID(), tenant_id: p.tenantId, sha256: hashBotKey(key), label: "Test bot", products: ["B1L", "B500"] };
  process.env.ORDER_BOT_KEYS = JSON.stringify([entry]);
  return { ...p, key, entry };
}
const send = (key: string | undefined, body: unknown) =>
  leadsRoute(new Request("http://localhost:3005/api/bot/v1/leads", { method: "POST", headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) }));
const LEAD = (over: Record<string, unknown> = {}) => ({
  lead_key: `ORD-20261209-${randomBytes(3).toString("hex")}`,
  phone: "+91 98610 22417",
  name: "Manish",
  address: "Bijepur, near the bus stand",
  lines: [{ code: "B1L", label: "1L Box (12 pcs)", quantity: 4 }],
  reason: "new_number",
  ...over,
});
const STAFF = randomUUID();
async function customer(tenantId: string, phone: string, active = true) {
  const r = await asApp(tenantId, `insert into order_capture.customers (tenant_id, name, phone_typed, phone, place, active, created_by, created_by_name)
     values ('${tenantId}', 'Rocky', '${phone}', '${phone}', 'Bijepur', ${active}, '${STAFF}', 'Atharv') returning id`);
  return (r.rows[0] as { id: string }).id;
}

describe("the bot sends a lead", () => {
  it("no key 401; a lead 201 (L-0001); the same id again 200, nothing new, one bell without the phone number", async () => {
    const p = botPlant();
    expect((await send(undefined, LEAD())).status).toBe(401);
    const body = LEAD();
    const first = await send(p.key, body);
    expect(first.status).toBe(201);
    expect(await first.json()).toEqual({ created: true, lead: { ref: "L-0001" } });
    const again = await send(p.key, body);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ created: false, lead: { ref: "L-0001" } });
    await settle();
    expect(platform.notifications).toHaveLength(1);
    const n = platform.notifications[0]!.body;
    expect(n).toMatchObject({ kind: "order_capture.lead", title: "WhatsApp lead: Manish (Bijepur, near the bus stand)", level: "push" });
    expect(JSON.stringify(n)).not.toMatch(/98610|22417/);
    expect(n.body).toBe("L-0001: 4 × 1L Box (12 pcs). New number: not a customer. Please call them.");
    expect((await auditRows(p.tenantId)).map((r) => r.action)).toEqual(["bot.lead", "bot.lead_repeat"]);
  });

  it("a bad phone 400; bad lines 400; still saved while WhatsApp ordering is off", async () => {
    const p = botPlant();
    expect((await send(p.key, LEAD({ phone: "12345" }))).status).toBe(400);
    expect((await send(p.key, LEAD({ lines: [] }))).status).toBe(400);
    expect((await send(p.key, LEAD({ reason: "made_up" }))).status).toBe(400);
    process.env.ORDER_BOT_ORDERS = "off";
    expect((await send(p.key, LEAD({ reason: "ordering_off" }))).status).toBe(201);
  });

  it("the plant comes from the key: plant B's people never see it", async () => {
    const p = botPlant();
    await send(p.key, LEAD());
    const b = plant();
    expect((await leadsTab(b.owner, "all")).cards).toEqual([]);
    const id = (await leadsTab(p.owner, "all")).cards[0]!.id;
    expect((await refused(() => leadPage(b.owner, id))).status).toBe(404);
  });
});

describe("who sees and works leads", () => {
  it("owner, Order desk, Marketing staff work them; support reads; plant staff, store keepers, Accounts, Delivery staff don't see them", async () => {
    const p = botPlant();
    await send(p.key, LEAD());
    const id = (await leadsTab(p.owner, "all")).cards[0]!.id;
    const marketing = ocUser(p.tenantId, ["marketing_staff"], "Mona");
    for (const u of [p.owner, p.desk, marketing, p.support]) expect((await leadsTab(u)).counts.waiting).toBe(1);
    for (const u of [p.staff, p.keeper, ocUser(p.tenantId, ["accounts"]), ocUser(p.tenantId, ["delivery_staff"])]) expect((await refused(() => leadsTab(u))).status).toBe(403);
    expect((await refused(() => addLeadEvent(p.support, id, LeadEventInput.parse({ kind: "note", text: "hi" })))).status).toBe(403);
    const page = await addLeadEvent(marketing, id, LeadEventInput.parse({ kind: "note", text: "called, no answer" }));
    expect(page.history.at(-1)!.text).toBe("Note by Mona: called, no answer");
    // Make order is New order: Marketing staff can't enter orders
    expect((await refused(() => formProducts(marketing))).status).toBe(403);
  });

  it("Not interested needs a reason (Other needs words); only once; Open again only after it", async () => {
    const p = botPlant();
    await send(p.key, LEAD());
    const id = (await leadsTab(p.owner, "all")).cards[0]!.id;
    const ev = (b: Record<string, unknown>) => addLeadEvent(p.desk, id, LeadEventInput.parse(b));
    expect((await refused(() => ev({ kind: "not_interested" }))).status).toBe(400);
    expect((await refused(() => ev({ kind: "not_interested", reason: "other" }))).status).toBe(400);
    expect((await refused(() => ev({ kind: "reopen" }))).status).toBe(409);
    const page = await ev({ kind: "not_interested", reason: "price" });
    expect(page.card.state).toMatchObject({ status: "not_interested", not_reason: "Price too high" });
    expect((await refused(() => ev({ kind: "not_interested", reason: "area" }))).status).toBe(409);
    expect((await ev({ kind: "reopen" })).card.state.status).toBe("waiting");
    expect((await leadsTab(p.owner)).summary).toMatchObject({ total: 1, waiting: 1, not_interested: 0 });
  });
});

describe("Make order", () => {
  it("New order is filled in from the lead; saving links it: Became O-0001 (made), counted in the month", async () => {
    const p = botPlant();
    await send(p.key, LEAD({ lines: [{ code: "B1L", label: "1L Box (12 pcs)", quantity: 4 }, { code: "PV_OLD", label: "5L can", quantity: 1 }] }));
    const id = (await leadsTab(p.owner, "all")).cards[0]!.id;
    const products = await formProducts(p.desk);
    const codes = new Map(SKUS.filter((s) => s.sku_code).map((s) => [s.sku_code!, s.id]));
    const pre = await leadPrefill(p.desk, id, products, codes);
    expect(pre).toMatchObject({ ref: "L-0001", phone: "9861022417", name: "Manish", place: "Bijepur", lines: [{ sku_id: b1l.id, quantity: 4 }], skipped: ["1 × 5L can"] });
    expect(pre!.note).toBe("WhatsApp lead L-0001. Deliver to: Bijepur, near the bus stand");
    const order = await createOrder(
      p.desk,
      OrderInput.parse({ request_key: `lead-test-${Date.now()}`, customer: { phone: pre!.phone, name: pre!.name, place: pre!.place }, lines: [{ sku_id: b1l.id, quantity: 4, rate: "85" }], note: pre!.note, lead_id: id }),
    );
    const tab = await leadsTab(p.owner, "order");
    expect(tab.cards.map((c) => c.state.order)).toEqual([expect.objectContaining({ ref: order.ref, how: "made" })]);
    expect(tab.summary).toMatchObject({ total: 1, order: 1, percent: 100 });
    expect((await auditRows(p.tenantId)).map((r) => r.action)).toContain("lead.order");
  });

  it("a hand-typed order for a switched-off customer's phone, after switching on, counts as matched", async () => {
    const p = botPlant();
    const c = await customer(p.tenantId, "9861022417", false);
    await send(p.key, LEAD({ reason: "switched_off", name: null, address: null }));
    const page = await leadPage(p.owner, (await leadsTab(p.owner, "all")).cards[0]!.id);
    expect(page.card.customer).toMatchObject({ id: c, active: false });
    await asApp(p.tenantId, `update order_capture.customers set active = true where id = '${c}'`);
    await createOrder(p.desk, OrderInput.parse({ request_key: `typed-${Date.now()}`, customer: { phone: "9861022417" }, lines: [{ sku_id: b1l.id, quantity: 2, rate: "85" }] }));
    expect((await leadsTab(p.owner)).counts).toMatchObject({ waiting: 0, order: 1 });
  });

  it("customer list (L8): a new number's waiting lead is shown, not made a customer; its first order makes it one", async () => {
    const p = botPlant();
    await send(p.key, LEAD());
    await send(p.key, LEAD()); // same phone again: one row, the newest
    const off = await customer(p.tenantId, "9861099999", false);
    await send(p.key, LEAD({ phone: "9861099999", reason: "switched_off", name: "Rocky" }));
    const shown = (await customerListLeads(p.desk))!;
    expect(shown.leads).toEqual([expect.objectContaining({ ref: "L-0002", name: "Manish", place: "Bijepur", phone: "9861022417", boxes: "4 × 1L Box (12 pcs)" })]);
    expect(shown.byCustomer).toEqual({ [off]: expect.objectContaining({ ref: "L-0003" }) });
    // not a customer: nothing added to the list
    expect((await asApp(p.tenantId, "select count(*)::int as n from order_capture.customers")).rows[0]).toEqual({ n: 1 });
    // search by name, place or phone digits; letters
    expect((await customerListLeads(p.desk, { q: "bijep" }))!.leads).toHaveLength(1);
    expect((await customerListLeads(p.desk, { q: "22417" }))!.leads).toHaveLength(1);
    expect((await customerListLeads(p.desk, { q: "ravi" }))!.leads).toHaveLength(0);
    expect((await customerListLeads(p.desk, { letter: "M" }))!.leads).toHaveLength(1);
    expect((await customerListLeads(p.desk, { letter: "R" }))!.leads).toHaveLength(0);
    expect(leadLetter("9 shop")).toBe("#");
    // Accounts and plant staff see the customer list but not leads
    expect(await customerListLeads(ocUser(p.tenantId, ["accounts"]))).toBeNull();
    expect(await customerListLeads(p.staff)).toBeNull();
    // Not interested: gone from the list
    const id = shown.leads[0]!.id;
    await addLeadEvent(p.desk, id, LeadEventInput.parse({ kind: "not_interested", reason: "area" }));
    expect((await customerListLeads(p.desk))!.leads.map((l) => l.ref)).toEqual(["L-0001"]);
    // the first order makes the customer and the lead leaves the list
    await createOrder(p.desk, OrderInput.parse({ request_key: `l8-${Date.now()}`, customer: { phone: "9861022417", name: "Manish", place: "Bijepur" }, lines: [{ sku_id: b1l.id, quantity: 4, rate: "85" }] }));
    expect((await customerListLeads(p.desk))!.leads).toEqual([]);
    expect((await asApp(p.tenantId, "select count(*)::int as n from order_capture.customers")).rows[0]).toEqual({ n: 2 });
  });

  it("a lead id of another plant can't be linked; the order isn't saved", async () => {
    const a = botPlant();
    await send(a.key, LEAD());
    const id = (await leadsTab(a.owner, "all")).cards[0]!.id;
    const b = plant();
    const r = await refused(() => createOrder(b.desk, OrderInput.parse({ request_key: `x-${Date.now()}`, customer: { phone: "9000000001", name: "Ravi", place: "Sohela" }, lines: [{ sku_id: b1l.id, quantity: 1, rate: "85" }], lead_id: id })));
    expect(r.status).toBe(404);
    expect((await asApp(b.tenantId, "select count(*)::int as n from order_capture.orders")).rows[0]).toEqual({ n: 0 });
  });
});
