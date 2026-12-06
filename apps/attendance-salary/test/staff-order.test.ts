// Staff order (v0.101.0, migration 0016; owner 2026-12-06): the owner arranges the staff once; every Attendance list
// follows it for everyone. New people go at the end (A-Z); "Usual order" is saved as empty. Append-only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { describeChange } from "@/lib/changes";
import { inStaffOrder, isAZ } from "@/lib/staff-order";
import { recentChanges } from "@/server/audit";
import { activeEmployees, staffList } from "@/server/people";
import { monthPlan } from "@/server/plan";
import { saveStaffOrder } from "@/server/staff-order";
import { todayBoard } from "@/server/today";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, asOwner, atUser, contactsFor, dbError, ist, plant, refusal } from "./helpers";

let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
});
afterAll(() => platform.close());

const NOW = ist("2026-12-10 12:00");

function setup() {
  const p = plant(); // worker Ramu, owner + Plant staff Ravi
  const anmol = atUser(p.tenantId, ["plant_staff"], "Anmol");
  const kedar = atUser(p.tenantId, ["plant_staff"], "Kedar");
  const bindu = atUser(p.tenantId, ["plant_staff"], "bindu");
  const sunil = atUser(p.tenantId, ["supervisor"], "Sunil");
  const ramesh = atUser(p.tenantId, ["office_staff", "plant_staff"], "Ramesh");
  platform.contacts = [...contactsFor(p.owner, p.ownerWorker, p.worker, anmol, kedar, bindu, sunil, ramesh)];
  return { p, anmol, kedar, bindu, sunil, ramesh };
}
const names = (xs: readonly { name: string }[]) => xs.map((x) => x.name);

describe("the rule (lib/staff-order.ts)", () => {
  const people = [
    { userId: "a", name: "Anmol" },
    { userId: "b", name: "bindu" },
    { userId: "k", name: "Kedar" },
    { userId: "r", name: "Ramu" },
  ];
  it("listed people first in their order, everyone else after them A-Z; empty = A-Z", () => {
    expect(names(inStaffOrder(people, ["k", "r"]))).toEqual(["Kedar", "Ramu", "Anmol", "bindu"]);
    expect(names(inStaffOrder(people, []))).toEqual(["Anmol", "bindu", "Kedar", "Ramu"]);
    expect(names(inStaffOrder(people, ["gone", "r"]))).toEqual(["Ramu", "Anmol", "bindu", "Kedar"]); // someone who left is ignored
  });
  it("knows the A-Z order whatever the letter case", () => {
    expect(isAZ(["a", "b", "k", "r"], people)).toBe(true);
    expect(isAZ(["b", "a", "k", "r"], people)).toBe(false);
  });
});

describe("arranging the staff", () => {
  it("only the owner; support reads; everyone else refused", async () => {
    const { p, sunil, ramesh } = setup();
    const ids = (await activeEmployees(p.tenantId)).active.map((x) => x.userId).reverse();
    for (const u of [p.support, sunil, ramesh, p.worker, p.keeper]) expect((await refusal(() => saveStaffOrder(u, { user_ids: ids }))).status, u.name).toBeGreaterThanOrEqual(403);
    expect(await saveStaffOrder(p.owner, { user_ids: ids })).toEqual({ changed: true, usual: false });
  });

  it("every Attendance list follows it, for everyone; new people go at the end", async () => {
    const { p, anmol, kedar, bindu, sunil, ramesh } = setup();
    expect(names((await staffList(p.owner)).active)).toEqual(["Anmol", "bindu", "Kedar", "Ramesh", "Ramu", "Ravi"]); // A-Z before
    const order = [kedar, ramesh, p.worker, anmol, bindu, p.ownerWorker];
    await saveStaffOrder(p.owner, { user_ids: order.map((u) => u.userId) });
    const want = ["Kedar", "Ramesh", "Ramu", "Anmol", "bindu", "Ravi"];
    expect(names((await staffList(p.owner)).active)).toEqual(want);
    expect(names((await staffList(ramesh)).active)).toEqual(want); // Office staff see the same order
    expect(names((await monthPlan(sunil, "2026-12", NOW)).people)).toEqual(want); // and the Supervisor
    expect(names((await todayBoard(p.owner, NOW)).notMarked)).toEqual(want);
  });

  it("must name each active employee once; the A-Z order is saved as Usual; the same again saves nothing", async () => {
    const { p, anmol, kedar } = setup();
    const az = (await activeEmployees(p.tenantId)).active.map((x) => x.userId);
    expect((await refusal(() => saveStaffOrder(p.owner, { user_ids: az.slice(1) }))).status).toBe(409);
    expect((await refusal(() => saveStaffOrder(p.owner, { user_ids: [...az.slice(1), az[1]!] }))).status).toBe(400);
    expect(await saveStaffOrder(p.owner, { user_ids: az })).toEqual({ changed: false, usual: true }); // already A-Z
    const moved = [kedar.userId, ...az.filter((id) => id !== kedar.userId)];
    expect(await saveStaffOrder(p.owner, { user_ids: moved })).toEqual({ changed: true, usual: false });
    expect(await saveStaffOrder(p.owner, { user_ids: moved })).toEqual({ changed: false, usual: false });
    expect(await saveStaffOrder(p.owner, { user_ids: az })).toEqual({ changed: true, usual: true });
    const rows = await asOwner(`select cardinality(user_ids) as n from attendance_salary.staff_orders where tenant_id = $1 order by created_at, id`, [p.tenantId]);
    expect(rows.rows.map((r) => r.n)).toEqual([az.length, 0]); // append-only; Usual = empty
    expect((await staffList(p.owner)).active[0]!.userId).toBe(anmol.userId);
    const changes = (await recentChanges(p.owner)).map((c) => c.text);
    expect(changes).toContain("Staff order back to the usual order (A–Z)");
    expect(changes).toContain(`Staff order changed (${az.length} people)`);
    expect(describeChange("staff.order", { people: 3, usual: false })).toBe("Staff order changed (3 people)");
  });

  it("one plant's order never reaches another plant", async () => {
    const a = setup();
    const ids = (await activeEmployees(a.p.tenantId)).active.map((x) => x.userId).reverse();
    await saveStaffOrder(a.p.owner, { user_ids: ids });
    const b = plant();
    const seen = await asApp(b.tenantId, `select count(*)::int as n from attendance_salary.staff_orders`);
    expect(seen.rows[0]?.n).toBe(0);
    expect(await dbError(asApp(b.tenantId, `insert into attendance_salary.staff_orders (tenant_id, user_ids, created_by, created_by_name) values ('${a.p.tenantId}', '{}', gen_random_uuid(), 'X')`))).toMatch(/row-level security/);
  });
});
