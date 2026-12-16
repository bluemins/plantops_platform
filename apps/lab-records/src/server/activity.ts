// The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md, release 2): Lab Records' part, from its append-only records:
// batches (created, ON HOLD, released, approved, rejected), test entries and their corrections (each a new version, with
// the reason), verifications, corrective-action notes, and the audit log's limit changes and CSV exports. Batch decisions
// and verifications are also in the audit log; they are read from their own tables only, so nothing shows twice.
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import type { ActivityEntry } from "@plantops/types";
import { actorUserId } from "@plantops/module-kit/activity";
import { FORMS } from "@/lib/forms";
import { schema, withTenant } from "./db";

const { auditLog, batchEvents, batches, correctiveActions, entries, entryVersions, verifications } = schema;
const VERDICT: Record<string, string> = { pass: "PASS", fail: "FAIL", none: "" };
const formName = (f: string) => FORMS[f as keyof typeof FORMS]?.short ?? f;
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));

/** A limit change in words: "TDS: limit max 50 → 60, switched off". */
export function parameterWords(d: Record<string, unknown>): string {
  const before = (d.before ?? {}) as Record<string, unknown>;
  const after = (d.after ?? {}) as Record<string, unknown>;
  const bits: string[] = [];
  if (before.name !== after.name) bits.push(`renamed to ${show(after.name)}`);
  if (before.limit_min !== after.limit_min) bits.push(`limit min ${show(before.limit_min)} → ${show(after.limit_min)}`);
  if (before.limit_max !== after.limit_max) bits.push(`limit max ${show(before.limit_max)} → ${show(after.limit_max)}`);
  if (before.unit !== after.unit) bits.push(`unit ${show(before.unit)} → ${show(after.unit)}`);
  if (before.active !== after.active) bits.push(after.active ? "switched on" : "switched off");
  return `Daily check ${show(d.name)}: ${bits.join(", ") || "changed"}`;
}

export function labActivity(tenantId: string, start: Date, end: Date): Promise<ActivityEntry[]> {
  return withTenant(tenantId, async (tx) => {
    const out: ActivityEntry[] = [];
    const evs = await tx
      .select({ e: batchEvents, no: batches.batchNo, product: batches.productName })
      .from(batchEvents)
      .innerJoin(batches, and(eq(batches.id, batchEvents.batchId), eq(batches.tenantId, batchEvents.tenantId)))
      .where(and(eq(batchEvents.tenantId, tenantId), gte(batchEvents.at, start), lt(batchEvents.at, end)));
    for (const { e, no, product } of evs) {
      const b = `batch ${no}${product ? ` (${product})` : ""}`;
      const words = { created: `Added ${b}`, held: `${b[0]!.toUpperCase()}${b.slice(1)} put ON HOLD (failed test)`, released: `Released the hold on ${b}`, approved: `Approved ${b}`, rejected: `Rejected ${b}` }[e.event];
      out.push({ at: e.at.toISOString(), by: e.byName || "Someone", user_id: e.byUser, text: words, flag: e.event === "rejected", reason: e.event === "rejected" || e.event === "released" ? (e.note?.trim() || null) : null, link: `/batches/${e.batchId}` });
    }
    const vers = await tx
      .select({ v: entryVersions, form: entries.form, batchNo: batches.batchNo })
      .from(entryVersions)
      .innerJoin(entries, and(eq(entries.id, entryVersions.entryId), eq(entries.tenantId, entryVersions.tenantId)))
      .leftJoin(batches, and(eq(batches.id, entries.batchId), eq(batches.tenantId, entries.tenantId)))
      .where(and(eq(entryVersions.tenantId, tenantId), gte(entryVersions.enteredAt, start), lt(entryVersions.enteredAt, end)));
    for (const { v, form, batchNo } of vers) {
      const what = `${formName(form)}${batchNo ? ` for batch ${batchNo}` : ""}${VERDICT[v.verdict] ? `: ${VERDICT[v.verdict]}` : ""}`;
      out.push({
        at: v.enteredAt.toISOString(),
        by: v.enteredByName || "Someone",
        user_id: v.enteredBy,
        text: v.version === 1 ? `Entered ${what}` : `Corrected ${what} (version ${v.version})`,
        flag: v.version > 1,
        reason: v.version > 1 ? (v.reason?.trim() || null) : null,
        link: `/entries/${v.entryId}`,
      });
    }
    const checked = await tx
      .select({ c: verifications, entryId: entryVersions.entryId, version: entryVersions.version, form: entries.form })
      .from(verifications)
      .innerJoin(entryVersions, and(eq(entryVersions.id, verifications.versionId), eq(entryVersions.tenantId, verifications.tenantId)))
      .innerJoin(entries, and(eq(entries.id, entryVersions.entryId), eq(entries.tenantId, entryVersions.tenantId)))
      .where(and(eq(verifications.tenantId, tenantId), gte(verifications.verifiedAt, start), lt(verifications.verifiedAt, end)));
    for (const { c, entryId, version, form } of checked)
      out.push({ at: c.verifiedAt.toISOString(), by: c.verifiedByName || "Someone", user_id: c.verifiedBy, text: `Verified ${formName(form)} (version ${version})`, flag: false, reason: null, link: `/entries/${entryId}` });
    const notes = await tx
      .select({ n: correctiveActions, no: batches.batchNo })
      .from(correctiveActions)
      .innerJoin(batches, and(eq(batches.id, correctiveActions.batchId), eq(batches.tenantId, correctiveActions.tenantId)))
      .where(and(eq(correctiveActions.tenantId, tenantId), gte(correctiveActions.at, start), lt(correctiveActions.at, end)));
    for (const { n, no } of notes)
      out.push({ at: n.at.toISOString(), by: n.byName || "Someone", user_id: n.byUser, text: `Corrective action on batch ${no}: ${n.note}`.slice(0, 1000), flag: false, reason: null, link: `/batches/${n.batchId}` });
    const rows = await tx
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.tenantId, tenantId), gte(auditLog.at, start), lt(auditLog.at, end), inArray(auditLog.action, ["parameter.added", "parameter.updated", "export.records", "export.batches"])));
    for (const r of rows) {
      const d = (r.details ?? {}) as Record<string, unknown>;
      const text =
        r.action === "parameter.added" ? `Added daily check ${show(d.name)} (limits ${show(d.limit_min)}–${show(d.limit_max)}${d.unit ? ` ${show(d.unit)}` : ""})`
        : r.action === "parameter.updated" ? parameterWords(d)
        : r.action === "export.records" ? `Downloaded the test records CSV (${show(d.records)} records)`
        : `Downloaded the batches CSV (${show(d.batches)} batches)`;
      // limit changes matter: a changed limit can turn a FAIL into a PASS
      out.push({ at: r.at.toISOString(), by: "Someone", user_id: actorUserId(r.actor), text, flag: r.action === "parameter.updated", reason: null, link: null });
    }
    return out;
  });
}
