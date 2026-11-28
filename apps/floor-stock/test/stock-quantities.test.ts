// Sales' Books F2 asks Floor Stock for quantities (owner 2026-11-28, F2-j): only with a lookup ticket for scope
// stock_quantities; counts only (no money field at all); the latest version of the count on or before each asked date;
// production added up over a period; Contents and recipes as set; another plant's counts never mix in.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/plantops/stock-quantities/route";
import { addDays } from "@/lib/days";
import { submitCount } from "@/server/counts";
import { setContent, setRecipe } from "@/server/recipes";
import { stockQuantities } from "@/server/stock-quantities";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { at, fullCount, stockPlant, TODAY } from "./stock-plant";

let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
});
afterAll(() => platform.close());

const ticket = (tenantId: string, scope = "stock_quantities", aud: "floor_stock" | "order_capture" = "floor_stock") =>
  platform.sign({ purpose: "lookup", tenant_id: tenantId, from: "order_capture", scope }, aud, "60s");
const ask = async (token: string | null, q = "") => {
  const res = await GET(new Request(`http://localhost:3002/api/plantops/stock-quantities${q}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }));
  return { status: res.status, body: await res.json() };
};

describe("stock quantities for Books F2", () => {
  it("refused without a ticket, with another scope or for another module", async () => {
    const p = await stockPlant();
    expect((await ask(null)).status).toBe(401);
    expect((await ask(await ticket(p.tenantId, "stock_answers"))).status).toBe(401);
    expect((await ask(await ticket(p.tenantId, "stock_quantities", "order_capture"))).status).toBe(401);
    const r = await ask(await ticket(p.tenantId), `?on=${TODAY}`);
    expect(r.status).toBe(200);
    expect(r.body.stocks).toEqual([{ asked: TODAY, counted_on: null, closing: [] }]);
    // counts only: nothing that looks like money anywhere in the answer
    expect(JSON.stringify(r.body)).not.toMatch(/price|rate|amount|value|₹/i);
  });

  it("items with Contents and recipe; closing on or before each date; production over a period; another plant separate", async () => {
    const p = await stockPlant();
    await setContent(p.owner, p.roll, { content_qty: 100, content_measure: "pcs", second_is_pieces: false, damage_pct: 1 });
    await setRecipe(p.owner, p.box, { case_size: 12, lines: [{ material_item_id: p.roll, qty: 1, measure: "pcs" }] });
    for (const i of [3, 2, 0]) {
      const date = addDays(TODAY, -i);
      await submitCount(p.keeper, fullCount(p, date, { made: 10 + i, box: 50 + i, label: 3, roll: 1000 - i }), at(date));
    }
    const q = await stockQuantities(p.tenantId, [addDays(TODAY, -1), TODAY, addDays(TODAY, -10)], addDays(TODAY, -3), TODAY);
    const box = q.items.find((i) => i.item_id === p.box)!;
    expect(box).toMatchObject({ kind: "finished", recipe: { per_box: 12, lines: [{ material_item_id: p.roll, qty: 1, measure: "pcs" }] } });
    expect(q.items.find((i) => i.item_id === p.roll)).toMatchObject({ kind: "stock", content: { qty: 100, measure: "pcs", damage_pct: 1 } });
    expect(q.stocks.map((s) => [s.asked, s.counted_on])).toEqual([
      [addDays(TODAY, -1), addDays(TODAY, -2)],
      [TODAY, TODAY],
      [addDays(TODAY, -10), null],
    ]);
    expect(q.stocks[0]!.closing.find((c) => c.item_id === p.box)?.qty).toBe(52);
    expect(q.production).toMatchObject({ counted_days: 3, items: expect.arrayContaining([{ item_id: p.box, qty: 13 + 12 + 10 }]) });
    const other = await stockPlant();
    expect((await stockQuantities(other.tenantId, [TODAY], null, null)).stocks[0]!.counted_on).toBeNull();
  });
});
