// Business details → Setup checklist (docs/SETUP_CHECKLIST_PHASE_PLAN.md SC-1): the platform's own steps from its tables,
// Sales' steps from a fake Sales answering /api/plantops/setup with the "setup" ticket; owners only, super_admin reads any
// plant; Sales down / junk = "Couldn't check right now"; unknown keys dropped; finished cards last; plant A never sees B.
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verifySummaryRequest } from "@plantops/auth";
import type { SummaryRequestPayload } from "@plantops/types";
import * as adminSetup from "@/app/api/admin/setup/route";
import * as superSetup from "@/app/api/super/tenants/[id]/setup/route";
import { buildChecklist } from "@/server/setup";
import { publicJwks } from "@/server/sso";
import { asOwner, call, makePlant, makeStaff, makeSuperAdmin, type Handler } from "./helpers";

let fake: Server;
let behaviour: "ok" | "error" | "junk" = "ok";
let last: SummaryRequestPayload | null = null;
let was: { base_url: string | null; status: string } | undefined;

beforeAll(async () => {
  fake = createServer(async (req, res) => {
    try {
      last = await verifySummaryRequest(req.headers.authorization, { audience: "order_capture", keys: { jwks: publicJwks() } });
    } catch {
      res.writeHead(401);
      return res.end();
    }
    if (behaviour === "error" || req.url !== "/api/plantops/setup") {
      res.writeHead(500);
      return res.end();
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      behaviour === "junk"
        ? JSON.stringify({ steps: "lots" })
        : JSON.stringify({
            steps: [
              { key: "books.start", status: "done" },
              { key: "books.bank_months", status: "doing", detail: "Missing: Sep, Oct" },
              { key: "gst.salesperson", status: "todo" },
              { key: "gst.waiting", status: "done" },
              { key: "cash.started", status: "done" },
              { key: "made.up", status: "todo" },
              { key: "business.address", status: "done" },
            ],
          }),
    );
  });
  await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(fake.address() as { port: number }).port}`;
  was = (await asOwner<{ base_url: string | null; status: string }>("select base_url, status from platform.modules where id = 'order_capture'")).rows[0];
  await asOwner("update platform.modules set base_url = $1, status = 'active' where id = 'order_capture'", [url]);
});
afterAll(async () => {
  if (was) await asOwner("update platform.modules set base_url = $1, status = $2 where id = 'order_capture'", [was.base_url, was.status]);
  await new Promise<void>((r) => fake.close(() => r()));
});

type Body = { features: { id: string; title: string; state: string; steps: { key: string; status: string; detail: string | null; href: string; label: string }[] }[] };
const keys = (b: Body, id: string) => b.features.find((f) => f.id === id)?.steps.map((s) => `${s.key}:${s.status}`);

describe("the platform's own steps", () => {
  it("a new plant without Sales: Business details to do, no Sales cards, no Sales-only steps", async () => {
    const p = await makePlant({ modules: ["floor_stock"] });
    const res = await call(adminSetup.GET as Handler, { cookie: p.adminCookie });
    expect(res.status).toBe(200);
    const b = res.body as Body;
    expect(b.features.map((f) => f.id)).toEqual(["business"]);
    expect(keys(b, "business")).toEqual(["business.address:todo", "business.phone:todo", "business.look:todo", "business.push:todo"]);
    expect(b.features[0]!.steps.find((s) => s.key === "business.push")!.detail).toBe("0 of 1 owner get phone alerts");
    expect(b.features[0]!.steps[0]!.href).toBe("/admin/business");
  });

  it("filled in step by step: address, phone, colour without logo, support, GST rates and the GSTIN", async () => {
    const p = await makePlant({ modules: ["order_capture"] });
    behaviour = "ok";
    await asOwner(
      `insert into platform.tenant_profiles (tenant_id, address, city, state, pincode, phone, brand_color, support_phone, updated_by)
       values ($1, 'Main road', 'Bargarh', 'Odisha', '768028', '9437000000', '#2a3a9a', '9437000001', 'test')`,
      [p.tenantId],
    );
    await asOwner(`insert into platform.tenant_skus (tenant_id, name, volume_ml, units_per_pack, pack_type, gst_rate, created_by) values ($1, '1 L', 1000, 12, 'case', 18, 'test'), ($1, '500 ml', 500, 24, 'case', null, 'test')`, [p.tenantId]);
    const b = (await call(adminSetup.GET as Handler, { cookie: p.adminCookie })).body as Body;
    const s = Object.fromEntries(b.features.find((f) => f.id === "business")!.steps.map((x) => [x.key, x]));
    expect(s["business.address"]!.status).toBe("done");
    expect(s["business.phone"]!.status).toBe("done");
    expect(s["business.look"]).toMatchObject({ status: "doing", detail: "No logo yet" });
    expect(s["business.support"]).toMatchObject({ status: "doing", detail: "Hours missing" });
    // a product with GST 18 % → the GSTIN is asked for
    expect(s["business.gstin"]!.status).toBe("todo");
    expect(s["business.gst_rates"]).toMatchObject({ status: "doing", detail: "1 of 2 products without a rate" });
  });
});

describe("Sales' steps", () => {
  it("Sales asked with the setup ticket for this plant; labels and links from the catalogue; unknown or foreign keys dropped", async () => {
    behaviour = "ok";
    const p = await makePlant({ modules: ["order_capture"] });
    const b = (await call(adminSetup.GET as Handler, { cookie: p.adminCookie })).body as Body;
    expect(last).toMatchObject({ purpose: "summary", view: "setup", tenant_id: p.tenantId, aud: "order_capture" });
    expect(keys(b, "books")).toEqual(["books.start:done", "books.bank_months:doing"]);
    const bank = b.features.find((f) => f.id === "books")!.steps[1]!;
    expect(bank).toMatchObject({ label: "Month-end bank balances from the statements", detail: "Missing: Sep, Oct", href: "/sso/start?module=order_capture&next=%2Fbooks%2Fbank" });
    // "made.up" isn't in the catalogue; Sales can't send a Business details step
    expect(JSON.stringify(b)).not.toContain("made.up");
    expect(keys(b, "business")).not.toContain("business.address:done");
    // a card with every step done goes last
    expect(b.features.at(-1)!.id).toBe("cash");
  });

  it("Sales down or answering junk: its cards say Couldn't check, Business details still works", async () => {
    const p = await makePlant({ modules: ["order_capture"] });
    for (const bad of ["error", "junk"] as const) {
      behaviour = bad;
      const b = (await call(adminSetup.GET as Handler, { cookie: p.adminCookie })).body as Body;
      expect(b.features.filter((f) => f.state === "unavailable").map((f) => f.id), bad).toEqual(["books", "gst", "purchases", "cash", "orders"]);
      expect(b.features.find((f) => f.id === "business")!.state).toBe("ok");
    }
    behaviour = "ok";
  });
});

describe("who sees it", () => {
  it("owners only; staff 403; no login 401", async () => {
    const p = await makePlant({ modules: ["order_capture"] });
    const desk = await makeStaff(p, "desk1", ["order_desk", "accounts"]);
    expect((await call(adminSetup.GET as Handler, { cookie: desk.cookie })).status).toBe(403);
    expect((await call(adminSetup.GET as Handler, {})).status).toBe(401);
  });

  it("super_admin reads any plant's; a plant owner can't use the super route; plant B's owner sees only B", async () => {
    const a = await makePlant({ modules: ["order_capture"] });
    const b = await makePlant({ modules: ["floor_stock"] });
    await asOwner(`insert into platform.tenant_profiles (tenant_id, phone, updated_by) values ($1, '9437000000', 'test')`, [a.tenantId]);
    const sa = await makeSuperAdmin();
    const res = await call(superSetup.GET as Handler, { cookie: sa.cookie, params: { id: a.tenantId } });
    expect(res.status).toBe(200);
    expect(keys(res.body as Body, "business")).toContain("business.phone:done");
    // super_admin's login can't read phone subscriptions: that step is only on the owner's own page
    expect(keys(res.body as Body, "business")!.some((k) => k.startsWith("business.push"))).toBe(false);
    expect((await call(superSetup.GET as Handler, { cookie: a.adminCookie, params: { id: a.tenantId } })).status).toBe(401);
    const mine = (await call(adminSetup.GET as Handler, { cookie: b.adminCookie })).body as Body;
    expect(keys(mine, "business")).toContain("business.phone:todo");
    expect(mine.features.map((f) => f.id)).toEqual(["business"]);
  });
});

describe("buildChecklist", () => {
  it("a module's card only when it's switched on; an empty card is left out", () => {
    const c = buildChecklist(["floor_stock"], new Map([[null, [{ key: "business.phone", status: "done" }]]]));
    expect(c.features.map((f) => f.id)).toEqual(["business"]);
    expect(buildChecklist([], new Map([[null, []]])).features).toEqual([]);
  });
});
