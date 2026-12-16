// The owner's Activity log, Lab Records's part (docs/ACTIVITY_LOG_PHASE_PLAN.md, release 2): only the platform's "activity" ticket
// opens the endpoint; its records in the chosen India dates in plain words; corrections flagged with the reason; another
// plant's rows never.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as activityRoute } from "@/app/api/plantops/activity/route";
import { labActivity } from "@/server/activity";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, plant } from "./helpers";

const a = plant();
const b = plant();
const who = randomUUID();
const one = async (t: string, sql: string) => ((await asApp(t, sql)).rows[0] as { id: string }).id;
const ids: Record<string, string> = {};
let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
  ids.batch = await one(a.tenantId, `insert into lab_records.batches (tenant_id, batch_no, production_date, product_name, created_by, created_by_name) values ('${a.tenantId}', 'PLANT-A-1512', '2026-12-15', 'BM 1L', '${who}', 'Dillip') returning id`);
  await asApp(a.tenantId, `insert into lab_records.batch_events (tenant_id, batch_id, event, by_user, by_name, note, at) values
    ('${a.tenantId}', '${ids.batch}', 'created', '${who}', 'Dillip', null, '2026-12-15T03:00:00Z'),
    ('${a.tenantId}', '${ids.batch}', 'rejected', '${who}', 'Sujata', 'bad smell', '2026-12-15T09:00:00Z')`);
  ids.entry = await one(a.tenantId, `insert into lab_records.entries (tenant_id, form, batch_id, created_by) values ('${a.tenantId}', 'daily', '${ids.batch}', '${who}') returning id`);
  await asApp(a.tenantId, `insert into lab_records.entry_versions (tenant_id, entry_id, version, reason, verdict, tested_at, entered_by, entered_by_name, entered_at) values
    ('${a.tenantId}', '${ids.entry}', 1, null, 'pass', '2026-12-15T04:00:00Z', '${who}', 'Dillip', '2026-12-15T04:00:00Z'),
    ('${a.tenantId}', '${ids.entry}', 2, 'meter not calibrated', 'fail', '2026-12-15T04:00:00Z', '${who}', 'Dillip', '2026-12-15T05:00:00Z')`);
  await asApp(a.tenantId, `insert into lab_records.audit_log (tenant_id, actor, action, target, details, at) values ('${a.tenantId}', 'user:${who}', 'parameter.updated', null, '{"name":"TDS","before":{"limit_max":"50","active":true,"name":"TDS"},"after":{"limit_max":"60","active":true,"name":"TDS"}}', '2026-12-15T06:00:00Z')`);
  const bb = await one(b.tenantId, `insert into lab_records.batches (tenant_id, batch_no, production_date, created_by, created_by_name) values ('${b.tenantId}', 'B-9', '2026-12-15', '${who}', 'Other') returning id`);
  await asApp(b.tenantId, `insert into lab_records.batch_events (tenant_id, batch_id, event, by_user, by_name, at) values ('${b.tenantId}', '${bb}', 'created', '${who}', 'Other', '2026-12-15T03:00:00Z')`);
});
afterAll(() => platform.close());

type Entry = { text: string; flag: boolean; reason: string | null; by: string; user_id: string | null; link: string | null };
const ask = (token: string | null) =>
  activityRoute(new Request("http://localhost/api/plantops/activity?from=2026-12-15&to=2026-12-15", { headers: token ? { authorization: `Bearer ${token}` } : {} }));

describe("Lab Records activity endpoint", () => {
  it("only the platform's activity ticket opens it", async () => {
    expect((await ask(null)).status).toBe(401);
    expect((await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "owner" }, "lab_records", "60s"))).status).toBe(401);
    expect((await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "activity" }, "lab_records", "60s"))).status).toBe(200);
  });

  it("its records in plain words, newest first; corrections flagged with the reason", async () => {
    const res = await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "activity" }, "lab_records", "60s"));
    const { entries } = (await res.json()) as { entries: Entry[] };
    expect(entries.map((e) => e.text)).toEqual([
      "Rejected batch PLANT-A-1512 (BM 1L)",
      "Daily check TDS: limit max 50 → 60",
      "Corrected Daily test for batch PLANT-A-1512: FAIL (version 2)",
      "Entered Daily test for batch PLANT-A-1512: PASS",
      "Added batch PLANT-A-1512 (BM 1L)",
    ]);
    expect(entries[0]).toMatchObject({ flag: true, reason: "bad smell", by: "Sujata", link: `/batches/${ids.batch}` });
    // a changed limit is flagged; the audit row has no name: the platform fills it in from the user id
    expect(entries[1]).toMatchObject({ flag: true, by: "Someone", user_id: who });
    expect(entries[2]).toMatchObject({ flag: true, reason: "meter not calibrated", link: `/entries/${ids.entry}` });
    expect(entries[3]!.flag).toBe(false);
  });

  it("another plant's rows never show", async () => {
    const rows = await labActivity(b.tenantId, new Date("2026-12-14T18:30:00Z"), new Date("2026-12-15T18:30:00Z"));
    expect(rows.map((r) => r.text).join(" ")).not.toContain("PLANT-A");
    expect(rows.length).toBeGreaterThan(0);
  });
});
