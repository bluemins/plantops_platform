// Public documents (docs/PUBLIC_DOCUMENTS_PHASE_PLAN.md): the owner ticks documents that the plant's public website may
// show (bluemins.life for plant 001). The website reads them live from here, so a renewal reaches it by itself.
//
// Rules:
//   * nothing is public until the owner ticks it; only the owner ticks (support only reads);
//   * the public answer holds a short fixed list of fields and only the LATEST version's file (D5);
//   * expired = "renewal", without a file (D6); archived or unticked = not there at all;
//   * one 404 for every refusal (unknown plant, nothing ticked, not ticked), like Job applications' page;
//   * listings are append-only: each change is a new row and the newest row per document wins.
import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { expiryStatus, todayIst } from "@/lib/expiry";
import { getDocument } from "./documents";
import { schema, withTenant, type DocTx } from "./db";
import { badRequest, forbidden, HttpError } from "./http";
import { kit } from "./kit";
import { fileStorage } from "./storage";
import { actorOf, type DocUser } from "./session";
import type { PublicKind } from "./schema";

const { auditLog, documents, documentVersions, files, publicListings, publicViews } = schema;

export const PUBLIC_KINDS: PublicKind[] = ["licence", "report", "certificate"];
const notAvailable = () => new HttpError(404, "Not available");
const newPublicId = () => randomBytes(15).toString("base64url"); // 20 characters

export type Listing = {
  shown: boolean;
  public_id: string;
  public_name: string;
  public_line: string | null;
  kind: PublicKind;
  sort: number;
  by_name: string;
  at: string;
  /** when it was first shown in the current shown stretch, and by whom (for "on the page since …") */
  shown_since: { at: string; by_name: string } | null;
};

type ListingRow = typeof publicListings.$inferSelect;

/** Every listing row of the given documents (or all), newest first. */
async function listingRows(tx: DocTx, tenantId: string, documentIds?: string[]) {
  return tx
    .select()
    .from(publicListings)
    .where(documentIds ? and(eq(publicListings.tenantId, tenantId), inArray(publicListings.documentId, documentIds.length ? documentIds : ["00000000-0000-0000-0000-000000000000"])) : eq(publicListings.tenantId, tenantId))
    .orderBy(desc(publicListings.at), desc(publicListings.id));
}

/** The newest row per document, with when its current shown stretch began. */
function latestByDocument(rows: ListingRow[]): Map<string, Listing> {
  const byDoc = new Map<string, ListingRow[]>();
  for (const r of rows) byDoc.set(r.documentId, [...(byDoc.get(r.documentId) ?? []), r]);
  const out = new Map<string, Listing>();
  for (const [docId, list] of byDoc) {
    const top = list[0]!;
    let since: ListingRow | null = null;
    if (top.shown) for (const r of list) {
      if (!r.shown) break;
      since = r;
    }
    out.set(docId, {
      shown: top.shown,
      public_id: top.publicId,
      public_name: top.publicName,
      public_line: top.publicLine,
      kind: top.kind,
      sort: top.sort,
      by_name: top.byName,
      at: top.at.toISOString(),
      shown_since: since ? { at: since.at.toISOString(), by_name: since.byName } : null,
    });
  }
  return out;
}

/** Opens this India month, per document. */
async function monthViews(tx: DocTx, tenantId: string, documentIds: string[], today = todayIst()) {
  if (!documentIds.length) return new Map<string, number>();
  const rows = await tx
    .select({ documentId: publicViews.documentId, n: sql<number>`sum(${publicViews.views})::int` })
    .from(publicViews)
    .where(and(eq(publicViews.tenantId, tenantId), inArray(publicViews.documentId, documentIds), sql`${publicViews.day} >= ${`${today.slice(0, 7)}-01`}::date`))
    .groupBy(publicViews.documentId);
  return new Map(rows.map((r) => [r.documentId, Number(r.n)]));
}

// ---------- the owner's side ----------

export type PublicBox = { listing: Listing | null; views_this_month: number; suggested_kind: PublicKind };

/** The Public website box on a document's page (owner and support). */
export async function publicBox(user: DocUser, documentId: string): Promise<PublicBox> {
  const doc = await getDocument(user, documentId); // 404 for another plant's document
  return withTenant(user.tenantId, async (tx) => {
    const listing = latestByDocument(await listingRows(tx, user.tenantId, [documentId])).get(documentId) ?? null;
    const views = (await monthViews(tx, user.tenantId, [documentId])).get(documentId) ?? 0;
    return { listing, views_this_month: views, suggested_kind: doc.current.expires_on ? "licence" : "report" };
  });
}

export const ListingInput = z.object({
  shown: z.boolean(),
  public_name: z.string().trim().min(1, "Give it a name for customers").max(80),
  public_line: z.string().trim().max(160).nullable().optional().transform((v) => (v ? v : null)),
  kind: z.enum(["licence", "report", "certificate"]),
});

function requireOwner(user: DocUser) {
  if (user.isSupport) throw forbidden("PlantOps support can only look");
  if (!user.isOwner) throw forbidden("Only the plant owner can choose what is shown on the public website");
}

async function audit(tx: DocTx, user: DocUser, action: string, target: string, details: Record<string, unknown>) {
  await tx.insert(auditLog).values({ tenantId: user.tenantId, actor: actorOf(user), action, target, details });
}

/** Tick / untick / rename one document for the public website (owner only). */
export async function setListing(user: DocUser, documentId: string, input: z.infer<typeof ListingInput>): Promise<PublicBox> {
  requireOwner(user);
  const doc = await getDocument(user, documentId);
  if (input.shown && doc.status === "archived") throw badRequest("This document is archived. Restore it first.");
  await withTenant(user.tenantId, async (tx) => {
    const all = latestByDocument(await listingRows(tx, user.tenantId));
    const before = all.get(documentId) ?? null;
    if (!before && !input.shown) throw badRequest("This document isn't on the public website");
    const same = before && before.shown === input.shown && before.public_name === input.public_name && before.public_line === input.public_line && before.kind === input.kind;
    if (same) throw badRequest("Nothing was changed");
    // a newly shown document goes to the end of the page
    const lastSort = Math.max(-1, ...[...all.values()].filter((l) => l.shown).map((l) => l.sort));
    const sort = before?.shown ? before.sort : Math.min(1000, lastSort + 1);
    await tx.insert(publicListings).values({
      tenantId: user.tenantId,
      documentId,
      publicId: before?.public_id ?? newPublicId(),
      shown: input.shown,
      publicName: input.public_name,
      publicLine: input.public_line,
      kind: input.kind,
      sort,
      byUserId: user.userId,
      byName: user.name,
    });
    const action = !before?.shown && input.shown ? "public.show" : before?.shown && !input.shown ? "public.hide" : "public.edit";
    await audit(tx, user, action, documentId, { name: input.public_name, before: before ? { shown: before.shown, public_name: before.public_name, public_line: before.public_line, kind: before.kind } : null });
  });
  return publicBox(user, documentId);
}

export type PublicListItem = { document_id: string; document_name: string; listing: Listing; views_this_month: number; status: PublicStatus };

/** Documents → Public website: every ticked document in page order (owner and support). */
export async function publicList(user: DocUser): Promise<PublicListItem[]> {
  return withTenant(user.tenantId, async (tx) => {
    const latest = latestByDocument(await listingRows(tx, user.tenantId));
    const shownIds = [...latest].filter(([, l]) => l.shown).map(([id]) => id);
    const current = await currentVersions(tx, user.tenantId, shownIds);
    const views = await monthViews(tx, user.tenantId, shownIds);
    return current
      .map((c) => ({ document_id: c.documentId, document_name: c.name, listing: latest.get(c.documentId)!, views_this_month: views.get(c.documentId) ?? 0, status: statusOf(c.expiresOn) }))
      .sort((a, b) => a.listing.sort - b.listing.sort || a.listing.public_name.localeCompare(b.listing.public_name));
  });
}

export const OrderInput = z.object({ document_ids: z.array(z.uuid()).min(1).max(100) });

/** The order of the ticked documents on the page (owner only): a new row only for those whose place changed. */
export async function setOrder(user: DocUser, input: z.infer<typeof OrderInput>): Promise<PublicListItem[]> {
  requireOwner(user);
  await withTenant(user.tenantId, async (tx) => {
    const latest = latestByDocument(await listingRows(tx, user.tenantId));
    const shown = [...latest].filter(([, l]) => l.shown).map(([id]) => id);
    if (input.document_ids.length !== shown.length || new Set(input.document_ids).size !== shown.length || !input.document_ids.every((id) => shown.includes(id))) {
      throw badRequest("The list changed meanwhile. Please reload the page.");
    }
    let changed = 0;
    for (const [i, id] of input.document_ids.entries()) {
      const l = latest.get(id)!;
      if (l.sort === i) continue;
      changed++;
      await tx.insert(publicListings).values({ tenantId: user.tenantId, documentId: id, publicId: l.public_id, shown: true, publicName: l.public_name, publicLine: l.public_line, kind: l.kind, sort: i, byUserId: user.userId, byName: user.name });
    }
    if (changed) await audit(tx, user, "public.order", "public", { order: input.document_ids });
  });
  return publicList(user);
}

// ---------- the public side ----------

export type PublicStatus = "valid" | "renewal" | "current";

/** valid = has a date still ahead; renewal = past its date (no file shown); current = never expires (a report). */
function statusOf(expiresOn: string | null, today = todayIst()): PublicStatus {
  if (!expiresOn) return "current";
  return expiryStatus(expiresOn, today).kind === "expired" ? "renewal" : "valid";
}

/** Latest version (name, dates, file) of each active document in the list. */
async function currentVersions(tx: DocTx, tenantId: string, documentIds: string[]) {
  if (!documentIds.length) return [];
  const rows = await tx
    .select({
      documentId: documentVersions.documentId,
      version: documentVersions.version,
      name: documentVersions.name,
      certificateNo: documentVersions.certificateNo,
      issuedOn: documentVersions.issuedOn,
      expiresOn: documentVersions.expiresOn,
      authority: documentVersions.authority,
      fileId: documentVersions.fileId,
      contentType: files.contentType,
      storageKey: files.storageKey,
      sizeBytes: files.sizeBytes,
      originalName: files.originalName,
    })
    .from(documentVersions)
    .innerJoin(documents, and(eq(documents.tenantId, documentVersions.tenantId), eq(documents.id, documentVersions.documentId)))
    .innerJoin(files, and(eq(files.tenantId, documentVersions.tenantId), eq(files.id, documentVersions.fileId)))
    .where(and(eq(documentVersions.tenantId, tenantId), inArray(documentVersions.documentId, documentIds), eq(documents.status, "active")))
    .orderBy(desc(documentVersions.version));
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.documentId) ? false : (seen.add(r.documentId), true)));
}

export type PublicDocument = {
  id: string;
  name: string;
  line: string | null;
  kind: PublicKind;
  certificate_no: string | null;
  authority: string | null;
  issued_on: string | null;
  expires_on: string | null;
  status: PublicStatus;
  /** null when the document is past its date (D6) */
  file: { url: string; type: "pdf" | "image"; size_bytes: number } | null;
};
export type PublicAnswer = { plant: { code: string; name: string }; checked_at: string; documents: PublicDocument[] };

const CODE = /^[A-Za-z0-9_-]{3,32}$/;

/** The plant behind a public address, or 404 (unknown, suspended, Document Store off). */
async function plantFor(code: string) {
  if (!CODE.test(code)) throw notAvailable();
  const plant = await kit.plantByCode(code).catch(() => {
    throw new HttpError(503, "Please try again in a minute");
  });
  if (!plant) throw notAvailable();
  return { ...plant, code: code.toUpperCase() };
}

/** The ticked documents of one plant, for its public website. 404 when nothing is ticked. */
export async function publicDocuments(code: string, now = new Date()): Promise<PublicAnswer> {
  const plant = await plantFor(code);
  const today = todayIst(now);
  const docs = await withTenant(plant.tenant_id, async (tx) => {
    const latest = latestByDocument(await listingRows(tx, plant.tenant_id));
    const shownIds = [...latest].filter(([, l]) => l.shown).map(([id]) => id);
    const current = await currentVersions(tx, plant.tenant_id, shownIds);
    return current
      .map((c) => ({ c, l: latest.get(c.documentId)! }))
      .sort((a, b) => a.l.sort - b.l.sort || a.l.public_name.localeCompare(b.l.public_name))
      .map(({ c, l }): PublicDocument => {
        const status = statusOf(c.expiresOn, today);
        return {
          id: l.public_id,
          name: l.public_name,
          line: l.public_line,
          kind: l.kind,
          certificate_no: c.certificateNo,
          authority: c.authority,
          issued_on: c.issuedOn,
          expires_on: c.expiresOn,
          status,
          file: status === "renewal" ? null : { url: `/public/${plant.code}/files/${l.public_id}`, type: c.contentType === "application/pdf" ? "pdf" : "image", size_bytes: c.sizeBytes },
        };
      });
  });
  if (!docs.length) throw notAvailable();
  return { plant: { code: plant.code, name: plant.name }, checked_at: now.toISOString(), documents: docs };
}

/** The latest file of one ticked, active, not-expired document; counts one open for today. */
export async function publicFile(code: string, publicId: string, now = new Date()) {
  if (!/^[A-Za-z0-9_-]{16,32}$/.test(publicId)) throw notAvailable();
  const plant = await plantFor(code);
  const today = todayIst(now);
  const found = await withTenant(plant.tenant_id, async (tx) => {
    const [hit] = await tx.select({ documentId: publicListings.documentId }).from(publicListings).where(and(eq(publicListings.tenantId, plant.tenant_id), eq(publicListings.publicId, publicId))).limit(1);
    if (!hit) return null;
    const listing = latestByDocument(await listingRows(tx, plant.tenant_id, [hit.documentId])).get(hit.documentId);
    if (!listing?.shown) return null;
    const [c] = await currentVersions(tx, plant.tenant_id, [hit.documentId]);
    if (!c || statusOf(c.expiresOn, today) === "renewal") return null;
    await tx.execute(sql`
      insert into document_store.public_views (tenant_id, document_id, day, views) values (${plant.tenant_id}, ${hit.documentId}, ${today}::date, 1)
      on conflict (tenant_id, document_id, day) do update set views = document_store.public_views.views + 1`);
    return { c, name: listing.public_name };
  });
  if (!found) throw notAvailable();
  const data = await fileStorage().get(found.c.storageKey);
  const ext = found.c.contentType === "application/pdf" ? "pdf" : found.c.contentType.split("/")[1];
  return { data, contentType: found.c.contentType, fileName: `${found.name}.${ext}` };
}

/** CORS headers for an allowed website (env PUBLIC_SITE_ORIGINS), else none. */
export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  const base = { vary: "Origin" };
  if (!origin || !allowed.includes(origin.replace(/\/$/, ""))) return base;
  return { ...base, "access-control-allow-origin": origin, "access-control-allow-methods": "GET, OPTIONS", "access-control-max-age": "86400" };
}
