// Shop map SM1–SM3 (docs/SHOP_MAP_PHASE_PLAN.md): the checks before a pin is saved (same spot, far away; warn, then
// save on confirm), the customer list's location filter and counter, Locations to check, the map with By place (sales
// for the owner only), the route (products and quantities, never amounts; Delivery staff too), who may, and another
// plant sees nothing. The pure rules (distances, route order, Google Maps legs, place spellings) are tested first.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import {
  daysBetween,
  mapsLegs,
  metres,
  orderStops,
  pinWarning,
  pinsToCheck,
  placeSpellings,
  recency,
  routeMetres,
  STOPS_PER_LINK,
  type OtherPin,
} from "@/lib/shop-map";
import { saveLocation } from "@/server/customer-details";
import { listCustomers } from "@/server/customers";
import { locationsToCheck, routeOrders, shopMap } from "@/server/shop-map";
import { asApp, ocUser, plant, refused, seedPlant } from "./helpers";

// ---------- the pure rules ----------

const BARPALI = { lat: 21.191393, lng: 83.58721 };
const pin = (name: string, lat: number, lng: number, byUser = "u1", minsAgo = 3): OtherPin => ({ customerId: name, name, lat, lng, byUser, at: new Date(Date.parse("2026-12-02T10:00:00Z") - minsAgo * 60_000) });
const NOW = new Date("2026-12-02T10:00:00Z");

describe("distances and the checks before saving", () => {
  it("metres: 0.001° of latitude is about 111 m; Barpali → Bengaluru about 1,180 km", () => {
    expect(Math.round(metres({ lat: 21, lng: 83 }, { lat: 21.001, lng: 83 }))).toBe(111);
    expect(Math.round(metres(BARPALI, { lat: 12.962541, lng: 77.721646 }) / 1000)).toBeGreaterThan(1100);
  });

  it("same spot: another shop saved by YOU within 25 m in the last 30 minutes", () => {
    const near = pin("Biswajit Bettle", 21.16658, 83.57875);
    const w = pinWarning({ lat: 21.16662, lng: 83.57875 }, "u1", [near], NOW, "Nityananda Bettle");
    expect(w).toMatchObject({ kind: "same_spot", other: "Biswajit Bettle", minutes: 3, metres: 4 });
    expect(w!.message).toBe("You saved Biswajit Bettle at this same spot 3 minutes ago (4 m away). Are you standing inside Nityananda Bettle now?");
    // someone else's pin, older than 30 minutes, or more than 25 m away: no warning
    expect(pinWarning({ lat: 21.16662, lng: 83.57875 }, "u2", [near], NOW, "X")).toBeNull();
    expect(pinWarning({ lat: 21.16662, lng: 83.57875 }, "u1", [pin("A", 21.16658, 83.57875, "u1", 31)], NOW, "X")).toBeNull();
    expect(pinWarning({ lat: 21.16658 + 0.0003, lng: 83.57875 }, "u1", [near], NOW, "X")).toBeNull(); // ~33 m
  });

  it("far: more than 50 km from the middle of the other pins, only with 5 or more of them", () => {
    const five = [0, 1, 2, 3, 4].map((i) => pin(`S${i}`, 21.19 + i * 0.001, 83.58, "u9", 600));
    const w = pinWarning({ lat: 12.962541, lng: 77.721646 }, "u1", five, NOW, "Bada Dhaba");
    expect(w?.kind).toBe("far");
    expect(w!.message).toMatch(/^This spot is 1,\d{3} km from your other shops\. Are you standing inside Bada Dhaba now\?$/);
    expect(pinWarning({ lat: 12.96, lng: 77.72 }, "u1", five.slice(0, 4), NOW, "X")).toBeNull();
    expect(pinWarning({ lat: 21.4, lng: 83.6 }, "u1", five, NOW, "X")).toBeNull(); // ~23 km: fine
  });

  it("Locations to check: far pins, two shops within 10 m, rough GPS", () => {
    const base = { place: "Barpali", by: "Dillip", at: "2026-12-02T10:00:00Z" };
    const pins = [
      { ...base, customerId: "g", name: "Ganesh Daily Needs", lat: 21.191393, lng: 83.58721, accuracy: 58 },
      { ...base, customerId: "h", name: "Hotel Jaybharat", lat: 21.191393, lng: 83.58721, accuracy: 3 },
      { ...base, customerId: "s", name: "Shop & Smile", lat: 21.195833, lng: 83.588915, accuracy: 3 },
      { ...base, customerId: "r", name: "Rasia", lat: 21.195405, lng: 83.588756, accuracy: 47 },
      { ...base, customerId: "m", name: "Mishra", lat: 21.193046, lng: 83.587977, accuracy: 19 },
      { ...base, customerId: "b", name: "Bada Dhaba", lat: 12.962541, lng: 77.721646, accuracy: 22 },
    ];
    const c = pinsToCheck(pins);
    expect(c.far.map((f) => f.pin.name)).toEqual(["Bada Dhaba"]);
    expect(c.pairs.map((p) => [p.a.name, p.b.name, p.metres].sort())).toEqual([[0, "Ganesh Daily Needs", "Hotel Jaybharat"].sort()]);
    expect(c.rough.map((p) => p.name)).toEqual(["Ganesh Daily Needs"]);
  });

  it("places spelled more than one way: case, spaces, brackets, one letter (longer names only)", () => {
    const g = placeSpellings([
      { place: "Sarasmal", count: 2 },
      { place: "Saramal", count: 1 },
      { place: "BARPALI ", count: 4 },
      { place: "Barpali", count: 200 },
      { place: "Bijepur", count: 90 },
      { place: "Agal", count: 1 },
      { place: "Agla", count: 1 },
    ]);
    expect(g.map((x) => x.names.map((n) => n.place))).toEqual([["Barpali", "BARPALI "], ["Sarasmal", "Saramal"]]);
  });

  it("last order colour: ≤ 30 days / 31–90 / over 90 / never", () => {
    expect(daysBetween("2026-11-01", "2026-12-01")).toBe(30);
    expect(recency("2026-11-01", "2026-12-01")).toBe("recent");
    expect(recency("2026-10-31", "2026-12-01")).toBe("month3");
    expect(recency("2026-09-02", "2026-12-01")).toBe("month3");
    expect(recency("2026-09-01", "2026-12-01")).toBe("quiet");
    expect(recency(null, "2026-12-01")).toBe("never");
  });
});

describe("the route", () => {
  const line = [5, 1, 4, 2, 3].map((i) => ({ id: `s${i}`, lat: 21 + i * 0.01, lng: 83 }));
  it("nearest next + 2-opt from the start: stops on a road come out in road order", () => {
    expect(orderStops({ lat: 21, lng: 83 }, line).map((s) => s.id)).toEqual(["s1", "s2", "s3", "s4", "s5"]);
    // no start: the first stop given starts the trip
    expect(orderStops(null, line).map((s) => s.id)).toEqual(["s5", "s4", "s3", "s2", "s1"]);
    expect(Math.round(routeMetres({ lat: 21, lng: 83 }, orderStops({ lat: 21, lng: 83 }, line)) / 100)).toBe(56); // 5 × 1.11 km
  });

  it("2-opt removes a crossing", () => {
    const square = [
      { id: "a", lat: 0, lng: 0 },
      { id: "c", lat: 1, lng: 1 },
      { id: "b", lat: 0, lng: 1 },
      { id: "d", lat: 1, lng: 0 },
    ];
    const out = orderStops({ lat: -0.1, lng: 0 }, square);
    expect(routeMetres({ lat: -0.1, lng: 0 }, out)).toBeLessThan(routeMetres({ lat: -0.1, lng: 0 }, square));
    expect(out.map((s) => s.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("Google Maps links: 9 stops each; the next leg starts at the last stop of the one before", () => {
    const stops = Array.from({ length: 20 }, (_, i) => ({ lat: 21 + i / 1000, lng: 83 }));
    const legs = mapsLegs({ lat: 20.9, lng: 83 }, stops);
    expect(STOPS_PER_LINK).toBe(9);
    expect(legs.map((l) => [l.from, l.to])).toEqual([[1, 9], [10, 18], [19, 20]]);
    const first = new URL(legs[0]!.url);
    expect(first.searchParams.get("origin")).toBe("20.9,83");
    expect(first.searchParams.get("destination")).toBe("21.008,83");
    expect(first.searchParams.get("waypoints")!.split("|")).toHaveLength(8);
    expect(new URL(legs[1]!.url).searchParams.get("origin")).toBe("21.008,83");
    // no start: Google starts from the phone
    expect(new URL(mapsLegs(null, stops.slice(0, 1))[0]!.url).searchParams.has("origin")).toBe(false);
  });
});

// ---------- with the database ----------

const a = plant();
const b = plant();
const raju = ocUser(a.tenantId, ["delivery_staff"], "Raju");
const mita = ocUser(a.tenantId, ["marketing_staff"], "Mita");
const acct = ocUser(a.tenantId, ["accounts"], "Kedar");
let sriRam = "";
const ids: Record<string, string> = {};

async function addCustomer(tenantId: string, name: string, place: string, phone: string) {
  return ((await asApp(tenantId, `insert into order_capture.customers (tenant_id, name, phone_typed, phone, place, created_by, created_by_name)
    values ('${tenantId}', '${name}', '${phone}', '${phone}', '${place}', gen_random_uuid(), 'X') returning id`)).rows[0] as { id: string }).id;
}
async function pinAt(tenantId: string, id: string, lat: number, lng: number, accuracy = 5) {
  await asApp(tenantId, `insert into order_capture.customer_locations (tenant_id, customer_id, kind, lat, lng, accuracy_m, source, by_user, by_name)
    values ('${tenantId}', '${id}', 'set', ${lat}, ${lng}, ${accuracy}, 'phone', '${randomUUID()}', 'Dillip')`);
}

beforeAll(async () => {
  sriRam = (await seedPlant(a.tenantId)).customer; // pinned at 21.0234, 83.7841 (Bijepur), pending O-0001
  ids.biswa = await addCustomer(a.tenantId, "Biswa Bettle", "Sarasmal", "9000000101");
  ids.rudra = await addCustomer(a.tenantId, "New Rudra Dhaba", "Saramal", "9000000102");
  ids.sam = await addCustomer(a.tenantId, "Samaleswari Dhaba", "Sarasmal", "9000000103");
  ids.ganesh = await addCustomer(a.tenantId, "Ganesh Daily Needs", "Barpali", "9000000104");
  ids.hotel = await addCustomer(a.tenantId, "Hotel Jaybharat", "Barpali", "9000000105");
  ids.bada = await addCustomer(a.tenantId, "Bada Dhaba", "Kantipali", "9000000106");
  ids.nopin = await addCustomer(a.tenantId, "Maa Tarini", "Barpali", "9000000107");
  await pinAt(a.tenantId, ids.biswa, 21.132222, 83.649653);
  await pinAt(a.tenantId, ids.rudra, 21.133406, 83.649111);
  await pinAt(a.tenantId, ids.sam, 21.132163, 83.649377, 80);
  await pinAt(a.tenantId, ids.ganesh, 21.191393, 83.58721);
  // a bill today for Samaleswari (₹1,000): in the owner's "Sales 90 d"
  await asApp(a.tenantId, `insert into order_capture.bills (tenant_id, source, number, ref_no, bill_date, customer_id, customer_name, sub_total, total, created_by, created_by_name)
    values ('${a.tenantId}', 'plantops', 'B-0077', 77, current_date, '${ids.sam}', 'Samaleswari Dhaba', 1000, 1000, gen_random_uuid(), 'Sujata')`);
  await seedPlant(b.tenantId);
});

describe("SM1: checks before a pin is saved", () => {
  it("same spot: warned and NOT saved; saved after 'Yes, I'm inside'", async () => {
    const at = { source: "phone" as const, lat: 21.191393, lng: 83.58721, accuracy_m: 6 };
    expect(await saveLocation(a.desk, ids.hotel!, { ...at, lat: 21.1914 })).toMatchObject({ saved: true });
    // Atharv walks next door and presses 📍 for Ganesh too quickly: the pin he just saved is 0 m away
    const w = await saveLocation(a.desk, ids.ganesh!, at);
    expect(w).toMatchObject({ saved: false, warning: { kind: "same_spot", other: "Hotel Jaybharat" } });
    const before = (await asApp(a.tenantId, `select count(*)::int as n from order_capture.customer_locations where customer_id = '${ids.ganesh}'`)).rows[0];
    expect(before).toEqual({ n: 1 }); // only the seeded pin
    expect(await saveLocation(a.desk, ids.ganesh!, { ...at, confirm: true })).toMatchObject({ saved: true });
    // another person at the same spot is not warned (they didn't just pin the shop next door)
    expect(await saveLocation(raju, ids.ganesh!, at)).toMatchObject({ saved: true });
  });

  it("far: a pin 1,000+ km from the plant's other pins needs a yes, from a Maps link too", async () => {
    const w = await saveLocation(a.owner, ids.bada!, { source: "phone", lat: 12.962541, lng: 77.721646, accuracy_m: 22 });
    expect(w).toMatchObject({ saved: false, warning: { kind: "far" } });
    expect(await saveLocation(a.owner, ids.bada!, { source: "map_link", link: "12.962541, 77.721646" })).toMatchObject({ saved: false });
    expect(await saveLocation(a.owner, ids.bada!, { source: "phone", lat: 12.962541, lng: 77.721646, accuracy_m: 22, confirm: true })).toMatchObject({ saved: true });
  });
});

describe("SM1: the customer list's location filter", () => {
  it("counter of pinned active customers; Has location / No location; rows carry the pin date", async () => {
    const all = await listCustomers(a.desk);
    expect(all.locations).toMatchObject({ pinned: 7, active: 8 });
    expect(Object.keys(all.locations!.at)).not.toContain(ids.nopin);
    expect((await listCustomers(a.desk, { loc: "no" })).customers.map((c) => c.name)).toEqual(["Maa Tarini"]);
    expect((await listCustomers(a.desk, { loc: "yes" })).customers).toHaveLength(7);
    expect((await listCustomers(mita, { loc: "no", q: "maa" })).customers).toHaveLength(1);
    // the other plant's list knows nothing of these
    expect((await listCustomers(b.owner)).locations).toMatchObject({ pinned: 1, active: 1 });
  });
});

describe("SM1: Locations to check", () => {
  it("lists Bada Dhaba (far), Ganesh + Hotel Jaybharat (one spot), Samaleswari (rough), Sarasmal / Saramal", async () => {
    const c = await locationsToCheck(a.desk);
    expect(c.far.map((f) => f.pin.name)).toEqual(["Bada Dhaba"]);
    expect(c.pairs.map((p) => [p.a.name, p.b.name].sort())).toEqual([["Ganesh Daily Needs", "Hotel Jaybharat"]]);
    expect(c.rough.map((p) => p.name)).toEqual(["Samaleswari Dhaba"]);
    expect(c.spellings.map((g) => g.names.map((n) => n.place))).toEqual([["Sarasmal", "Saramal"]]);
    expect(c.canClear).toBe(true);
    expect((await locationsToCheck(a.support)).canClear).toBe(false);
    for (const u of [mita, acct, raju, a.staff, a.keeper]) expect((await refused(() => locationsToCheck(u))).status).toBe(403);
    const other = await locationsToCheck(b.owner);
    expect([...other.far, ...other.pairs, ...other.rough]).toEqual([]);
  });
});

describe("SM2: the shop map", () => {
  it("pins coloured by last order; pending refs only for people who read orders; plant B sees only its own", async () => {
    const m = await shopMap(a.owner);
    expect(m.pins.map((p) => p.name).sort()).toEqual(["Bada Dhaba", "Biswa Bettle", "Ganesh Daily Needs", "Hotel Jaybharat", "New Rudra Dhaba", "Samaleswari Dhaba", "Sri ram hotel"]);
    const sri = m.pins.find((p) => p.id === sriRam)!;
    expect(sri).toMatchObject({ recency: "recent", pending: ["O-0001"], brands: ["Bluemins"] });
    expect(m.pins.find((p) => p.name === "Biswa Bettle")).toMatchObject({ recency: "never", last: null, pending: [] });
    expect(m.pins.find((p) => p.name === "Samaleswari Dhaba")!.recency).toBe("recent"); // billed today
    const mm = await shopMap(mita);
    expect(mm.readsOrders).toBe(false);
    expect(mm.pins.find((p) => p.id === sriRam)!.pending).toEqual([]);
    expect((await shopMap(b.owner)).pins.map((p) => p.name)).toEqual(["Sri ram hotel"]);
    for (const u of [a.staff, a.keeper]) expect((await refused(() => shopMap(u))).status).toBe(403);
    expect((await shopMap(raju)).pins).toHaveLength(7);
  });

  it("By place: spellings together; Sales 90 d for the owner only (and support), never in anyone else's answer", async () => {
    const m = await shopMap(a.owner);
    const saras = m.byPlace.find((r) => r.place === "Sarasmal")!;
    expect(saras).toMatchObject({ spellings: ["Saramal"], customers: 3, pinned: 3, ordered30: 1, sales90: "1000.00" });
    expect(m.byPlace.find((r) => r.place === "Barpali")).toMatchObject({ customers: 3, pinned: 2 });
    expect((await shopMap(a.support)).money).toBe(true);
    for (const u of [mita, a.desk, acct, raju]) {
      const x = await shopMap(u);
      expect(x.money).toBe(false);
      expect(x.byPlace.every((r) => r.sales90 === null)).toBe(true);
    }
  });
});

describe("SM3: the route", () => {
  it("pending orders with products and quantities and the shop's pin; never rates or totals (Delivery staff too)", async () => {
    const r = await routeOrders(raju);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ ref: "O-0001", name: "Sri ram hotel", place: "bijepur", lat: 21.0234, lng: 83.7841 });
    expect(r[0]!.lines).toEqual([
      { product: "500ml", unit: "box", qty: 1, free: false },
      { product: "1ltr", unit: "box", qty: 3, free: false },
    ]);
    expect(JSON.stringify(r)).not.toMatch(/rate|total|amount|510|420/);
    for (const u of [a.owner, a.desk, a.staff, acct, a.support]) expect(await routeOrders(u)).toHaveLength(1);
    for (const u of [mita, a.keeper]) expect((await refused(() => routeOrders(u))).status).toBe(403);
    // plant B sees only its own pending order
    expect((await routeOrders(b.owner)).map((o) => o.ref)).toEqual(["O-0001"]);
    expect((await routeOrders(b.owner))[0]!.id).not.toBe(r[0]!.id);
  });
});
