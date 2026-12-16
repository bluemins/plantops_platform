// The owner's Activity log, Floor Stock's part (docs/ACTIVITY_LOG_PHASE_PLAN.md): only the platform's "activity" ticket opens
// the endpoint; counts saved and corrected (with the reason and a link to the day), in the chosen India dates; another
// plant's rows never.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as activityRoute } from "@/app/api/plantops/activity/route";
import { stockActivity } from "@/server/activity";
import { startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, plant } from "./helpers";

const a = plant();
const b = plant();
const who = randomUUID();
let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
  await asApp(a.tenantId, `insert into floor_stock.audit_log (tenant_id, actor, action, target, details, at) values
    ('${a.tenantId}', 'user:${who}', 'count.submit', '2026-12-15', '{"by":"Kedar","version":1}', '2026-12-15T13:10:00Z'),
    ('${a.tenantId}', 'user:${who}', 'count.correct', '2026-12-15', '{"by":"Kedar","version":2,"reason":"counted the godown twice"}', '2026-12-15T14:35:00Z')`);
  await asApp(b.tenantId, `insert into floor_stock.audit_log (tenant_id, actor, action, target, details, at) values ('${b.tenantId}', 'user:${who}', 'count.submit', '2026-12-15', '{"by":"Other plant"}', '2026-12-15T13:10:00Z')`);
});
afterAll(() => platform.close());

const ask = (token: string | null) =>
  activityRoute(new Request("http://localhost:3002/api/plantops/activity?from=2026-12-15&to=2026-12-15", { headers: token ? { authorization: `Bearer ${token}` } : {} }));

describe("Floor Stock activity endpoint", () => {
  it("only the platform's activity ticket opens it; saved and corrected counts with the reason and the day's link", async () => {
    expect((await ask(null)).status).toBe(401);
    expect((await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "staff" }, "floor_stock", "60s"))).status).toBe(401);
    const res = await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "activity" }, "floor_stock", "60s"));
    expect(res.status).toBe(200);
    const { entries } = (await res.json()) as { entries: { text: string; flag: boolean; reason: string | null; link: string | null }[] };
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ flag: true, reason: "counted the godown twice", link: "/day/2026-12-15" });
    expect(entries[1]).toMatchObject({ flag: false, link: "/day/2026-12-15" });
    expect(entries[1]!.text).toMatch(/^Saved the stock count of /);
  });

  it("another plant's rows never show", async () => {
    const rows = await stockActivity(b.tenantId, new Date("2026-12-14T18:30:00Z"), new Date("2026-12-15T18:30:00Z"));
    expect(rows.map((r) => r.by)).toEqual(["Other plant"]);
  });
});
