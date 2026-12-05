// Month plan (v0.99.0, docs/MONTH_PLAN_PHASE_PLAN.md; owner 2026-12-05): owner and Supervisor plan who works which day;
// days gone by show who came and are compared with the plan. Only for planning: never attendance or salary.
// December 2026: the 1st is a Tuesday, Fridays are 4, 11, 18, 25. "Now" is Thursday 10 December, 12:00 IST.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { describeChange } from "@/lib/changes";
import { copyTargets, editableDay, flagFor, weeklyOffWeekdays } from "@/lib/plan";
import { copyWeeklyOffs, minOnDutyFor, monthPlan, saveMinOnDuty, setPlanDays } from "@/server/plan";
import { recentChanges } from "@/server/audit";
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
const jan = (n: number) => `2027-01-${String(n).padStart(2, "0")}`;

function setup() {
  const p = plant();
  const gaja = atUser(p.tenantId, ["plant_staff"], "Gaja");
  const sunil = atUser(p.tenantId, ["supervisor"], "Sunil");
  const ramesh = atUser(p.tenantId, ["office_staff"], "Ramesh");
  platform.contacts = [...contactsFor(p.owner, p.worker, gaja, sunil, ramesh)];
  return { p, gaja, sunil, ramesh };
}

/** A full day at the plant (09:00-17:00) for `u` on a December date. */
async function cameIn(u: ReturnType<typeof plant>["worker"], n: number) {
  await markAt(u, "in", `${dec(n)} 09:00`);
  await markAt(u, "out", `${dec(n)} 17:00`);
}

describe("the rules (lib/plan.ts)", () => {
  it("compares a day gone by only when the month has a plan", () => {
    expect(flagFor("working", "absent", true)).toBe("unplanned_absence");
    expect(flagFor("weekly_off", "present", true)).toBe("came_on_off");
    expect(flagFor("leave", "short", true)).toBe("came_on_off");
    expect(flagFor("leave", "absent", true)).toBeNull(); // leave as told
    expect(flagFor("working", "present", true)).toBeNull();
    expect(flagFor("working", "absent", false)).toBeNull(); // no plan this month: nothing to compare
  });

  it("can be changed from today up to the end of the month after next", () => {
    expect(editableDay(dec(9), dec(10))).toBe(false);
    expect(editableDay(dec(10), dec(10))).toBe(true);
    expect(editableDay("2027-02-28", dec(10))).toBe(true);
    expect(editableDay("2027-03-01", dec(10))).toBe(false);
  });

  it("copies weekly offs by weekday, keeping planned leaves and holidays", () => {
    const wd = weeklyOffWeekdays(new Map([[dec(4), "weekly_off"], [dec(11), "weekly_off"], [dec(15), "leave"]]));
    expect([...wd]).toEqual([4]); // Friday only; a leave is a date, never copied
    expect(copyTargets("2027-01", dec(10), wd, new Map([[jan(8), "leave"]]))).toEqual([jan(1), jan(15), jan(22), jan(29)]);
    // this month: only today and later
    expect(copyTargets("2026-12", dec(10), wd, new Map())).toEqual([dec(11), dec(18), dec(25)]);
  });
});

describe("who may see and change the plan", () => {
  it("owner and Supervisor plan; support reads; everyone else is 'not found'", async () => {
    const { p, gaja, sunil, ramesh } = setup();
    const input = { user_id: gaja.userId, days: [dec(20)], kind: "leave" as const, note: "village festival" };
    expect(await setPlanDays(p.owner, input, NOW)).toEqual({ changed: 1 });
    expect(await setPlanDays(sunil, { ...input, days: [dec(21)] }, NOW)).toEqual({ changed: 1 });
    expect((await monthPlan(sunil, "2026-12", NOW)).people.map((x) => x.name)).toEqual(["Gaja", "Ramu"]);
    expect((await monthPlan(p.support, "2026-12", NOW)).canEdit).toBe(false);
    expect(await refusal(() => setPlanDays(p.support, input, NOW))).toMatchObject({ status: 403 });
    for (const u of [ramesh, p.worker, p.keeper]) {
      expect((await refusal(() => monthPlan(u, "2026-12", NOW))).status, u.name).toBe(404);
      expect((await refusal(() => setPlanDays(u, input, NOW))).status, u.name).toBe(404);
    }
  });

  it("only for Plant staff, only days today or later, never too far ahead", async () => {
    const { p, gaja, sunil } = setup();
    const base = { user_id: gaja.userId, kind: "weekly_off" as const };
    expect((await refusal(() => setPlanDays(p.owner, { ...base, days: [dec(9)] }, NOW))).status).toBe(400);
    expect((await refusal(() => setPlanDays(p.owner, { ...base, days: ["2027-03-01"] }, NOW))).status).toBe(400);
    expect((await refusal(() => setPlanDays(p.owner, { ...base, user_id: sunil.userId, days: [dec(20)] }, NOW))).status).toBe(404); // a Supervisor alone isn't tracked
    expect((await refusal(() => setPlanDays(p.owner, { ...base, kind: "working", note: "x", days: [dec(20)] }, NOW))).status).toBe(400);
    for (const m of ["2025-12", "2027-03", "2026-13"]) expect((await refusal(() => monthPlan(p.owner, m, NOW))).status, m).toBe(404);
  });
});

describe("saving: append-only, newest wins, the same again saves nothing", () => {
  it("keeps every change as a row and the newest is the plan", async () => {
    const { p, gaja, sunil } = setup();
    const base = { user_id: gaja.userId, days: [dec(20)] };
    await setPlanDays(p.owner, { ...base, kind: "leave", note: "told on 3 Dec" }, NOW);
    expect(await setPlanDays(sunil, { ...base, kind: "leave", note: "told on 3 Dec" }, NOW)).toEqual({ changed: 0 });
    await setPlanDays(sunil, { ...base, kind: "weekly_off" }, NOW);
    await setPlanDays(p.owner, { ...base, kind: "working" }, NOW);
    const rows = await asOwner(`select kind from attendance_salary.plan_days where tenant_id = $1 order by created_at, id`, [p.tenantId]);
    expect(rows.rows.map((r) => r.kind)).toEqual(["leave", "weekly_off", "working"]);
    const cell = (await monthPlan(p.owner, "2026-12", NOW)).people.find((x) => x.name === "Gaja")!.cells[dec(20)]!;
    expect(cell).toMatchObject({ plan: "working", note: null, past: null, editable: true });
    const changes = (await recentChanges(p.owner)).map((c) => c.text);
    expect(changes).toContain("Month plan: Gaja on Sun, 20 Dec Working → Leave (told on 3 Dec)");
    expect(changes).toContain("Month plan: Gaja on Sun, 20 Dec Leave → Weekly off");
  });

  it("the plan never touches attendance, day marks or salary", async () => {
    const { p, gaja } = setup();
    await setPlanDays(p.owner, { user_id: gaja.userId, days: [dec(20), dec(21)], kind: "leave" }, NOW);
    for (const t of ["punches", "day_marks", "person_holidays", "salary_settings", "salary_advances"]) {
      expect((await asOwner(`select count(*)::int as n from attendance_salary.${t} where tenant_id = $1`, [p.tenantId])).rows[0], t).toEqual({ n: 0 });
    }
  });
});

describe("the month: days gone by against the plan", () => {
  it("flags an absence that wasn't planned and coming in on a day off; counts on duty", async () => {
    const { p, gaja } = setup();
    // planned on 1 Dec: Gaja off on Fridays 4 and 11, leave on Mon 7
    await setPlanDays(p.owner, { user_id: gaja.userId, days: [dec(4), dec(11)], kind: "weekly_off" }, EARLY);
    await setPlanDays(p.owner, { user_id: gaja.userId, days: [dec(7)], kind: "leave", note: "wedding" }, EARLY);
    // Gaja came 1, 2, 4 (a planned off day); Ramu came 1-4, 8, 9 and was absent 7 (not planned)
    for (const n of [1, 2, 4]) await cameIn(gaja, n);
    for (const n of [1, 2, 3, 4, 8, 9]) await cameIn(p.worker, n);
    const plan = await monthPlan(p.owner, "2026-12", NOW);
    const gajaRow = plan.people.find((x) => x.name === "Gaja")!;
    const ramu = plan.people.find((x) => x.name === "Ramu")!;
    expect(gajaRow.cells[dec(4)]).toMatchObject({ plan: "weekly_off", past: "present", flag: "came_on_off", editable: false });
    expect(gajaRow.cells[dec(7)]).toMatchObject({ plan: "leave", note: "wedding", past: "absent", flag: null }); // leave as told
    expect(gajaRow.cells[dec(3)]).toMatchObject({ plan: "working", past: "absent", flag: "unplanned_absence" });
    expect(ramu.cells[dec(7)]).toMatchObject({ past: "absent", flag: "unplanned_absence" });
    expect(ramu.cells[dec(10)]).toMatchObject({ past: "not_yet", flag: null, editable: true }); // today: never flagged
    expect(gajaRow.cells[dec(11)]).toMatchObject({ plan: "weekly_off", past: null, editable: true });
    expect(plan.cameOnOff).toEqual([{ name: "Gaja", date: dec(4) }]);
    expect(plan.unplannedAbsences.filter((x) => x.date <= dec(7))).toEqual([
      { name: "Gaja", date: dec(3) },
      { name: "Gaja", date: dec(5) },
      { name: "Ramu", date: dec(5) },
      { name: "Gaja", date: dec(6) },
      { name: "Ramu", date: dec(6) },
      { name: "Ramu", date: dec(7) },
    ]);
    // on duty: days gone by = who came; days ahead = planned working
    expect(plan.onDuty[dec(4)]).toBe(2);
    expect(plan.onDuty[dec(7)]).toBe(0);
    expect(plan.onDuty[dec(11)]).toBe(1); // Gaja off
    expect(plan.onDuty[dec(12)]).toBe(2);
    expect(gajaRow).toMatchObject({ working: 28, off: 3 });
    expect(plan.minOnDuty).toBe(7);
    expect(plan.planned).toBe(true);
  });

  it("a month without a plan compares nothing (the page is then a plain register)", async () => {
    const { p } = setup();
    await cameIn(p.worker, 1);
    const plan = await monthPlan(p.owner, "2026-12", NOW);
    expect(plan.planned).toBe(false);
    expect(plan.unplannedAbsences).toEqual([]);
    expect(plan.people.find((x) => x.name === "Ramu")!.cells[dec(2)]).toMatchObject({ past: "absent", flag: null });
  });

  it("a future month has no days gone by", async () => {
    const { p } = setup();
    const plan = await monthPlan(p.owner, "2027-02", NOW);
    expect(plan.next).toBeNull();
    expect(Object.values(plan.people[0]!.cells).every((c) => c.past === null && c.editable)).toBe(true);
  });
});

describe("copy last month's weekly offs", () => {
  it("fills the same weekdays, keeps leaves, and does nothing the second time", async () => {
    const { p, gaja, sunil } = setup();
    await setPlanDays(p.owner, { user_id: gaja.userId, days: [dec(4), dec(11)], kind: "weekly_off" }, EARLY);
    await setPlanDays(sunil, { user_id: gaja.userId, days: [jan(8)], kind: "leave" }, NOW);
    expect(await copyWeeklyOffs(sunil, { month: "2027-01" }, NOW)).toEqual({ days: 4, people: 1 });
    expect(await copyWeeklyOffs(sunil, { month: "2027-01" }, NOW)).toEqual({ days: 0, people: 0 });
    const row = (await monthPlan(p.owner, "2027-01", NOW)).people.find((x) => x.name === "Gaja")!;
    expect(Object.entries(row.cells).filter(([, c]) => c.plan !== "working").map(([d, c]) => [d, c.plan])).toEqual([
      [jan(1), "weekly_off"], [jan(8), "leave"], [jan(15), "weekly_off"], [jan(22), "weekly_off"], [jan(29), "weekly_off"],
    ]);
    expect((await recentChanges(p.owner)).map((c) => c.text)).toContain("Month plan: copied weekly offs from December 2026 into January 2027 (4 days, 1 people)");
    expect((await refusal(() => copyWeeklyOffs(p.owner, { month: "2026-11" }, NOW))).status).toBe(400);
    expect((await refusal(() => copyWeeklyOffs(p.support, { month: "2027-01" }, NOW))).status).toBe(403);
  });
});

describe("minimum on duty (Settings)", () => {
  it("owner sets it or switches it off; Supervisor can't; amber days follow it", async () => {
    const { p, gaja, sunil } = setup();
    expect(await minOnDutyFor(p.owner)).toBe(7);
    await saveMinOnDuty(p.owner, { min: 2 });
    await setPlanDays(p.owner, { user_id: gaja.userId, days: [dec(20)], kind: "leave" }, NOW);
    const plan = await monthPlan(sunil, "2026-12", NOW);
    expect(plan.minOnDuty).toBe(2);
    expect(plan.onDuty[dec(20)]).toBe(1);
    await saveMinOnDuty(p.owner, { min: null });
    expect(await minOnDutyFor(p.support)).toBeNull();
    expect((await refusal(() => saveMinOnDuty(sunil, { min: 3 }))).status).toBe(403);
    expect(describeChange("settings.min_on_duty", { from: 2, to: null })).toBe("Month plan minimum on duty 2 → none");
  });
});
