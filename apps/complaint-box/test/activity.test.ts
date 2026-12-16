// The owner's Activity log, Complaint Box's part (docs/ACTIVITY_LOG_PHASE_PLAN.md, release 2): only the platform's "activity" ticket
// opens the endpoint; its records in the chosen India dates in plain words; corrections flagged with the reason; another
// plant's rows never.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as activityRoute } from "@/app/api/plantops/activity/route";
import { complaintActivity } from "@/server/activity";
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
  ids.item = await one(a.tenantId, `insert into complaint_box.items (tenant_id, name, created_by, created_by_name) values ('${a.tenantId}', '20 L jar', '${who}', 'Sujata') returning id`);
  ids.c = await one(a.tenantId, `insert into complaint_box.complaints (tenant_id, ref_no, customer_name, phone_typed, phone, place, item_id, item_name, description, reported_by, reported_by_name, created_at) values ('${a.tenantId}', 7, 'PLANT-A Hotel', '9876500001', '9876500001', 'Barpali', '${ids.item}', '20 L jar', 'jar was leaking at the cap', '${who}', 'Gaja', '2026-12-15T03:00:00Z') returning id`);
  await asApp(a.tenantId, `insert into complaint_box.complaint_events (tenant_id, complaint_id, kind, text, created_by, created_by_name, created_at) values
    ('${a.tenantId}', '${ids.c}', 'resolved', 'replaced the jar', '${who}', 'Sujata', '2026-12-15T05:00:00Z'),
    ('${a.tenantId}', '${ids.c}', 'reopened', 'leaking again', '${who}', 'Sujata', '2026-12-15T07:00:00Z')`);
  await asApp(b.tenantId, `insert into complaint_box.audit_log (tenant_id, actor, action, details, at) values ('${b.tenantId}', 'user:${who}', 'export.csv', '{"by":"Other","complaints":2}', '2026-12-15T07:00:00Z')`);
});
afterAll(() => platform.close());

type Entry = { text: string; flag: boolean; reason: string | null; by: string; user_id: string | null; link: string | null };
const ask = (token: string | null) =>
  activityRoute(new Request("http://localhost/api/plantops/activity?from=2026-12-15&to=2026-12-15", { headers: token ? { authorization: `Bearer ${token}` } : {} }));

describe("Complaint Box activity endpoint", () => {
  it("only the platform's activity ticket opens it", async () => {
    expect((await ask(null)).status).toBe(401);
    expect((await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "owner" }, "complaint_box", "60s"))).status).toBe(401);
    expect((await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "activity" }, "complaint_box", "60s"))).status).toBe(200);
  });

  it("its records in plain words, newest first; corrections flagged with the reason", async () => {
    const res = await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "activity" }, "complaint_box", "60s"));
    const { entries } = (await res.json()) as { entries: Entry[] };
    expect(entries.map((e) => e.text)).toEqual(["Reopened complaint C-0007 (PLANT-A Hotel)", "Resolved complaint C-0007 (PLANT-A Hotel): replaced the jar", "Logged complaint C-0007 from PLANT-A Hotel, Barpali (20 L jar)"]);
    expect(entries[0]).toMatchObject({ flag: true, reason: "leaking again", by: "Sujata", link: `/c/${ids.c}` });
    expect(entries[2]).toMatchObject({ flag: false, by: "Gaja", user_id: who });
  });

  it("another plant's rows never show", async () => {
    const rows = await complaintActivity(b.tenantId, new Date("2026-12-14T18:30:00Z"), new Date("2026-12-15T18:30:00Z"));
    expect(rows.map((r) => r.text).join(" ")).not.toContain("PLANT-A");
    expect(rows.length).toBeGreaterThan(0);
  });
});
