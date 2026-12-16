// The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md): the platform's own lines (users, roles, PINs) in plain words,
// a fake Sales answering /api/plantops/activity with the "activity" ticket; module links become /sso/start links; a module
// that is down is named as missing; owners only; super_admin reads any plant's and each look is a line the owner sees;
// plant B never sees A's lines.
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verifySummaryRequest } from "@plantops/auth";
import type { SummaryRequestPayload } from "@plantops/types";
import * as adminActivity from "@/app/api/admin/activity/route";
import * as superActivity from "@/app/api/super/tenants/[id]/activity/route";
import { mergeActivity } from "@/server/activity";
import { publicJwks } from "@/server/sso";
import { asOwner, makePlant, makeStaff, makeSuperAdmin, type Handler } from "./helpers";

let fake: Server;
let behaviour: "ok" | "error" | "junk" = "ok";
let last: SummaryRequestPayload | null = null;
let lastUrl = "";
let was: { base_url: string | null; status: string } | undefined;
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

beforeAll(async () => {
  fake = createServer(async (req, res) => {
    try {
      last = await verifySummaryRequest(req.headers.authorization, { audience: "order_capture", keys: { jwks: publicJwks() } });
    } catch {
      res.writeHead(401);
      return res.end();
    }
    lastUrl = req.url ?? "";
    if (behaviour === "error" || !lastUrl.startsWith("/api/plantops/activity?")) {
      res.writeHead(500);
      return res.end();
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      behaviour === "junk"
        ? JSON.stringify({ entries: "lots" })
        : JSON.stringify({
            more: false,
            entries: [{ at: new Date().toISOString(), by: "Bindu", user_id: null, text: "Cancelled payment P-0344 ₹1,200 from Maa Tarini", flag: true, reason: "wrong customer", link: "/customers/abc" }],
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

type Line = { by: string; text: string; flag: boolean; reason: string | null; link: string | null; source: string; login: boolean; user_id: string | null };
type Body = { lines: Line[]; sources: string[]; missing: string[]; more: string[]; people: { id: string; name: string }[] };
async function get(handler: Handler, cookie: string | undefined, q: string, params: Record<string, string> = {}) {
  const req = new Request(`http://localhost/test?${q}`, { headers: cookie ? { cookie } : {} });
  const res = await handler(req, { params: Promise.resolve(params) } as never);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as Body };
}
const range = `from=${today}&to=${today}`;

describe("the owner's Activity log", () => {
  it("the platform's own lines in plain words + Sales' lines; Sales asked with the activity ticket for this plant and dates", async () => {
    behaviour = "ok";
    const p = await makePlant({ modules: ["order_capture", "floor_stock"] });
    const desk = await makeStaff(p, "desk1", ["order_desk"]);
    const res = await get(adminActivity.GET as Handler, p.adminCookie, range);
    expect(res.status).toBe(200);
    expect(last).toMatchObject({ purpose: "summary", view: "activity", tenant_id: p.tenantId, aud: "order_capture" });
    expect(lastUrl).toBe(`/api/plantops/activity?from=${today}&to=${today}`);
    // Floor Stock is switched on but its URL isn't set in the test database: named as missing, the rest still works
    expect(res.body.sources).toEqual(["order_capture", "floor_stock", "platform"]);
    expect(res.body.missing).toEqual(["floor_stock"]);
    const added = res.body.lines.find((l) => l.text.startsWith("Added user desk1"))!;
    expect(added).toMatchObject({ source: "platform", by: "Owner", flag: false, user_id: p.adminUserId });
    expect(added.text).toBe("Added user desk1 (desk1) as Order desk");
    expect(res.body.lines.find((l) => l.text === "desk1 changed their own PIN / password")).toMatchObject({ by: "desk1", user_id: desk.userId });
    // logins are there, marked, for the page's "Show logins" tick
    expect(res.body.lines.some((l) => l.login && l.by === "desk1")).toBe(true);
    const sales = res.body.lines.find((l) => l.source === "order_capture")!;
    expect(sales).toMatchObject({ flag: true, reason: "wrong customer", link: "/sso/start?module=order_capture&next=%2Fcustomers%2Fabc" });
    expect(res.body.people.map((x) => x.name).sort()).toEqual(["Owner", "desk1"]);
  });

  it("Sales down or answering junk: named as missing, the platform's lines still there", async () => {
    const p = await makePlant({ modules: ["order_capture"] });
    for (const bad of ["error", "junk"] as const) {
      behaviour = bad;
      const res = await get(adminActivity.GET as Handler, p.adminCookie, range);
      expect(res.body.missing, bad).toEqual(["order_capture"]);
      expect(res.body.lines.some((l) => l.source === "platform"), bad).toBe(true);
    }
    behaviour = "ok";
  });

  it("bad dates and more than 31 days refused", async () => {
    const p = await makePlant({ modules: ["floor_stock"] });
    expect((await get(adminActivity.GET as Handler, p.adminCookie, "from=2026-12-16&to=2026-12-01")).status).toBe(400);
    expect((await get(adminActivity.GET as Handler, p.adminCookie, "from=2026-10-01&to=2026-12-01")).status).toBe(400);
    expect((await get(adminActivity.GET as Handler, p.adminCookie, "from=x&to=y")).status).toBe(400);
  });
});

describe("who sees it", () => {
  it("owners only; staff 403; no login 401; plant B never sees A's lines", async () => {
    const a = await makePlant({ modules: ["floor_stock"] });
    const b = await makePlant({ modules: ["floor_stock"] });
    const keeper = await makeStaff(a, "keeper1", ["store_keeper"]);
    expect((await get(adminActivity.GET as Handler, keeper.cookie, range)).status).toBe(403);
    expect((await get(adminActivity.GET as Handler, undefined, range)).status).toBe(401);
    const mine = await get(adminActivity.GET as Handler, b.adminCookie, range);
    expect(JSON.stringify(mine.body.lines)).not.toContain("keeper1");
    expect(mine.body.people.map((x) => x.name)).toEqual(["Owner"]);
  });

  it("super_admin reads any plant's; the look is a line on the owner's log; an owner can't use the super route", async () => {
    const a = await makePlant({ modules: ["floor_stock"] });
    const sa = await makeSuperAdmin();
    const res = await get(superActivity.GET as Handler, sa.cookie, range, { id: a.tenantId });
    expect(res.status).toBe(200);
    expect(res.body.lines.some((l) => l.text === "PlantOps set up the plant")).toBe(true);
    const owner = await get(adminActivity.GET as Handler, a.adminCookie, range);
    expect(owner.body.lines.find((l) => l.text === "PlantOps support viewed the Activity log (read-only)")).toMatchObject({ by: "PlantOps support", source: "platform" });
    expect((await get(superActivity.GET as Handler, a.adminCookie, range, { id: a.tenantId })).status).toBe(401);
  });
});

describe("names", () => {
  it("a module line with no name gets the plant user's name; no name and no user = PlantOps (automatic)", () => {
    const at = new Date().toISOString();
    const line = (by: string, user_id: string | null) => ({ at, by, user_id, text: "x", flag: false, reason: null, link: null });
    const id = "00000000-0000-4000-8000-000000000001";
    const out = mergeActivity([], new Map([["lab_records", { more: false, entries: [line("Someone", id), line("Someone", null), line("Dillip", id)] }]]), new Map([[id, "Dillip Sahu"]]));
    expect(out.lines.map((l) => l.by)).toEqual(["Dillip Sahu", "PlantOps (automatic)", "Dillip"]);
  });
});
