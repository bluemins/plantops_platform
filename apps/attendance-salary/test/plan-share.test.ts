// Month plan shared with chosen people (v0.103.0, migration 0017; docs/MONTH_PLAN_PHASE_PLAN.md section 5b, owner
// 2026-12-06): the owner ticks "Can see Month plan" on Staff → person. A ticked person sees the plan from today on,
// view only, without notes, days gone by or the absence lists; nobody is ticked at the start; only owners see who has it.
// "Now" is Thursday 10 December 2026, 12:00 IST.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recentChanges } from "@/server/audit";
import { monthPlan, planAccess, planShareFor, setPlanDays, setPlanShare } from "@/server/plan";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asOwner, atUser, contactsFor, ist, markAt, plant, refusal } from "./helpers";

let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
});
afterAll(() => platform.close());

const NOW = ist("2026-12-10 12:00");
const EARLY = ist("2026-12-01 08:00");
const dec = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;

function setup() {
  const p = plant();
  const gaja = atUser(p.tenantId, ["plant_staff"], "Gaja");
  const sunil = atUser(p.tenantId, ["supervisor"], "Sunil");
  const ramesh = atUser(p.tenantId, ["office_staff"], "Ramesh");
  const anita = atUser(p.tenantId, ["office_staff", "plant_staff"], "Anita");
  platform.contacts = [...contactsFor(p.owner, p.worker, gaja, sunil, ramesh, anita)];
  return { p, gaja, sunil, ramesh, anita };
}

describe("the tick", () => {
  it("nobody has the plan at the start; the owner ticks and unticks; each change is a row and a Recent changes line", async () => {
    const { p, gaja } = setup();
    expect(await planAccess(gaja)).toBeNull();
    expect((await refusal(() => monthPlan(gaja, "2026-12", NOW))).status).toBe(404);
    expect(await planShareFor(p.owner, gaja.userId)).toBe(false);
    expect((await monthPlan(p.owner, "2026-12", NOW)).sharedWith).toEqual([]);

    expect(await setPlanShare(p.owner, { user_id: gaja.userId, shared: true })).toEqual({ shared: true, changed: true });
    expect(await setPlanShare(p.owner, { user_id: gaja.userId, shared: true })).toEqual({ shared: true, changed: false });
    expect(await planAccess(gaja)).toBe("shared");
    expect(await planShareFor(p.owner, gaja.userId)).toBe(true);
    expect((await monthPlan(p.owner, "2026-12", NOW)).sharedWith).toEqual(["Gaja"]);

    await setPlanShare(p.owner, { user_id: gaja.userId, shared: false });
    expect(await planAccess(gaja)).toBeNull();
    expect((await refusal(() => monthPlan(gaja, "2026-12", NOW))).status).toBe(404);

    const rows = await asOwner(`select shared from attendance_salary.plan_shares where tenant_id = $1 order by created_at, id`, [p.tenantId]);
    expect(rows.rows.map((r) => r.shared)).toEqual([true, false]);
    const changes = (await recentChanges(p.owner)).map((c) => c.text);
    expect(changes).toContain("Month plan shared with Gaja (view only)");
    expect(changes).toContain("Month plan no longer shared with Gaja");
  });

  it("only the owner ticks, only for active Plant staff", async () => {
    const { p, gaja, sunil, ramesh } = setup();
    const input = { user_id: gaja.userId, shared: true };
    expect((await refusal(() => setPlanShare(sunil, input))).status).toBe(403);
    expect((await refusal(() => setPlanShare(p.support, input))).status).toBe(403);
    for (const u of [gaja, p.worker, ramesh, p.keeper]) expect((await refusal(() => setPlanShare(u, input))).status, u.name).toBe(404);
    // a Supervisor or Office staff alone isn't on the Staff list, a store keeper has no Attendance
    for (const u of [sunil, ramesh, p.keeper]) expect((await refusal(() => setPlanShare(p.owner, { user_id: u.userId, shared: true }))).status, u.name).toBe(404);
    expect(await planShareFor(p.owner, ramesh.userId)).toBeNull();
    expect(await planShareFor(sunil, gaja.userId)).toBeNull();
  });

  it("a tick in one plant shares nothing in another", async () => {
    const a = setup();
    const aContacts = platform.contacts;
    const b = setup();
    platform.contacts = [...(aContacts ?? []), ...(platform.contacts ?? [])];
    await setPlanShare(a.p.owner, { user_id: a.gaja.userId, shared: true });
    const sameIdInB = { ...b.gaja, userId: a.gaja.userId };
    expect(await planAccess(sameIdInB)).toBeNull();
    expect((await monthPlan(b.p.owner, "2026-12", NOW)).sharedWith).toEqual([]);
  });
});

describe("what a ticked person sees", () => {
  it("today on, view only, no notes, no days gone by, no lists; only this month and the next 2", async () => {
    const { p, gaja } = setup();
    await setPlanDays(p.owner, { user_id: gaja.userId, days: [dec(7)], kind: "leave", note: "wedding" }, EARLY);
    await setPlanDays(p.owner, { user_id: p.worker.userId, days: [dec(14)], kind: "leave", note: "sister's wedding" }, EARLY);
    await setPlanDays(p.owner, { user_id: p.worker.userId, days: [dec(11)], kind: "weekly_off" }, EARLY);
    await markAt(p.worker, "in", `${dec(9)} 09:00`);
    await setPlanShare(p.owner, { user_id: gaja.userId, shared: true });

    const plan = await monthPlan(gaja, "2026-12", NOW);
    expect(plan).toMatchObject({ shared: true, canEdit: false, anyEditable: false, planned: false, minOnDuty: null, sharedWith: null, prev: null, next: "2027-01", unplannedAbsences: [], cameOnOff: [] });
    expect(plan.dates[0]).toBe(dec(10));
    expect(plan.dates.at(-1)).toBe(dec(31));
    const ramu = plan.people.find((x) => x.name === "Ramu")!;
    expect(ramu.cells[dec(14)]).toEqual({ plan: "leave", note: null, past: null, flag: null, editable: false });
    expect(ramu.cells[dec(11)]).toMatchObject({ plan: "weekly_off", note: null });
    expect(ramu.cells[dec(9)]).toBeUndefined(); // days gone by are not sent at all
    expect(JSON.stringify(plan)).not.toContain("wedding");
    expect(plan.onDuty[dec(11)]).toBe(2); // Gaja and Anita working, Ramu off
    expect(plan.onDuty[dec(9)]).toBeUndefined();

    expect((await monthPlan(gaja, "2027-01", NOW)).prev).toBe("2026-12");
    for (const m of ["2026-11", "2027-03"]) expect((await refusal(() => monthPlan(gaja, m, NOW))).status, m).toBe(404);
    expect((await refusal(() => setPlanDays(gaja, { user_id: gaja.userId, days: [dec(20)], kind: "leave" }, NOW))).status).toBe(404);

    // the owner's own view is unchanged: notes, days gone by, the absence list
    const owner = await monthPlan(p.owner, "2026-12", NOW);
    expect(owner.shared).toBe(false);
    expect(owner.people.find((x) => x.name === "Ramu")!.cells[dec(14)]!.note).toBe("sister's wedding");
    expect(owner.people.find((x) => x.name === "Ramu")!.cells[dec(9)]!.past).toBe("present");
  });

  it("Office staff who are also Plant staff can be ticked; the Supervisor keeps the full view", async () => {
    const { p, sunil, anita } = setup();
    await setPlanShare(p.owner, { user_id: anita.userId, shared: true });
    expect(await planAccess(anita)).toBe("shared");
    expect((await monthPlan(anita, "2026-12", NOW)).shared).toBe(true);
    expect(await planAccess(sunil)).toBe("full");
    expect((await monthPlan(sunil, "2026-12", NOW)).sharedWith).toBeNull(); // only owners see who has it
  });
});
