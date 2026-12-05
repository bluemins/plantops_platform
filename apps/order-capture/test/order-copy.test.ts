// "Order again" (owner, 2026-12-05): New order started from an old order. Charged products and quantities only (no
// free boxes, no rates, no old note), switched-off products and products outside the customer's brands left out and
// named, only for Owner + Order desk, never from a cancelled order, never another plant's order.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setBrands, SetBrandsInput } from "@/server/customer-brands";
import { cancelOrder, deliverOrder, DeliverInput, ReasonInput } from "@/server/handling";
import { orderCopy } from "@/server/order-copy";
import { createOrder, formProducts, lookupCustomer, OrderInput } from "@/server/orders";
import { saveRates } from "@/server/rates";
import { SKUS, startFakePlatform, type FakePlatform } from "./fake-platform";
import { plant, refused } from "./helpers";

let platform: FakePlatform;
const [b1l, b500, jar] = SKUS as [(typeof SKUS)[0], (typeof SKUS)[0], (typeof SKUS)[0]];

beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
});
afterAll(() => platform.close());

let n = 0;
const key = () => `copy-test-${Date.now()}-${n++}`;
const seen = (status: "pending", version = 1) => ({ status, version });

/** O-0001: 1L 10 box × 120, 500ml 5 box × 110, Jar 2 × 30, plus 1 box of 1L free; delivered. */
async function oldOrder() {
  const p = plant();
  await saveRates(p.owner, {
    rates: [
      { sku_id: b1l.id, unit: "box", default_rate: "125", brand: "Bluemins" },
      { sku_id: b500.id, unit: "box", default_rate: "110", brand: "Mr.Charge" },
      { sku_id: jar.id, unit: "jar", default_rate: "30", brand: "" },
    ],
  });
  const o = await createOrder(
    p.desk,
    OrderInput.parse({
      request_key: key(),
      customer: { phone: "9861012345", name: "Sai Ram Stores", place: "Patia" },
      note: "Deliver to back gate",
      lines: [
        { sku_id: b1l.id, quantity: 10, rate: "120" },
        { sku_id: b500.id, quantity: 5, rate: "110" },
        { sku_id: jar.id, quantity: 2, rate: "30" },
        { sku_id: b1l.id, quantity: 1, rate: "120", free: true },
      ],
    }),
  );
  await deliverOrder(p.desk, o.id, DeliverInput.parse({ expected: seen("pending") }));
  return { ...p, order: o };
}

describe("Order again", () => {
  it("copies the customer and the charged products and quantities, with the old rates only for comparing", async () => {
    const p = await oldOrder();
    const copy = await orderCopy(p.desk, p.order.id, await formProducts(p.desk));
    expect(copy).toMatchObject({
      from_id: p.order.id,
      from_ref: "O-0001",
      phone: "9861012345",
      lines: [
        { sku_id: b1l.id, quantity: 10, old_rate: "120.00" },
        { sku_id: b500.id, quantity: 5, old_rate: "110.00" },
        { sku_id: jar.id, quantity: 2, old_rate: "30.00" },
      ],
      skipped: [],
    });
    // the free box is not copied; nothing was saved
    expect(copy!.lines.some((l) => l.sku_id === b1l.id && l.quantity === 1)).toBe(false);
    // the new order starts with today's rate (the last rate it was sold at), never a copy of the old one by itself
    expect((await lookupCustomer(p.desk, "9861012345")).last_rates[b1l.id]).toBeDefined();
  });

  it("leaves out a product switched off since and one outside the brands the customer buys, and names them", async () => {
    const p = await oldOrder();
    const shop = (await lookupCustomer(p.owner, "9861012345")).customer!;
    await setBrands(p.owner, shop.id, SetBrandsInput.parse({ brands: ["Bluemins", ""] }));
    const products = (await formProducts(p.owner)).filter((x) => x.sku_id !== jar.id); // the Jar switched off
    const copy = await orderCopy(p.owner, p.order.id, products);
    expect(copy!.lines.map((l) => l.sku_id)).toEqual([b1l.id]);
    expect(copy!.skipped).toHaveLength(2);
    expect(copy!.skipped[0]).toMatch(/\(not one of their brands\)$/);
    expect(copy!.skipped[1]).toMatch(/\(switched off\)$/);
  });

  it("not from a cancelled order, an unknown id or another plant's order", async () => {
    const p = await oldOrder();
    const products = await formProducts(p.desk);
    const pend = await createOrder(p.desk, OrderInput.parse({ request_key: key(), customer: { phone: "9861099999", name: "Other", place: "Bargarh" }, lines: [{ sku_id: b1l.id, quantity: 1, rate: "120" }] }));
    expect(await orderCopy(p.desk, pend.id, products)).not.toBeNull(); // pending can be copied
    await cancelOrder(p.desk, pend.id, ReasonInput.parse({ expected: seen("pending"), reason: "customer changed mind" }));
    expect(await orderCopy(p.desk, pend.id, products)).toBeNull();
    expect(await orderCopy(p.desk, "not-an-id", products)).toBeNull();
    expect(await orderCopy(p.desk, "00000000-0000-0000-0000-000000000000", products)).toBeNull();
    const other = plant();
    expect(await orderCopy(other.owner, p.order.id, products)).toBeNull();
  });

  it("only Owner and Order desk: plant staff, store keeper and support are refused", async () => {
    const p = await oldOrder();
    const products = await formProducts(p.desk);
    for (const u of [p.staff, p.keeper, p.support]) expect((await refused(() => orderCopy(u, p.order.id, products))).status).toBe(403);
  });
});
