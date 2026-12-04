// Customers → Places, G4 step 1 (owner 2026-12-04): places and look-alike spellings, Merge (owner only), one Recent
// changes line per customer, switched-off customers and other plants untouched, support reads only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recentChanges } from "@/server/audit";
import { createCustomer, updateCustomer } from "@/server/customers";
import { mergePlaces, MergeInput, placesOverview } from "@/server/places";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, ocUser, plant, refused } from "./helpers";

let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
});
afterAll(async () => {
  await platform.close();
});

let n = 0;
async function placesPlant() {
  const p = plant();
  const add = async (name: string, place: string) => (await createCustomer(p.owner, { name, phone: `98610${String(30000 + n++).padStart(5, "0")}`, place })).customer;
  const a = await add("Shree Stores", "Barpali");
  const b = await add("Maa Tarini", "Barpali");
  const c = await add("Jay Jagannath", "BARPALI");
  const d = await add("Laxmi Traders", "Barpalli");
  const e = await add("Sai Ram", "Sohela");
  const f = await add("Old Shop", "Barpalli");
  await updateCustomer(p.owner, f.id, { active: false });
  return { ...p, a, b, c, d, e, f, marketing: ocUser(p.tenantId, ["marketing_staff"], "Rina") };
}
const placeOf = async (tenantId: string, id: string) => ((await asApp(tenantId, `select place from order_capture.customers where id = '${id}'`)).rows[0] as { place: string }).place;
const merge = (u: Parameters<typeof mergePlaces>[0], raw: unknown) => mergePlaces(u, MergeInput.parse(raw));

describe("Places (G4 step 1)", () => {
  it("lists switched-on customers' places, most first, and groups look-alike spellings", async () => {
    const p = await placesPlant();
    const o = await placesOverview(p.owner);
    expect(o.places).toEqual([
      { place: "Barpali", count: 2 },
      { place: "BARPALI", count: 1 },
      { place: "Barpalli", count: 1 },
      { place: "Sohela", count: 1 },
    ]);
    expect(o.spellings).toHaveLength(1);
    expect(o.spellings[0]!.names.map((x) => x.place).sort()).toEqual(["BARPALI", "Barpali", "Barpalli"]);
    expect(o.canMerge).toBe(true);
  });

  it("merges spellings: each customer gets the right name with its own Recent changes line; others untouched", async () => {
    const p = await placesPlant();
    const r = await merge(p.owner, { from: ["BARPALI", "Barpalli", "Barpali"], to: "Barpali" });
    expect(r).toEqual({ changed: 2, same: 0, skipped: [] });
    expect(await placeOf(p.tenantId, p.c.id)).toBe("Barpali");
    expect(await placeOf(p.tenantId, p.d.id)).toBe("Barpali");
    expect(await placeOf(p.tenantId, p.e.id)).toBe("Sohela");
    // a switched-off customer keeps its place (not counted, not changed)
    expect(await placeOf(p.tenantId, p.f.id)).toBe("Barpalli");
    const lines = (await recentChanges(p.owner)).map((c) => c.text).filter((t) => /place/i.test(t) && /Jay Jagannath|Laxmi Traders/.test(t));
    expect(lines, JSON.stringify((await recentChanges(p.owner)).map((c) => c.text))).toHaveLength(2);
    expect((await placesOverview(p.owner)).spellings).toEqual([]);
  });

  it("merges into a typed spelling none of the customers had", async () => {
    const p = await placesPlant();
    expect(await merge(p.owner, { from: ["Barpali", "BARPALI", "Barpalli"], to: "  Barpali Town " })).toEqual({ changed: 4, same: 0, skipped: [] });
    expect((await placesOverview(p.owner)).places[0]).toEqual({ place: "Barpali Town", count: 4 });
  });

  it("refuses a merge with nothing to change", async () => {
    const p = await placesPlant();
    expect((await refused(() => merge(p.owner, { from: ["Barpali"], to: "Barpali" }))).status).toBe(400);
    expect((await refused(() => merge(p.owner, { from: ["Nowhere"], to: "Barpali" }))).status).toBe(400);
    expect(() => MergeInput.parse({ from: ["Barpali"], to: "B" })).toThrow();
  });

  it("is the owner's: support reads the screen but can't merge; Order desk and Marketing staff can't open it", async () => {
    const p = await placesPlant();
    expect((await placesOverview(p.support)).canMerge).toBe(false);
    for (const u of [p.support, p.desk, p.marketing, p.staff]) expect((await refused(() => merge(u, { from: ["BARPALI"], to: "Barpali" }))).status).toBe(403);
    for (const u of [p.desk, p.marketing, p.staff]) expect((await refused(() => placesOverview(u))).status).toBe(403);
    expect(await placeOf(p.tenantId, p.c.id)).toBe("BARPALI");
  });

  it("never touches another plant's customers with the same spelling", async () => {
    const p = await placesPlant();
    const q = await placesPlant();
    await merge(p.owner, { from: ["BARPALI"], to: "Barpali" });
    expect(await placeOf(q.tenantId, q.c.id)).toBe("BARPALI");
    expect((await placesOverview(q.owner)).places.find((x) => x.place === "BARPALI")).toEqual({ place: "BARPALI", count: 1 });
  });
});
