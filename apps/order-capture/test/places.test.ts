// Customers → Places, G4 step 1 (owner 2026-12-04): places and look-alike spellings, Merge (owner only), one Recent
// changes line per customer, switched-off customers and other plants untouched, support reads only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recentChanges } from "@/server/audit";
import { createCustomer, updateCustomer } from "@/server/customers";
import { checkPlace, closestPlace, suggestPlaces } from "@/lib/place-list";
import { addPlace, AddPlaceInput, mergePlaces, MergeInput, placeSuggestions, placesOverview, setPlaceActive, startPlaceList } from "@/server/places";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, dbError, ocUser, plant, refused } from "./helpers";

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

// G4 step 2 (owner 2026-12-06, migration 0033): the plant's own place list, suggested on the customer forms.
const listOf = (...xs: [string, number][]) => xs.map(([name, count]) => ({ name, count }));

describe("Place list: what the place box suggests and asks (pure)", () => {
  const list = listOf(["Barpali", 41], ["Bargarh", 37], ["Sambarpur", 4], ["Bijepur", 223], ["Ekamar Chowk(BGH)", 3]);

  it("suggests names containing what's typed, those starting with it first", () => {
    expect(suggestPlaces(list, "bar").map((p) => p.name)).toEqual(["Barpali", "Bargarh", "Sambarpur"]);
    expect(suggestPlaces(list, "")).toEqual([]);
    expect(suggestPlaces(list, "barpali")).toEqual([]); // already exact
  });

  it("saves a name on the list with the list's spelling, whatever the capitals", () => {
    expect(checkPlace(list, "  bijepur ")).toEqual({ kind: "on_list", name: "Bijepur" });
  });

  it("asks about a name not on the list, with the closest one when there is one", () => {
    expect(checkPlace(list, "Barpalli")).toEqual({ kind: "new", typed: "Barpalli", suggestion: { name: "Barpali", count: 41 } });
    expect(closestPlace(list, "Ekamar Chowk BGH")?.name).toBe("Ekamar Chowk(BGH)");
    expect(closestPlace(list, "Bijepur near police station")?.name).toBe("Bijepur");
    expect(checkPlace(list, "Sohela")).toEqual({ kind: "new", typed: "Sohela", suggestion: null });
  });

  it("asks nothing before the list is started, or for an empty box", () => {
    expect(checkPlace([], "Anything")).toEqual({ kind: "skip" });
    expect(checkPlace(list, "  ")).toEqual({ kind: "skip" });
  });
});

describe("Place list (G4 step 2)", () => {
  const accounts = (tenantId: string) => ocUser(tenantId, ["accounts"], "Anmol");
  const delivery = (tenantId: string) => ocUser(tenantId, ["delivery_staff"], "Raju");
  const add = (u: Parameters<typeof addPlace>[0], name: string) => addPlace(u, AddPlaceInput.parse({ name }));

  it("starts from the places on switched-on customers, one per spelling (the most used), once only", async () => {
    const p = await placesPlant();
    expect((await placeSuggestions(p.owner)).places).toEqual([]); // not started: the box asks nothing
    expect(await startPlaceList(p.owner)).toEqual({ added: 3 }); // Barpali (not BARPALI), Barpalli, Sohela
    const s = await placeSuggestions(p.owner);
    expect(s.places).toEqual([
      { name: "Barpali", count: 3 },
      { name: "Barpalli", count: 1 },
      { name: "Sohela", count: 1 },
    ]);
    expect((await refused(() => startPlaceList(p.owner))).status).toBe(400);
    expect((await recentChanges(p.owner)).map((c) => c.text)).toContain("Place list started with 3 places");
  });

  it("adds a place once, whatever the capitals; G4-c roles add, Delivery staff and support don't", async () => {
    const p = await placesPlant();
    await startPlaceList(p.owner);
    expect(await add(p.desk, "  Bheden ")).toEqual({ name: "Bheden", added: true, active: true });
    expect(await add(p.marketing, "BHEDEN")).toEqual({ name: "Bheden", added: false, active: true });
    expect((await add(accounts(p.tenantId), "Ghess")).added).toBe(true);
    for (const u of [delivery(p.tenantId), p.support, p.staff]) expect((await refused(() => add(u, "Tora"))).status).toBe(403);
    expect((await placeSuggestions(delivery(p.tenantId))).canAdd).toBe(false); // reads the list, keeps its own spelling
    expect((await placeSuggestions(p.desk)).canAdd).toBe(true);
    const o = await placesOverview(p.owner);
    expect(o.list.find((x) => x.name === "Bheden")).toMatchObject({ active: true, count: 0, added_by_name: "Atharv" });
    expect((await recentChanges(p.owner)).map((c) => c.text)).toContain("Place added to the list: Bheden");
    expect(() => AddPlaceInput.parse({ name: "B" })).toThrow();
  });

  it("switches a place off (not suggested, customers keep it) and on: owner only", async () => {
    const p = await placesPlant();
    await startPlaceList(p.owner);
    const id = (await placesOverview(p.owner)).list.find((x) => x.name === "Barpalli")!.id;
    for (const u of [p.desk, p.marketing, p.support]) expect((await refused(() => setPlaceActive(u, id, false))).status).toBe(403);
    expect(await setPlaceActive(p.owner, id, false)).toEqual({ changed: true });
    expect(await setPlaceActive(p.owner, id, false)).toEqual({ changed: false });
    expect((await placeSuggestions(p.desk)).places.map((x) => x.name)).not.toContain("Barpalli");
    expect(await placeOf(p.tenantId, p.d.id)).toBe("Barpalli");
    expect((await placesOverview(p.owner)).list.find((x) => x.id === id)).toMatchObject({ active: false, count: 1 });
    expect((await placesOverview(p.owner)).notOnList).toEqual([]); // switched off is still on the list
    await setPlaceActive(p.owner, id, true);
    expect((await placeSuggestions(p.desk)).places.map((x) => x.name)).toContain("Barpalli");
  });

  it("lists places on customers that aren't on the list; merging one into a listed place clears it", async () => {
    const p = await placesPlant();
    await startPlaceList(p.owner);
    await createCustomer(p.owner, { name: "Bot Shop", phone: "9861099001", place: "Barpali Chhak" }); // e.g. the bot or CSV: never asked
    expect((await placesOverview(p.owner)).notOnList).toEqual([{ place: "Barpali Chhak", count: 1 }]);
    await merge(p.owner, { from: ["Barpali Chhak"], to: "Barpali" });
    expect((await placesOverview(p.owner)).notOnList).toEqual([]);
    // merging into a new right spelling puts it on the started list
    await merge(p.owner, { from: ["Barpalli"], to: "Barpali Town" });
    expect((await placeSuggestions(p.owner)).places.map((x) => x.name)).toContain("Barpali Town");
  });

  it("keeps each plant's list to itself", async () => {
    const p = await placesPlant();
    const q = await placesPlant();
    await startPlaceList(p.owner);
    await add(p.owner, "Only In P");
    expect((await placeSuggestions(q.owner)).places).toEqual([]);
    expect((await add(q.owner, "Only In P")).added).toBe(true); // same name, other plant: its own row
  });

  it("is read-only in the database: no rename, no delete", async () => {
    const p = await placesPlant();
    await startPlaceList(p.owner);
    expect(await dbError(asApp(p.tenantId, `update order_capture.places set name = 'X'`))).toMatch(/permission denied/);
    expect(await dbError(asApp(p.tenantId, `delete from order_capture.places`))).toMatch(/permission denied/);
    expect(await dbError(asApp(p.tenantId, `insert into order_capture.places (tenant_id, name, added_by, added_by_name) values ('${p.tenantId}', 'barpali', gen_random_uuid(), 'x')`))).toMatch(/duplicate key/);
  });
});
