// Weekly polls that open by themselves (owner, 2026-12-19): the list's limits, the order and its restart, the opening
// window, once a week however often the job runs, off / skip / the owner's own poll, plant isolation, access, results.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POLL_BANK, bankPoll, bankQueue, nextMonday, topAnswer } from "@/lib/poll-bank";
import { recentChanges } from "@/server/audit";
import { createPoll, pollDetail, PollInput, pollsPage } from "@/server/drop/polls";
import { openWeeklyPoll, setWeekly, weeklyPolls } from "@/server/drop/weekly-polls";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, asOwner, dbError, plant, refused } from "./helpers";

let platform: FakePlatform;
const plants: string[] = [];
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
  process.env.DROP_CODE_SECRET = "s".repeat(40);
});
afterAll(async () => {
  await platform.close();
  for (const k of ["DROP_APPS", "DROP_CODE_SECRET"]) delete process.env[k];
});
const configure = () => (process.env.DROP_APPS = JSON.stringify(Object.fromEntries(plants.map((t, i) => [`app-${i}`, { tenant_id: t, brand: "Bluemins" }]))));
beforeEach(() => void configure());
function appPlant() {
  const p = plant();
  plants.push(p.tenantId);
  configure();
  return p;
}
/** India time */
const at = (day: string, time = "10:00") => new Date(`${day}T${time}:00+05:30`);
const rows = async (t: string) => (await asOwner<{ question: string; bank_key: string; bank_week: string; opens: string; closes: string }>(`select question, bank_key, bank_week::text, to_char(opens_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as opens, to_char(closes_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as closes from order_capture.polls where tenant_id = $1 order by opens_at`, [t])).rows;

describe("the list and its rules", () => {
  it("16 questions, unique keys, each one a poll the owner could publish", () => {
    expect(POLL_BANK).toHaveLength(16);
    expect(new Set(POLL_BANK.map((b) => b.key)).size).toBe(16);
    for (const { key } of POLL_BANK) {
      const b = bankPoll(key, "A brand name that is forty letters long!")!;
      expect(() => PollInput.parse({ question: b.question, choices: b.choices, other_allowed: b.other, brands: ["X"], opens_on: "2026-12-21", closes_on: "2026-12-27" }), key).not.toThrow();
      expect(new Set(b.choices.map((c) => c.toLowerCase())).size, key).toBe(b.choices.length);
      expect(JSON.stringify(b)).not.toContain("{brand}");
      expect(key).toMatch(/^[a-z0-9_]{2,40}$/);
    }
  });
  it("the order, skipping, and starting again", () => {
    const all = POLL_BANK.map((b) => b.key);
    expect(bankQueue([], new Set())).toEqual(all);
    expect(bankQueue(all.slice(0, 2), new Set([all[2]!]))[0]).toBe(all[3]);
    expect(bankQueue(all, new Set())).toEqual(all);
  });
  it("the next Monday", () => {
    expect(nextMonday("2026-12-19", 12, new Set())).toBe("2026-12-21");
    expect(nextMonday("2026-12-21", 9, new Set())).toBe("2026-12-21");
    expect(nextMonday("2026-12-21", 20, new Set())).toBe("2026-12-28");
    expect(nextMonday("2026-12-21", 11, new Set(["2026-12-21"]))).toBe("2026-12-28");
  });
  it("most said, with ties and Other last", () => {
    expect(topAnswer(["a", "b"], [])).toBeNull();
    expect(topAnswer(["a", "b"], [{ choice: -1, n: 2 }, { choice: 1, n: 2 }, { choice: 0, n: 1 }])).toEqual({ labels: ["b", "Other"], n: 2, total: 5 });
  });
});

describe("opening by itself", () => {
  it("off until switched on; Monday 10:00-20:00 only; once a week; closes when Sunday ends; next question the week after", async () => {
    const p = appPlant();
    const t = p.tenantId;
    expect(await openWeeklyPoll(t, at("2026-12-21"))).toBe(false);
    await setWeekly(p.owner, { on: true });
    for (const [d, time] of [["2026-12-20", "10:00"], ["2026-12-21", "09:59"], ["2026-12-21", "20:00"], ["2026-12-22", "10:00"]] as const) expect(await openWeeklyPoll(t, at(d, time)), `${d} ${time}`).toBe(false);
    const together = await Promise.all([1, 2, 3].map(() => openWeeklyPoll(t, at("2026-12-21"))));
    expect(together.filter(Boolean)).toHaveLength(1);
    expect(await openWeeklyPoll(t, at("2026-12-21", "15:00"))).toBe(false);
    expect(await openWeeklyPoll(t, at("2026-12-28", "10:05"))).toBe(true);
    expect(await rows(t)).toEqual([
      { question: "Which Bluemins size sells fastest in your shop?", bank_key: "size_fast", bank_week: "2026-12-21", opens: "2026-12-21 10:00", closes: "2026-12-28 00:00" },
      expect.objectContaining({ bank_key: "stock_out", bank_week: "2026-12-28", opens: "2026-12-28 10:05", closes: "2027-01-04 00:00" }),
    ]);
    await setWeekly(p.owner, { on: false });
    expect(await openWeeklyPoll(t, at("2027-01-04"))).toBe(false);
    const changes = (await recentChanges(p.owner)).map((c) => `${c.by}: ${c.text}`).join("\n");
    expect(changes).toMatch(/Sujata.*Weekly polls switched on|Weekly polls switched on/);
    expect(changes).toContain('Weekly polls (automatic): Customer app poll published: "Which Bluemins size');
    expect(changes).toContain("Weekly polls switched off");
  });

  it("a skipped question is left out until used again; the last one can't be skipped", async () => {
    const p = appPlant();
    await setWeekly(p.owner, { on: true });
    await setWeekly(p.owner, { key: "size_fast", skip: true });
    await setWeekly(p.owner, { key: "size_fast", skip: true });
    let w = (await weeklyPolls(p.owner, at("2026-12-19")))!;
    expect([w.on, w.coming.length, w.coming[0]!.key, w.coming[0]!.opens_on, w.coming[1]!.opens_on, w.skipped.map((s) => s.key)]).toEqual([true, 15, "stock_out", "2026-12-21", "2026-12-28", ["size_fast"]]);
    expect(await openWeeklyPoll(p.tenantId, at("2026-12-21"))).toBe(true);
    expect((await rows(p.tenantId))[0]!.bank_key).toBe("stock_out");
    await setWeekly(p.owner, { key: "size_fast", skip: false });
    w = (await weeklyPolls(p.owner, at("2026-12-22")))!;
    expect([w.coming[0]!.key, w.coming[0]!.opens_on, w.coming.at(-1)!.key, w.coming.at(-1)!.asked]).toEqual(["size_fast", "2026-12-28", "stock_out", 1]);
    for (const b of POLL_BANK.slice(1)) await setWeekly(p.owner, { key: b.key, skip: true });
    expect((await refused(() => setWeekly(p.owner, { key: "size_fast", skip: true }))).status).toBe(409);
    expect((await refused(() => setWeekly(p.owner, { key: "nope", skip: true }))).status).toBe(404);
  });

  it("a week with the owner's own poll gets no weekly one; a poll closed early doesn't count", async () => {
    const p = appPlant();
    await setWeekly(p.owner, { on: true });
    const own = PollInput.parse({ question: "My own question?", choices: ["a", "b"], other_allowed: false, brands: ["Bluemins"], opens_on: "2026-12-23", closes_on: "2026-12-29" });
    const { id } = await createPoll(p.owner, own, at("2026-12-19"));
    expect((await weeklyPolls(p.owner, at("2026-12-19")))!.coming[0]!.opens_on).toBe("2026-12-28");
    expect(await openWeeklyPoll(p.tenantId, at("2026-12-21"))).toBe(false);
    await asOwner(`update order_capture.polls set closed_early_at = now(), closed_early_by = gen_random_uuid(), closed_early_by_name = 'Sujata' where id = $1`, [id]);
    expect(await openWeeklyPoll(p.tenantId, at("2026-12-21", "11:00"))).toBe(true);
  });

  it("owner only (support reads); one plant's switch never opens another's; the page shows weekly, why and the top answer", async () => {
    const a = appPlant();
    const b = appPlant();
    await setWeekly(a.owner, { on: true });
    for (const u of [a.desk, a.support]) expect((await refused(() => setWeekly(u, { on: false }))).status).toBe(403);
    expect((await refused(() => weeklyPolls(a.desk))).status).toBe(403);
    expect((await weeklyPolls(a.support))!.on).toBe(true);
    expect(await openWeeklyPoll(b.tenantId, at("2026-12-21"))).toBe(false);
    expect(await openWeeklyPoll(a.tenantId, at("2026-12-21"))).toBe(true);
    const page = await pollsPage(a.owner, at("2026-12-22"));
    expect(page.polls[0]).toMatchObject({ weekly: true, state: "open", answers: 0, top: null });
    expect(await pollDetail(a.owner, page.polls[0]!.id, at("2026-12-22"))).toMatchObject({ weekly: true, why: expect.stringContaining("Production mix"), created_by: "Weekly polls (automatic)" });
    expect((await pollsPage(b.owner)).polls).toEqual([]);
  });

  it("the database: one a week, Mondays only, both columns or none", async () => {
    const t = randomUUID();
    const add = (key: string, week: string) => asApp(t, `insert into order_capture.polls (tenant_id, question, choices, brands, opens_at, closes_at, created_by, created_by_name, bank_key, bank_week) values ('${t}', 'Question?', '{a,b}', '{X}', now(), now() + interval '1 day', gen_random_uuid(), 'x', ${key}, ${week})`);
    await add("'one_a'", "'2026-12-21'");
    expect(await dbError(add("'two_b'", "'2026-12-21'"))).toMatch(/polls_one_bank_poll_a_week/);
    expect(await dbError(add("'two_b'", "'2026-12-22'"))).toMatch(/check/);
    expect(await dbError(add("'two_b'", "null"))).toMatch(/polls_bank_both/);
  });
});
