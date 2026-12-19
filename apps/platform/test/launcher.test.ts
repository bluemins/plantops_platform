// Phase 2: launcher tiles per role, live tile numbers from modules, direct links (/sso/start),
// super_admin Modules screen and plant dashboard, plant brand colour.
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verifySummaryRequest, verifyToken } from "@plantops/auth";
import { brandPalette } from "@plantops/ui/brand";
import type { SummaryRequestPayload } from "@plantops/types";
import * as launcherRoute from "@/app/api/launcher/route";
import * as orderRoute from "@/app/api/launcher/order/route";
import * as previewRoute from "@/app/api/admin/users/[id]/launcher/route";
import * as summaryRoute from "@/app/api/launcher/summary/[module]/route";
import * as reportsRoute from "@/app/api/launcher/reports/route";
import * as customersRoute from "@/app/api/launcher/customers/route";
import * as accountsDeskRoute from "@/app/api/launcher/accounts-desk/route";
import * as jarRoute from "@/app/api/launcher/jar/route";
import * as superLauncherRoute from "@/app/api/super/tenants/[id]/launcher/route";
import * as superSummaryRoute from "@/app/api/super/tenants/[id]/summary/[module]/route";
import * as modulesRoute from "@/app/api/super/modules/route";
import * as moduleRoute from "@/app/api/super/modules/[id]/route";
import * as moduleSecretRoute from "@/app/api/super/modules/[id]/secret/route";
import * as exchangeRoute from "@/app/api/sso/exchange/route";
import * as statusRoute from "@/app/api/m/tenants/[tid]/users/[uid]/status/route";
import * as businessRoute from "@/app/api/admin/business/route";
import * as ssoStart from "@/app/sso/start/route";
import { safeNext } from "@/lib/safe-next";
import { sha256 } from "@/server/crypto";
import { applyTileOrder, decideTiles, landingFor, type ModuleAvailability, type Tile } from "@/server/launcher";
import { schema, withTenant } from "@/server/db";
import { plantBrandColor } from "@/server/brand";
import { publicJwks, signPlatformToken } from "@/server/sso";
import { asOwner, call, makePlant, makeStaff, makeSuperAdmin, type Handler } from "./helpers";

const LAB_SECRET = "lab-module-test-secret";
const STOCK_SECRET = "stock-module-test-secret";
const basic = (id: string, secret: string) => ({ authorization: "Basic " + btoa(`${id}:${secret}`) });

// ---------- a fake module app answering /api/plantops/summary ----------
let fake: Server;
let fakeUrl: string;
let behaviour: "ok" | "slow" | "error" | "junk" = "ok";
let lastRequest: SummaryRequestPayload | null = null;

beforeAll(async () => {
  fake = createServer(async (req, res) => {
    const moduleId = req.headers.host?.startsWith("127.0.0.1") ? "lab_records" : "floor_stock";
    try {
      lastRequest = await verifySummaryRequest(req.headers.authorization, { audience: moduleId, keys: { jwks: publicJwks() } });
    } catch {
      res.writeHead(401);
      return res.end();
    }
    if (behaviour === "slow") await new Promise((r) => setTimeout(r, 4000));
    if (behaviour === "error") {
      res.writeHead(500);
      return res.end();
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(behaviour === "junk" ? JSON.stringify({ badges: "lots" }) : JSON.stringify({ badges: [{ text: `${lastRequest.view}: 3 held today`, tone: "warn" }] }));
  });
  await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));
  fakeUrl = `http://127.0.0.1:${(fake.address() as { port: number }).port}`;
  await asOwner("update platform.modules set base_url = $1, client_secret_hash = $2, status = 'active' where id = 'lab_records'", [fakeUrl, sha256(LAB_SECRET)]);
  // Floor Stock: same fake app reached as "localhost" (so the fake can tell the two modules apart)
  await asOwner("update platform.modules set base_url = $1, client_secret_hash = $2, status = 'active' where id = 'floor_stock'", [
    fakeUrl.replace("127.0.0.1", "localhost"),
    sha256(STOCK_SECRET),
  ]);
  await asOwner("update platform.modules set base_url = null, client_secret_hash = null, status = 'active' where id = 'preventive_mgmt'");
});

afterAll(async () => {
  await asOwner("update platform.modules set status = 'active' where status = 'disabled'");
  await new Promise<void>((r) => fake.close(() => r()));
});

const avail = (id: string, ready = true): ModuleAvailability => ({ id, status: "active", baseUrl: ready ? "http://x" : null, clientSecretHash: ready ? "h" : null });

describe("tile rules (decideTiles / landingFor)", () => {
  const all = [avail("lab_records"), avail("floor_stock"), avail("preventive_mgmt", false), avail("amc"), avail("attendance_salary"), avail("marketing_contacts")];

  it("owner: enabled modules open (or off if not set up), the rest locked; AMC locked as add-on", () => {
    const tiles = decideTiles(["tenant_admin"], ["lab_records", "floor_stock", "preventive_mgmt"], all);
    expect(tiles.map((t) => [t.module, t.state, t.locked_reason])).toEqual([
      ["lab_records", "open", undefined],
      ["floor_stock", "open", undefined],
      ["preventive_mgmt", "off", undefined],
      ["document_store", "locked", "not_enabled"],
      ["complaint_box", "locked", "not_enabled"],
      ["order_capture", "locked", "not_enabled"],
      ["amc", "locked", "addon"],
      ["attendance_salary", "locked", "not_enabled"],
      ["job_applications", "locked", "not_enabled"],
      ["marketing_contacts", "locked", "not_enabled"],
    ]);
    expect(tiles.every((t) => t.view === "owner")).toBe(true);
    expect(landingFor(["tenant_admin"], tiles)).toBe("launcher");
  });

  it("lab-only staff: just Lab Records, no locked tiles, lands straight in it", () => {
    const tiles = decideTiles(["lab_technician"], ["lab_records", "floor_stock"], all);
    expect(tiles).toEqual([{ module: "lab_records", state: "open", view: "staff" }]);
    expect(landingFor(["lab_technician"], tiles)).toBe("lab_records");
  });

  it("multi-role staff see their tiles; a staff member whose only module is off sees the launcher", () => {
    const multi = decideTiles(["lab_technician", "store_keeper"], ["lab_records", "floor_stock"], all);
    expect(multi.map((t) => t.module)).toEqual(["lab_records", "floor_stock"]);
    expect(landingFor(["lab_technician", "store_keeper"], multi)).toBe("launcher");
    const off = decideTiles(["maintenance_technician"], ["preventive_mgmt"], all);
    expect(off).toEqual([{ module: "preventive_mgmt", state: "off", view: "staff" }]);
    expect(landingFor(["maintenance_technician"], off)).toBe("launcher");
  });

  it("plant staff = employee (owner, 2026-10-15): only Attendance & Salary; work modules need their own role", () => {
    expect(decideTiles(["plant_staff"], ["lab_records", "floor_stock", "document_store", "complaint_box"], all)).toEqual([]);
    expect(decideTiles(["plant_staff"], ["floor_stock", "attendance_salary"], all).map((t) => t.module)).toEqual(["attendance_salary"]);
    const keeper = decideTiles(["plant_staff", "store_keeper"], ["lab_records", "floor_stock", "document_store"], all);
    expect(keeper.map((t) => t.module)).toEqual(["floor_stock"]);
    expect(landingFor(["plant_staff", "store_keeper"], keeper)).toBe("floor_stock");
  });

  it("complaint desk only: lands straight in Complaint Box; with a second working role, the launcher", () => {
    const cb = [...all, avail("complaint_box")];
    const one = decideTiles(["complaint_desk"], ["floor_stock", "complaint_box"], cb);
    expect(one).toEqual([{ module: "complaint_box", state: "open", view: "staff" }]);
    expect(landingFor(["complaint_desk"], one)).toBe("complaint_box");
    const two = decideTiles(["complaint_desk", "store_keeper"], ["floor_stock", "complaint_box"], cb);
    expect(two.map((t) => t.module)).toEqual(["floor_stock", "complaint_box"]);
    expect(landingFor(["complaint_desk", "store_keeper"], two)).toBe("launcher");
  });

  it("order desk only: lands straight in Order Capture; plant staff get only its (view-only) tile", () => {
    const oc = [...all, avail("order_capture")];
    const one = decideTiles(["order_desk"], ["floor_stock", "order_capture"], oc);
    expect(one).toEqual([{ module: "order_capture", state: "open", view: "staff" }]);
    expect(landingFor(["order_desk"], one)).toBe("order_capture");
    const two = decideTiles(["order_desk", "store_keeper"], ["floor_stock", "order_capture"], oc);
    expect(two.map((t) => t.module)).toEqual(["floor_stock", "order_capture"]);
    expect(landingFor(["order_desk", "store_keeper"], two)).toBe("launcher");
    const general = decideTiles(["plant_staff"], ["floor_stock", "order_capture"], oc);
    expect(general.map((t) => t.module)).toEqual(["order_capture"]);
    expect(landingFor(["plant_staff"], general)).toBe("order_capture");
    expect(decideTiles(["plant_staff", "order_desk"], ["floor_stock", "order_capture"], oc).map((t) => t.module)).toEqual(["order_capture"]);
  });

  it("an owner who is also lab staff still gets the owner view and the launcher", () => {
    const tiles = decideTiles(["tenant_admin", "lab_technician"], ["lab_records"], all);
    expect(tiles[0]).toMatchObject({ module: "lab_records", view: "owner" });
    expect(landingFor(["tenant_admin", "lab_technician"], tiles)).toBe("launcher");
  });
});

describe("GET /api/launcher", () => {
  let A: Awaited<ReturnType<typeof makePlant>>;
  let lab: Awaited<ReturnType<typeof makeStaff>>;
  let multi: Awaited<ReturnType<typeof makeStaff>>;
  beforeAll(async () => {
    A = await makePlant({ modules: ["lab_records", "floor_stock", "preventive_mgmt"], maxUsers: 10 });
    lab = await makeStaff(A, "lab", ["lab_technician"]);
    multi = await makeStaff(A, "multi", ["lab_technician", "store_keeper"]);
  });

  it("owner: tiles + plan card (Growth, 3 of 10, users 3/10)", async () => {
    const res = await call(launcherRoute.GET as Handler, { cookie: A.adminCookie });
    expect(res.status).toBe(200);
    expect(res.body.landing).toBe("launcher");
    expect(res.body.tiles.filter((t: { state: string }) => t.state === "locked")).toHaveLength(7);
    expect(res.body.plan_summary).toMatchObject({ plan_name: "Growth", modules_enabled: 3, modules_total: 10, users_active: 3, max_users: 10 });
    expect(res.body.plant).toMatchObject({ code: A.code, logo_url: null });
  });

  it("lab staff: one tile, lands in Lab Records, no plan details", async () => {
    const res = await call(launcherRoute.GET as Handler, { cookie: lab.cookie });
    expect(res.body.tiles).toEqual([{ module: "lab_records", state: "open", view: "staff" }]);
    expect(res.body.landing).toBe("lab_records");
    expect(res.body.plan_summary).toBeNull();
  });

  it("multi-role staff: two tiles, launcher", async () => {
    const res = await call(launcherRoute.GET as Handler, { cookie: multi.cookie });
    expect(res.body.tiles.map((t: { module: string }) => t.module)).toEqual(["lab_records", "floor_stock"]);
    expect(res.body.landing).toBe("launcher");
  });

  it("not logged in -> 401", async () => {
    expect((await call(launcherRoute.GET as Handler)).status).toBe(401);
  });

  it("owner's preview of a person's home screen = that person's own launcher; owners only, own plant only", async () => {
    for (const person of [lab, multi]) {
      const own = await call(launcherRoute.GET as Handler, { cookie: person.cookie });
      const res = await call(previewRoute.GET as Handler, { cookie: A.adminCookie, params: { id: person.userId } });
      expect(res.status).toBe(200);
      expect(res.body.tiles).toEqual(own.body.tiles);
      expect(res.body.landing).toBe(own.body.landing);
      expect(res.body.user.status).toBe("active");
    }
    // staff can't preview anyone; another plant's owner gets 404
    expect((await call(previewRoute.GET as Handler, { cookie: multi.cookie, params: { id: lab.userId } })).status).toBe(403);
    const B = await makePlant({ modules: ["lab_records"] });
    expect((await call(previewRoute.GET as Handler, { cookie: B.adminCookie, params: { id: lab.userId } })).status).toBe(404);
  });

  describe("live tile numbers", () => {
    const summary = (cookie: string, module: string) => call(summaryRoute.GET as Handler, { cookie, params: { module } });

    it("owner gets the owner view's numbers, straight from the module, with a valid signed request", async () => {
      behaviour = "ok";
      const res = await summary(A.adminCookie, "lab_records");
      expect(res.body).toEqual({ state: "ok", badges: [{ text: "owner: 3 held today", tone: "warn" }] });
      expect(lastRequest).toMatchObject({ purpose: "summary", tenant_id: A.tenantId, view: "owner", aud: "lab_records" });
      expect(lastRequest!.exp - lastRequest!.iat).toBe(60);
    });

    it("staff get the staff view", async () => {
      expect((await summary(lab.cookie, "lab_records")).body.badges[0].text).toBe("staff: 3 held today");
    });

    it("staff cannot ask for a module they can't open; unknown module -> 404", async () => {
      expect((await summary(lab.cookie, "floor_stock")).status).toBe(403);
      expect((await summary(lab.cookie, "nope")).status).toBe(404);
    });

    it.each(["error", "junk", "slow"] as const)("module answers %s -> 'unavailable', launcher keeps working", async (b) => {
      behaviour = b;
      expect((await summary(A.adminCookie, "lab_records")).body).toEqual({ state: "unavailable" });
      behaviour = "ok";
    }, 10_000);

    it("module not set up -> 'unavailable' without calling anything", async () => {
      expect((await summary(A.adminCookie, "preventive_mgmt")).body).toEqual({ state: "unavailable" });
    });
  });
});

describe("token separation", () => {
  it("a summary request token is never accepted as a login token (and the reverse)", async () => {
    const keys = { jwks: publicJwks() };
    const summaryToken = await signPlatformToken({ purpose: "summary", tenant_id: crypto.randomUUID(), view: "owner" }, "lab_records", 60);
    await expect(verifyToken(summaryToken, { audience: "lab_records", keys })).rejects.toThrow();
    const login = await signPlatformToken(
      { tenant_id: crypto.randomUUID(), user_id: crypto.randomUUID(), roles: ["tenant_admin"], enabled_modules: ["lab_records"] },
      "lab_records",
      900,
    );
    await expect(verifySummaryRequest(`Bearer ${login}`, { audience: "lab_records", keys })).rejects.toThrow();
    await expect(verifySummaryRequest(`Bearer ${summaryToken}`, { audience: "floor_stock", keys })).rejects.toThrow();
  });
});

describe("direct link: /sso/start", () => {
  let P: Awaited<ReturnType<typeof makePlant>>;
  let lab: Awaited<ReturnType<typeof makeStaff>>;
  beforeAll(async () => {
    P = await makePlant({ modules: ["lab_records", "floor_stock"] });
    lab = await makeStaff(P, "lab", ["lab_technician"]);
  });

  async function start(query: string, cookie?: string) {
    const res = await ssoStart.GET(new Request(`http://localhost/sso/start?${query}`, { headers: cookie ? { cookie } : {} }));
    return { status: res.status, location: res.headers.get("location") ?? "" };
  }

  it("logged in + allowed -> straight to the module with a one-time code that works", async () => {
    const r = await start("module=lab_records&next=%2Fbatches%2F12", lab.cookie);
    expect(r.status).toBe(302);
    const target = new URL(r.location);
    expect(target.origin + target.pathname).toBe(`${fakeUrl}/sso/callback`);
    expect(target.searchParams.get("next")).toBe("/batches/12");
    const ex = await call(exchangeRoute.POST as Handler, { headers: basic("lab_records", LAB_SECRET), body: { code: target.searchParams.get("code") } });
    expect(ex.status).toBe(200);
  });

  it("not logged in -> login page, coming back here afterwards", async () => {
    const r = await start("module=lab_records&next=%2Fx");
    expect(r.location).toBe(`/login?next=${encodeURIComponent("/sso/start?module=lab_records&next=%2Fx")}`);
  });

  it("not allowed, unknown module, or unsafe next", async () => {
    expect((await start("module=floor_stock", lab.cookie)).location).toBe("/sso/blocked?module=floor_stock&reason=no_access");
    expect((await start("module=nope", lab.cookie)).location).toBe("/sso/blocked?reason=unknown");
    const r = await start("module=lab_records&next=%2F%2Fevil.com", lab.cookie);
    expect(new URL(r.location).searchParams.get("next")).toBeNull(); // unsafe next dropped
  });

  it.each(["//evil.com", "https://evil.com", "/\\evil.com", "javascript:alert(1)", "evil", "", "/ok path"])("safeNext rejects %j", (v) => {
    expect(safeNext(v)).toBeNull();
  });
  it("safeNext keeps a normal path", () => {
    expect(safeNext("/sso/start?module=lab_records&next=%2Fb")).toBe("/sso/start?module=lab_records&next=%2Fb");
  });
});

describe("super_admin Modules screen", () => {
  let sa: Awaited<ReturnType<typeof makeSuperAdmin>>;
  let P: Awaited<ReturnType<typeof makePlant>>;
  let lab: Awaited<ReturnType<typeof makeStaff>>;
  beforeAll(async () => {
    sa = await makeSuperAdmin();
    P = await makePlant({ modules: ["lab_records", "floor_stock"] });
    lab = await makeStaff(P, "lab", ["lab_technician"]);
  });
  const patch = (id: string, body: unknown) => call(moduleRoute.PATCH as Handler, { cookie: sa.cookie, method: "PATCH", body, params: { id } });

  it("lists all ten modules with their state; owner/staff are refused", async () => {
    const res = await call(modulesRoute.GET as Handler, { cookie: sa.cookie });
    expect(res.body.map((m: { id: string }) => m.id)).toEqual(["lab_records", "document_store", "floor_stock", "complaint_box", "order_capture", "preventive_mgmt", "amc", "attendance_salary", "job_applications", "marketing_contacts"]);
    expect(res.body[0]).toMatchObject({ base_url: fakeUrl, secret_set: true, status: "active", ready: true });
    expect(JSON.stringify(res.body)).not.toContain(sha256(LAB_SECRET)); // never the hash
    expect((await call(modulesRoute.GET as Handler, { cookie: P.adminCookie })).status).toBe(401);
    expect((await call(moduleSecretRoute.POST as Handler, { cookie: lab.cookie, body: {}, params: { id: "amc" } })).status).toBe(401);
  });

  it.each(["ftp://x.com", "https://x.com/path", "https://user:pw@x.com", "not a url"])("refuses module URL %j", async (u) => {
    expect((await patch("amc", { base_url: u })).status).toBe(400);
  });

  it("sets a URL (trailing slash removed) and clears it again", async () => {
    expect((await patch("amc", { base_url: "https://amc.example.com/" })).body.base_url).toBe("https://amc.example.com");
    expect((await patch("amc", { base_url: null })).body.base_url).toBeNull();
  });

  it("new secret works for the module, the old one stops at once", async () => {
    const r = await call(moduleSecretRoute.POST as Handler, { cookie: sa.cookie, body: {}, params: { id: "floor_stock" } });
    expect(r.status).toBe(200);
    const fresh = r.body.client_secret as string;
    const status = (secret: string) =>
      call(statusRoute.GET as Handler, { headers: basic("floor_stock", secret), params: { tid: P.tenantId, uid: lab.userId } });
    expect((await status(STOCK_SECRET)).status).toBe(401);
    expect((await status(fresh)).status).toBe(200);
    await asOwner("update platform.modules set client_secret_hash = $1 where id = 'floor_stock'", [sha256(STOCK_SECRET)]);
  });

  it("switch off: tile off, direct link refused, module's own calls refused; switch on restores it", async () => {
    expect((await patch("lab_records", { status: "disabled" })).body).toMatchObject({ status: "disabled", ready: false });
    const tiles = (await call(launcherRoute.GET as Handler, { cookie: P.adminCookie })).body.tiles;
    expect(tiles.find((t: { module: string }) => t.module === "lab_records").state).toBe("off");
    const r = await ssoStart.GET(new Request("http://localhost/sso/start?module=lab_records", { headers: { cookie: lab.cookie } }));
    expect(r.headers.get("location")).toBe("/sso/blocked?module=lab_records&reason=unavailable");
    const st = await call(statusRoute.GET as Handler, { headers: basic("lab_records", LAB_SECRET), params: { tid: P.tenantId, uid: lab.userId } });
    expect(st.status).toBe(401); // module's users drop out at their next 5-minute re-check
    expect((await patch("lab_records", { status: "active" })).body.ready).toBe(true);
  });

  it("every change is in the audit log", async () => {
    const { rows } = await asOwner<{ action: string }>("select action from platform.audit_log where actor = $1", [`super_admin:${sa.id}`]);
    expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(["module.updated", "module.secret_rotated"]));
  });

  describe("plant dashboard", () => {
    it("shows the chosen plant's owner view with live numbers", async () => {
      behaviour = "ok";
      const v = await call(superLauncherRoute.GET as Handler, { cookie: sa.cookie, params: { id: P.tenantId } });
      expect(v.body.plant.code).toBe(P.code);
      expect(v.body.tiles.filter((t: { state: string }) => t.state === "open").map((t: { module: string }) => t.module)).toEqual(["lab_records", "floor_stock"]);
      expect(v.body.plan_summary.modules_enabled).toBe(2);
      const s = await call(superSummaryRoute.GET as Handler, { cookie: sa.cookie, params: { id: P.tenantId, module: "lab_records" } });
      expect(s.body.badges[0].text).toBe("owner: 3 held today");
      expect(lastRequest!.tenant_id).toBe(P.tenantId);
    });

    it("refuses a module not in that plant's plan, and non-super users", async () => {
      expect((await call(superSummaryRoute.GET as Handler, { cookie: sa.cookie, params: { id: P.tenantId, module: "amc" } })).status).toBe(403);
      expect((await call(superLauncherRoute.GET as Handler, { cookie: P.adminCookie, params: { id: P.tenantId } })).status).toBe(401);
    });
  });
});

describe("plant brand colour", () => {
  it("palette: darker hover, readable text (white on dark colours, dark on light ones)", () => {
    expect(brandPalette("#1d4ed8")).toMatchObject({ brand: "#1d4ed8", contrast: "#ffffff" });
    expect(brandPalette("#facc15").contrast).toBe("#0f172a"); // yellow -> dark text
    expect(brandPalette("#ffffff").contrast).toBe("#0f172a");
    expect(brandPalette("#000000").contrast).toBe("#ffffff");
    expect(brandPalette("#0e7490").hover).toBe("#0c637a");
    expect(brandPalette("not-a-colour").brand).toBe("#1d4ed8"); // falls back to PlantOps blue
    expect(brandPalette(null).brand).toBe("#1d4ed8");
  });

  it("each plant gets only its own colour", async () => {
    const A = await makePlant();
    const B = await makePlant();
    await call(businessRoute.PATCH as Handler, { cookie: A.adminCookie, method: "PATCH", body: { brand_color: "#0e7490" } });
    expect(await plantBrandColor(A.tenantId)).toBe("#0e7490");
    expect(await plantBrandColor(B.tenantId)).toBeNull();
  });
});

// ---------- "Arrange tiles": each person's own order (owner, 2026-11-01) ----------
describe("tile order", () => {
  const t = (module: string, state: "open" | "off" | "locked" = "open") => ({ module, state, view: "owner" }) as Tile;

  it("listed modules first in the person's order, the rest in the usual order, locked always last", () => {
    const usual = [t("lab_records"), t("document_store"), t("floor_stock", "off"), t("order_capture"), t("amc", "locked")];
    expect(applyTileOrder(usual, ["amc", "order_capture", "floor_stock"]).map((x) => x.module)).toEqual([
      "order_capture",
      "floor_stock",
      "lab_records",
      "document_store",
      "amc",
    ]);
    expect(applyTileOrder(usual, null)).toEqual(usual);
  });

  let A: Awaited<ReturnType<typeof makePlant>>;
  let B: Awaited<ReturnType<typeof makePlant>>;
  let multi: Awaited<ReturnType<typeof makeStaff>>;
  beforeAll(async () => {
    A = await makePlant({ modules: ["lab_records", "floor_stock", "preventive_mgmt"], maxUsers: 10 });
    B = await makePlant({ modules: ["lab_records", "floor_stock"], maxUsers: 10 });
    multi = await makeStaff(A, "order", ["lab_technician", "store_keeper"]);
  });
  const modulesOf = async (cookie: string) =>
    (await call(launcherRoute.GET as Handler, { cookie })).body.tiles.map((x: { module: string }) => x.module);

  it("the owner saves an order; it comes back on the next load, only for them", async () => {
    const res = await call(orderRoute.PUT as Handler, { method: "PUT", cookie: A.adminCookie, body: { modules: ["floor_stock", "lab_records"] } });
    expect(res.status).toBe(200);
    expect((await modulesOf(A.adminCookie)).slice(0, 2)).toEqual(["floor_stock", "lab_records"]);
    expect(await modulesOf(multi.cookie)).toEqual(["lab_records", "floor_stock"]); // staff keep their own (usual) order
    expect((await modulesOf(B.adminCookie)).slice(0, 2)).toEqual(["lab_records", "floor_stock"]); // other plant untouched
  });

  it("modules the person can't open are dropped; an empty list = the usual order again", async () => {
    const res = await call(orderRoute.PUT as Handler, { method: "PUT", cookie: multi.cookie, body: { modules: ["amc", "floor_stock"] } });
    expect(res.body).toEqual({ modules: ["floor_stock"] });
    expect(await modulesOf(multi.cookie)).toEqual(["floor_stock", "lab_records"]);
    await call(orderRoute.PUT as Handler, { method: "PUT", cookie: multi.cookie, body: { modules: [] } });
    expect(await modulesOf(multi.cookie)).toEqual(["lab_records", "floor_stock"]);
  });

  it("unknown modules -> 400; not logged in -> 401", async () => {
    expect((await call(orderRoute.PUT as Handler, { method: "PUT", cookie: A.adminCookie, body: { modules: ["nope"] } })).status).toBe(400);
    expect((await call(orderRoute.PUT as Handler, { method: "PUT", body: { modules: [] } })).status).toBe(401);
  });

  it("one plant can never see another plant's saved order (RLS)", async () => {
    const rows = await withTenant(B.tenantId, (tx) => tx.select().from(schema.tileOrder));
    expect(rows).toEqual([]);
  });
});

describe("Reports card (owner only; docs/REPORTS_PHASE_PLAN.md)", () => {
  it("owners of a plant with Order Capture get its number; staff, and plants without Order Capture, are refused", async () => {
    const P = await makePlant({ modules: ["order_capture"] });
    const desk = await makeStaff(P, "desk", ["order_desk"]);
    const reports = (cookie: string) => call(reportsRoute.GET as Handler, { cookie });
    await asOwner("update platform.modules set base_url = null, client_secret_hash = null where id = 'order_capture'");
    expect((await reports(P.adminCookie)).body).toEqual({ state: "unavailable" }); // Order Capture not set up here
    expect((await reports(desk.cookie)).status).toBe(403);
    const noOrders = await makePlant({ modules: ["lab_records"] });
    expect((await reports(noOrders.adminCookie)).status).toBe(403);
  });

  it("the Customers card follows the same rules (owners only, Sales in the plan)", async () => {
    const P = await makePlant({ modules: ["order_capture"] });
    const desk = await makeStaff(P, "desk", ["order_desk"]);
    const card = (cookie: string) => call(customersRoute.GET as Handler, { cookie });
    await asOwner("update platform.modules set base_url = null, client_secret_hash = null where id = 'order_capture'");
    expect((await card(P.adminCookie)).body).toEqual({ state: "unavailable" });
    expect((await card(desk.cookie)).status).toBe(403);
    const noOrders = await makePlant({ modules: ["lab_records"] });
    expect((await card(noOrders.adminCookie)).status).toBe(403);
  });

  it("the Accounts desk card: owners, Accounts and Marketing staff only, Sales in the plan", async () => {
    const P = await makePlant({ modules: ["order_capture"] });
    const acc = await makeStaff(P, "acc", ["accounts"]);
    const mkt = await makeStaff(P, "mkt", ["order_desk", "marketing_staff"]);
    const desk = await makeStaff(P, "desk", ["order_desk"]);
    const card = (cookie: string) => call(accountsDeskRoute.GET as Handler, { cookie });
    await asOwner("update platform.modules set base_url = null, client_secret_hash = null where id = 'order_capture'");
    expect((await card(P.adminCookie)).body).toEqual({ state: "unavailable" });
    expect((await card(acc.cookie)).body).toEqual({ state: "unavailable" });
    expect((await card(mkt.cookie)).body).toEqual({ state: "unavailable" }); // view-only desk (owner, 2026-12-09)
    expect((await card(desk.cookie)).status).toBe(403);
    const noOrders = await makePlant({ modules: ["lab_records"] });
    expect((await card(noOrders.adminCookie)).status).toBe(403);
  });

  it("the 20 L card: the same people as the Accounts desk card, Sales in the plan (v0.116.0)", async () => {
    const P = await makePlant({ modules: ["order_capture"] });
    const acc = await makeStaff(P, "acc", ["accounts"]);
    const mkt = await makeStaff(P, "mkt", ["order_desk", "marketing_staff"]);
    const desk = await makeStaff(P, "desk", ["order_desk"]);
    const card = (cookie: string) => call(jarRoute.GET as Handler, { cookie });
    await asOwner("update platform.modules set base_url = null, client_secret_hash = null where id = 'order_capture'");
    expect((await card(P.adminCookie)).body).toEqual({ state: "unavailable" });
    expect((await card(acc.cookie)).body).toEqual({ state: "unavailable" });
    expect((await card(mkt.cookie)).body).toEqual({ state: "unavailable" }); // look only (owner, 2026-12-19)
    expect((await card(desk.cookie)).status).toBe(403);
    const noOrders = await makePlant({ modules: ["lab_records"] });
    expect((await card(noOrders.adminCookie)).status).toBe(403);
  });

  it("Marketing staff get the Customers card too (v0.46.1); never the Reports card", async () => {
    const P = await makePlant({ modules: ["order_capture"] });
    const mkt = await makeStaff(P, "mitu", ["order_desk", "marketing_staff"]);
    await asOwner("update platform.modules set base_url = null, client_secret_hash = null where id = 'order_capture'");
    expect((await call(customersRoute.GET as Handler, { cookie: mkt.cookie })).body).toEqual({ state: "unavailable" });
    expect((await call(reportsRoute.GET as Handler, { cookie: mkt.cookie })).status).toBe(403);
  });
});
