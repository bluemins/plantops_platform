// The owner's Activity log, Document Store's part (docs/ACTIVITY_LOG_PHASE_PLAN.md, release 2): only the platform's "activity" ticket
// opens the endpoint; its records in the chosen India dates in plain words; corrections flagged with the reason; another
// plant's rows never.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as activityRoute } from "@/app/api/plantops/activity/route";
import { documentActivity } from "@/server/activity";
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
  const file = await one(a.tenantId, `insert into document_store.files (tenant_id, storage_key, original_name, content_type, size_bytes, sha256, uploaded_by, uploaded_by_name) values ('${a.tenantId}', 'k-${randomUUID()}', 'f.pdf', 'application/pdf', 10, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '${who}', 'Bindu') returning id`);
  ids.doc = await one(a.tenantId, `insert into document_store.documents (tenant_id, responsible_user_id, responsible_name, created_by, created_by_name) values ('${a.tenantId}', '${who}', 'Bindu', '${who}', 'Bindu') returning id`);
  await asApp(a.tenantId, `insert into document_store.document_versions (tenant_id, document_id, version, kind, name, file_id, entered_by, entered_by_name) values ('${a.tenantId}', '${ids.doc}', 1, 'initial', 'PLANT-A FSSAI licence', '${file}', '${who}', 'Bindu')`);
  await asApp(a.tenantId, `insert into document_store.audit_log (tenant_id, actor, action, target, details, at) values
    ('${a.tenantId}', 'user:${who}', 'document.renewed', '${ids.doc}', '{"name":"x","expires_on":"2027-12-14"}', '2026-12-15T05:00:00Z'),
    ('${a.tenantId}', 'user:${who}', 'document.corrected', '${ids.doc}', '{"reason":"wrong expiry typed"}', '2026-12-15T06:00:00Z'),
    ('${a.tenantId}', 'user:${who}', 'export.documents', null, '{"documents":4}', '2026-12-15T07:00:00Z'),
    ('${a.tenantId}', 'user:${who}', 'document.created', '${ids.doc}', '{"name":"x"}', '2026-12-01T05:00:00Z')`);
  await asApp(b.tenantId, `insert into document_store.audit_log (tenant_id, actor, action, details, at) values ('${b.tenantId}', 'user:${who}', 'export.documents', '{"documents":1}', '2026-12-15T07:00:00Z')`);
});
afterAll(() => platform.close());

type Entry = { text: string; flag: boolean; reason: string | null; by: string; user_id: string | null; link: string | null };
const ask = (token: string | null) =>
  activityRoute(new Request("http://localhost/api/plantops/activity?from=2026-12-15&to=2026-12-15", { headers: token ? { authorization: `Bearer ${token}` } : {} }));

describe("Document Store activity endpoint", () => {
  it("only the platform's activity ticket opens it", async () => {
    expect((await ask(null)).status).toBe(401);
    expect((await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "owner" }, "document_store", "60s"))).status).toBe(401);
    expect((await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "activity" }, "document_store", "60s"))).status).toBe(200);
  });

  it("its records in plain words, newest first; corrections flagged with the reason", async () => {
    const res = await ask(await platform.sign({ purpose: "summary", tenant_id: a.tenantId, view: "activity" }, "document_store", "60s"));
    const { entries } = (await res.json()) as { entries: Entry[] };
    expect(entries.map((e) => e.text)).toEqual(["Downloaded the documents CSV (4 documents)", "Corrected the details of PLANT-A FSSAI licence", "Renewed PLANT-A FSSAI licence, new expiry 2027-12-14"]);
    expect(entries[1]).toMatchObject({ flag: true, reason: "wrong expiry typed", by: "Someone", user_id: who, link: `/documents/${ids.doc}` });
    expect(entries[2]!.flag).toBe(false);
  });

  it("another plant's rows never show", async () => {
    const rows = await documentActivity(b.tenantId, new Date("2026-12-14T18:30:00Z"), new Date("2026-12-15T18:30:00Z"));
    expect(rows.map((r) => r.text).join(" ")).not.toContain("PLANT-A");
    expect(rows.length).toBeGreaterThan(0);
  });
});
