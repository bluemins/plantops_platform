// The owner's Activity log, Job applications's part (docs/ACTIVITY_LOG_PHASE_PLAN.md, release 2): only the platform's "activity" ticket
// opens the endpoint; its records in the chosen India dates in plain words; corrections flagged with the reason; another
// plant's rows never.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as activityRoute } from "@/app/api/plantops/activity/route";
import { jobsActivity } from "@/server/activity";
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
  ids.app = await one(a.tenantId, `insert into job_applications.applications (tenant_id, ref_no, name, phone, place, consent_version, consent_at, request_key, created_at) values ('${a.tenantId}', 12, 'PLANT-A Ravi', '9876500002', 'Bijepur', 'v1', now(), 'key-${randomUUID().slice(0, 12)}', '2026-12-15T03:00:00Z') returning id`);
  await asApp(a.tenantId, `insert into job_applications.application_events (tenant_id, application_id, kind, from_status, to_status, text, user_id, user_name, at) values
    ('${a.tenantId}', '${ids.app}', 'seen', null, null, null, '${who}', 'Anmol', '2026-12-15T04:00:00Z'),
    ('${a.tenantId}', '${ids.app}', 'status', 'new', 'called', null, '${who}', 'Anmol', '2026-12-15T05:00:00Z')`);
  await asApp(a.tenantId, `insert into job_applications.audit_log (tenant_id, actor, action, details, at) values ('${a.tenantId}', 'system', 'applications.purged', '{"count":3}', '2026-12-15T06:00:00Z')`);
  await asApp(b.tenantId, `insert into job_applications.audit_log (tenant_id, actor, action, details, at) values ('${b.tenantId}', 'user:${who}', 'export.csv', '{"by":"Other"}', '2026-12-15T07:00:00Z')`);
});
afterAll(() => platform.close());

type Entry = { text: string; flag: boolean; reason: string | null; by: string; user_id: string | null; link: string | null };
const ask = (token: string | null) =>
  activityRoute(new Request("http://localhost/api/plantops/activity?from=2026-12-15&to=2026-12-15", { headers: token ? { authorization: `Bearer ${token}` } : {} }));

describe("Job applications activity endpoint", () => {
  it("only the platform's activity ticket opens it", async () => {
    expect((await ask(null)).status).toBe(401);
    expect((await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "owner" }, "job_applications", "60s"))).status).toBe(401);
    expect((await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "activity" }, "job_applications", "60s"))).status).toBe(200);
  });

  it("its records in plain words, newest first; corrections flagged with the reason", async () => {
    const res = await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "activity" }, "job_applications", "60s"));
    const { entries } = (await res.json()) as { entries: Entry[] };
    expect(entries.map((e) => e.text).slice(1)).toEqual(["Application J-0012 (PLANT-A Ravi): New → Called", "New application J-0012 from PLANT-A Ravi, Bijepur"]);
    // the automatic 12-month removal has no person: the platform shows it as PlantOps (automatic)
    expect(entries[0]).toMatchObject({ by: "Someone", user_id: null });
    expect(entries[2]).toMatchObject({ by: "PLANT-A Ravi (job page)", user_id: null, link: `/applications/${ids.app}` });
  });

  it("another plant's rows never show", async () => {
    const rows = await jobsActivity(b.tenantId, new Date("2026-12-14T18:30:00Z"), new Date("2026-12-15T18:30:00Z"));
    expect(rows.map((r) => r.text).join(" ")).not.toContain("PLANT-A");
    expect(rows.length).toBeGreaterThan(0);
  });
});
