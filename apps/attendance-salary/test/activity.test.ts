// The owner's Activity log, Attendance's part (docs/ACTIVITY_LOG_PHASE_PLAN.md): only the platform's "activity" ticket opens
// the endpoint; audit rows in the chosen India dates in Recent changes' words; a fix flagged with its reason; another
// plant's rows never.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as activityRoute } from "@/app/api/plantops/activity/route";
import { attendanceActivity } from "@/server/activity";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, plant } from "./helpers";

const a = plant();
const b = plant();
const who = randomUUID();
let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
  await asApp(a.tenantId, `insert into attendance_salary.audit_log (tenant_id, actor, action, target, details, at) values
    ('${a.tenantId}', 'user:${who}', 'fix.add', null, '{"by":"Anmol (office)","person":"Ramu","kind":"in","at":"2026-12-15T03:30:00Z","reason":"forgot to scan"}', '2026-12-16T06:10:00Z'),
    ('${a.tenantId}', 'user:${who}', 'qr.new', null, '{"by":"Sujata"}', '2026-12-15T04:00:00Z'),
    ('${a.tenantId}', 'user:${who}', 'qr.new', null, '{"by":"Sujata"}', '2026-12-01T04:00:00Z')`);
  await asApp(b.tenantId, `insert into attendance_salary.audit_log (tenant_id, actor, action, details, at) values ('${b.tenantId}', 'user:${who}', 'qr.new', '{"by":"Other plant"}', '2026-12-15T04:00:00Z')`);
});
afterAll(() => platform.close());

const ask = (token: string | null, q = "from=2026-12-15&to=2026-12-16") =>
  activityRoute(new Request(`http://localhost:3006/api/plantops/activity?${q}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }));

describe("Attendance activity endpoint", () => {
  it("only the platform's activity ticket opens it; bad dates are refused", async () => {
    expect((await ask(null)).status).toBe(401);
    expect((await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "owner" }, "attendance_salary", "60s"))).status).toBe(401);
    const t = await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "activity" }, "attendance_salary", "60s");
    expect((await ask(t, "from=2026-12-16&to=2026-12-15")).status).toBe(400);
    const res = await ask(t);
    expect(res.status).toBe(200);
    const { entries } = (await res.json()) as { entries: { text: string; flag: boolean; reason: string | null; by: string; user_id: string }[] };
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ flag: true, reason: "forgot to scan", by: "Anmol (office)", user_id: who });
    expect(entries[0]!.text).toContain("Ramu");
    expect(entries[1]!.flag).toBe(false);
  });

  it("another plant's rows never show", async () => {
    const rows = await attendanceActivity(b.tenantId, new Date("2026-12-14T18:30:00Z"), new Date("2026-12-16T18:30:00Z"));
    expect(rows.map((r) => r.by)).toEqual(["Other plant"]);
  });
});
