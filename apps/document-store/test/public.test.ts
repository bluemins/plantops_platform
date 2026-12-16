// Public documents P1 (docs/PUBLIC_DOCUMENTS_PHASE_PLAN.md): the owner's tick, the fixed public field list, expired =
// renewal without a file, only the latest version, one 404 for every refusal, plant isolation, append-only listings,
// view counts, CORS and the database rules.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDocument, renewDocument, setArchived, uploadFile } from "@/server/documents";
import { corsHeaders, publicBox, publicDocuments, publicFile, publicList, setListing, setOrder } from "@/server/public";
import { documentActivity } from "@/server/activity";
import { resetRateLimits } from "@/server/http";
import { supportUser } from "@/server/session";
import * as listRoute from "@/app/public/[code]/documents.json/route";
import * as fileRoute from "@/app/public/[code]/files/[pid]/route";
import { KEEPER_ID, startFakePlatform, type FakePlatform } from "./fake-platform";
import { asApp, dbError, docUser, inDays, JPEG, PDF, plant, refused } from "./helpers";

let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
});
afterAll(() => platform.close());
beforeEach(() => resetRateLimits());

let codeSeq = 0;
/** A plant with its own code known to the fake platform. */
function publicPlant() {
  const P = plant();
  const code = `PUB${Date.now().toString(36).slice(-4)}${++codeSeq}`.toUpperCase();
  platform.plantCodes[code] = P.tenantId;
  return { ...P, code };
}

const addDoc = async (user: ReturnType<typeof plant>["keeper"], over: Record<string, unknown> = {}, data = PDF) => {
  const f = await uploadFile(user, { data, name: "licence.pdf" });
  return createDocument(user, {
    name: "FSSAI licence",
    certificate_no: "10019022008123",
    issued_on: inDays(-300),
    expires_on: inDays(400),
    authority: "FSSAI, Odisha",
    support_contact: "Food Safety Officer, 0674-2390000",
    remark: "Kept in the office cupboard",
    responsible_user_id: KEEPER_ID,
    file_id: f.id,
    ...over,
  } as never);
};
const show = (name = "FSSAI licence", kind: "licence" | "report" | "certificate" = "licence") => ({ shown: true, public_name: name, public_line: "Licensed to make packaged drinking water.", kind });

describe("the owner's tick", () => {
  it("nothing is public until the owner ticks it; then only the fixed fields", async () => {
    const P = publicPlant();
    const d = await addDoc(P.keeper);
    expect((await refused(() => publicDocuments(P.code))).status).toBe(404);
    const box = await setListing(P.owner, d.id, show());
    expect(box.listing).toMatchObject({ shown: true, public_name: "FSSAI licence", kind: "licence", by_name: "Sujata", shown_since: { by_name: "Sujata" } });
    const a = await publicDocuments(P.code);
    expect(a.plant).toEqual({ code: P.code, name: "Sample Aqua" });
    expect(a.documents).toHaveLength(1);
    const doc = a.documents[0]!;
    expect(Object.keys(doc).sort()).toEqual(["authority", "certificate_no", "expires_on", "file", "id", "issued_on", "kind", "line", "name", "status"]);
    expect(doc).toMatchObject({ name: "FSSAI licence", certificate_no: "10019022008123", authority: "FSSAI, Odisha", status: "valid", file: { type: "pdf", size_bytes: PDF.length } });
    expect(doc.id).not.toBe(d.id); // a random public id, never the document's uuid
    const text = JSON.stringify(a);
    for (const secret of ["Priya", "cupboard", "0674-2390000", d.id, P.tenantId]) expect(text).not.toContain(secret);
  });

  it("only the owner ticks: keeper, viewer and support are refused", async () => {
    const P = publicPlant();
    const d = await addDoc(P.keeper);
    expect((await refused(() => setListing(P.keeper, d.id, show()))).status).toBe(403);
    expect((await refused(() => setListing(docUser(P.tenantId, ["document_viewer"]), d.id, show()))).status).toBe(403);
    expect((await refused(() => setListing(supportUser(P.tenantId, randomUUID()), d.id, show()))).status).toBe(403);
    expect((await refused(() => setOrder(P.keeper, { document_ids: [d.id] }))).status).toBe(403);
    // support may read the box
    expect((await publicBox(supportUser(P.tenantId, randomUUID()), d.id)).listing).toBeNull();
  });

  it("untick takes it off; same values = nothing changed; archived can't be ticked and drops off", async () => {
    const P = publicPlant();
    const d = await addDoc(P.keeper);
    expect((await refused(() => setListing(P.owner, d.id, { ...show(), shown: false }))).status).toBe(400);
    await setListing(P.owner, d.id, show());
    expect((await refused(() => setListing(P.owner, d.id, show()))).message).toMatch(/Nothing was changed/);
    const off = await setListing(P.owner, d.id, { ...show(), shown: false });
    expect(off.listing?.shown).toBe(false);
    expect((await refused(() => publicDocuments(P.code))).status).toBe(404);
    // archived
    await setListing(P.owner, d.id, show());
    await setArchived(P.keeper, d.id, { archived: true });
    expect((await refused(() => publicDocuments(P.code))).status).toBe(404);
    const e = await addDoc(P.keeper, { name: "Old CTE" });
    await setArchived(P.keeper, e.id, { archived: true });
    expect((await refused(() => setListing(P.owner, e.id, show("CTE")))).message).toMatch(/archived/);
  });

  it("the public id stays the same across changes; the order follows the owner's ↑ / ↓", async () => {
    const P = publicPlant();
    const a = await addDoc(P.keeper, { name: "FSSAI licence" });
    const b = await addDoc(P.keeper, { name: "Water report", expires_on: null });
    const first = (await setListing(P.owner, a.id, show())).listing!.public_id;
    await setListing(P.owner, b.id, show("Product water report", "report"));
    expect((await publicDocuments(P.code)).documents.map((x) => x.name)).toEqual(["FSSAI licence", "Product water report"]);
    await setListing(P.owner, a.id, { ...show("FSSAI food licence") });
    expect((await publicBox(P.owner, a.id)).listing!.public_id).toBe(first);
    const list = await setOrder(P.owner, { document_ids: [b.id, a.id] });
    expect(list.map((x) => x.listing.public_name)).toEqual(["Product water report", "FSSAI food licence"]);
    expect((await publicDocuments(P.code)).documents.map((x) => x.name)).toEqual(["Product water report", "FSSAI food licence"]);
    expect((await refused(() => setOrder(P.owner, { document_ids: [a.id] }))).status).toBe(400);
    expect((await publicList(P.owner)).map((x) => x.status)).toEqual(["current", "valid"]);
  });

  it("a report without expiry is 'current'; past its date = 'renewal' without a file; a renewal brings the new file", async () => {
    const P = publicPlant();
    const r = await addDoc(P.keeper, { name: "Water report", expires_on: null, issued_on: inDays(-10) });
    await setListing(P.owner, r.id, show("Product water report", "report"));
    const lic = await addDoc(P.keeper, { name: "FSSAI licence", issued_on: inDays(-800), expires_on: inDays(-2) });
    const pid = (await setListing(P.owner, lic.id, show())).listing!.public_id;
    const docs = (await publicDocuments(P.code)).documents;
    expect(docs.find((x) => x.kind === "report")).toMatchObject({ status: "current", expires_on: null });
    expect(docs.find((x) => x.kind === "licence")).toMatchObject({ status: "renewal", file: null });
    expect((await refused(() => publicFile(P.code, pid))).status).toBe(404);
    // renewing: the new version's file is served, never the old one
    const newFile = await uploadFile(P.keeper, { data: JPEG, name: "renewed.jpg" });
    await renewDocument(P.keeper, lic.id, { certificate_no: "NEW-123", issued_on: inDays(-1), expires_on: inDays(1800), remark: null, file_id: newFile.id, reason: "Renewed" });
    const after = (await publicDocuments(P.code)).documents.find((x) => x.kind === "licence")!;
    expect(after).toMatchObject({ status: "valid", certificate_no: "NEW-123", file: { type: "image" } });
    const f = await publicFile(P.code, pid);
    expect(f.data.equals(JPEG)).toBe(true);
    expect(f.contentType).toBe("image/jpeg");
  });
});

describe("one 404 for every refusal; plant isolation", () => {
  it("unknown code, bad code, nothing ticked, unknown or another plant's public id: all 404", async () => {
    const A = publicPlant();
    const B = publicPlant();
    const d = await addDoc(A.keeper);
    const pid = (await setListing(A.owner, d.id, show())).listing!.public_id;
    await addDoc(B.keeper);
    for (const fn of [() => publicDocuments("NOSUCHPLANT"), () => publicDocuments("a b"), () => publicDocuments(B.code), () => publicFile(B.code, pid), () => publicFile(A.code, "x".repeat(20)), () => publicFile(A.code, "../../etc")]) {
      expect(await refused(fn)).toEqual({ status: 404, message: "Not available" });
    }
    // B's owner can't tick A's document
    expect((await refused(() => setListing(B.owner, d.id, show()))).status).toBe(404);
    expect((await publicDocuments(A.code)).documents).toHaveLength(1);
  });

  it("the platform can't be reached: 503, not 404", async () => {
    platform.lookupDown = true;
    try {
      expect((await refused(() => publicDocuments(`DOWN${++codeSeq}`))).status).toBe(503);
    } finally {
      platform.lookupDown = false;
    }
  });
});

describe("views, history and the activity log", () => {
  it("each file open counts for today; the owner's box shows the month", async () => {
    const P = publicPlant();
    const d = await addDoc(P.keeper);
    const pid = (await setListing(P.owner, d.id, show())).listing!.public_id;
    await publicFile(P.code, pid);
    await publicFile(P.code, pid);
    expect((await publicBox(P.owner, d.id)).views_this_month).toBe(2);
    expect((await publicList(P.owner))[0]!.views_this_month).toBe(2);
  });

  it("every change is a new row (append-only), audited and worded in the activity log", async () => {
    const P = publicPlant();
    const start = new Date(Date.now() - 1000);
    const d = await addDoc(P.keeper);
    await setListing(P.owner, d.id, show());
    await setListing(P.owner, d.id, show("FSSAI food licence"));
    await setListing(P.owner, d.id, { ...show("FSSAI food licence"), shown: false });
    const rows = (await asApp(P.tenantId, `select shown, public_name from document_store.public_listings where document_id = '${d.id}' order by at`)).rows;
    expect(rows).toEqual([
      { shown: true, public_name: "FSSAI licence" },
      { shown: true, public_name: "FSSAI food licence" },
      { shown: false, public_name: "FSSAI food licence" },
    ]);
    const texts = (await documentActivity(P.tenantId, start, new Date(Date.now() + 1000))).map((e) => e.text);
    expect(texts).toEqual(expect.arrayContaining(["Put FSSAI licence on the public website", "Changed how FSSAI licence shows on the public website", "Took FSSAI licence off the public website"]));
  });
});

describe("the database", () => {
  it("doc_app can't change or delete listings, only bump a day's view counter; RLS keeps plants apart", async () => {
    const P = publicPlant();
    const Q = publicPlant();
    const d = await addDoc(P.keeper);
    await setListing(P.owner, d.id, show());
    expect(await dbError(asApp(P.tenantId, `update document_store.public_listings set shown = false`))).toMatch(/permission denied/);
    expect(await dbError(asApp(P.tenantId, `delete from document_store.public_listings`))).toMatch(/permission denied/);
    expect(await dbError(asApp(P.tenantId, `delete from document_store.public_views`))).toMatch(/permission denied/);
    expect(await dbError(asApp(P.tenantId, `update document_store.public_views set day = current_date`))).toMatch(/permission denied/);
    expect(await dbError(asApp(P.tenantId, `insert into document_store.public_listings (tenant_id, document_id, public_id, shown, public_name, by_user_id, by_name) values ('${P.tenantId}', '${d.id}', 'short', true, 'x', '${KEEPER_ID}', 'x')`))).toMatch(/check constraint/);
    expect((await asApp(Q.tenantId, `select * from document_store.public_listings`)).rows).toHaveLength(0);
  });
});

describe("the public routes", () => {
  const listReq = (code: string, origin?: string) => listRoute.GET(new Request(`http://docs.test/public/${code}/documents.json`, { headers: origin ? { origin } : {} }), { params: Promise.resolve({ code }) });

  it("answer JSON with CORS only for the allowed website; refuse with the same 404", async () => {
    process.env.PUBLIC_SITE_ORIGINS = "https://bluemins.life";
    const P = publicPlant();
    const d = await addDoc(P.keeper);
    const pid = (await setListing(P.owner, d.id, show())).listing!.public_id;
    const ok = await listReq(P.code, "https://bluemins.life");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("access-control-allow-origin")).toBe("https://bluemins.life");
    expect(ok.headers.get("cache-control")).toBe("public, max-age=300");
    const other = await listReq(P.code, "https://evil.example");
    expect(other.status).toBe(200);
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
    expect((await listReq("NOPE123")).status).toBe(404);
    const file = await fileRoute.GET(new Request(`http://docs.test/public/${P.code}/files/${pid}`, { headers: { origin: "https://bluemins.life" } }), { params: Promise.resolve({ code: P.code, pid }) });
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toBe("application/pdf");
    expect(file.headers.get("content-disposition")).toMatch(/^inline; filename="FSSAI licence.pdf"/);
    expect(Buffer.from(await file.arrayBuffer()).equals(PDF)).toBe(true);
    const pre = fileRoute.OPTIONS(new Request("http://docs.test/x", { method: "OPTIONS", headers: { origin: "https://bluemins.life" } }));
    expect(pre.headers.get("access-control-allow-methods")).toBe("GET, OPTIONS");
  });

  it("at most 120 requests a minute per address", async () => {
    const P = publicPlant();
    const d = await addDoc(P.keeper);
    await setListing(P.owner, d.id, show());
    const req = () => listRoute.GET(new Request(`http://docs.test/public/${P.code}/documents.json`, { headers: { "x-real-ip": "203.0.113.9" } }), { params: Promise.resolve({ code: P.code }) });
    for (let i = 0; i < 120; i++) await req();
    expect((await req()).status).toBe(429);
  });

  it("corsHeaders allows only listed origins (trailing slash ignored)", () => {
    expect(corsHeaders("https://bluemins.life/", ["https://bluemins.life"])["access-control-allow-origin"]).toBe("https://bluemins.life/");
    expect(corsHeaders(null, ["https://bluemins.life"])).toEqual({ vary: "Origin" });
    expect(corsHeaders("https://bluemins.life", [])).toEqual({ vary: "Origin" });
  });
});
