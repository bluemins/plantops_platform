// The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md, release 2): Job applications' part: applications sent from the
// public job page (by the applicant, no login), status changes and notes by the owner / HR desk ("seen" marks stay out),
// and the audit log (applicants added by the plant, resumes, openings, Remove now, CSV) in Recent changes' words. An
// application removed after 12 months takes its own history with it; its audit line stays.
import { and, eq, gte, lt, ne } from "drizzle-orm";
import type { ActivityEntry } from "@plantops/types";
import { auditEntry } from "@plantops/module-kit/activity";
import { formatRef } from "@/lib/apply";
import { describeChange } from "@/lib/changes";
import { statusOf } from "@/lib/status";
import { schema, withTenant } from "./db";

const { applicationEvents, applications, auditLog } = schema;
/** Applicants the plant typed in are the audit log's "application.added" lines; only the public page's are read here. */
const PLANT_ADDED = "plant-v1";

export function jobsActivity(tenantId: string, start: Date, end: Date): Promise<ActivityEntry[]> {
  return withTenant(tenantId, async (tx) => {
    const out: ActivityEntry[] = [];
    const sent = await tx
      .select()
      .from(applications)
      .where(and(eq(applications.tenantId, tenantId), gte(applications.createdAt, start), lt(applications.createdAt, end), ne(applications.consentVersion, PLANT_ADDED)));
    for (const a of sent)
      out.push({ at: a.createdAt.toISOString(), by: `${a.name} (job page)`, user_id: null, text: `New application ${formatRef(a.refNo)} from ${a.name}, ${a.place}${a.openingTitle ? ` for ${a.openingTitle}` : ""}`, flag: false, reason: null, link: `/applications/${a.id}` });
    const evs = await tx
      .select({ e: applicationEvents, refNo: applications.refNo, name: applications.name })
      .from(applicationEvents)
      .innerJoin(applications, and(eq(applications.id, applicationEvents.applicationId), eq(applications.tenantId, applicationEvents.tenantId)))
      .where(and(eq(applicationEvents.tenantId, tenantId), gte(applicationEvents.at, start), lt(applicationEvents.at, end), ne(applicationEvents.kind, "seen")));
    for (const { e, refNo, name } of evs) {
      const ref = `${formatRef(refNo)} (${name})`;
      const text = e.kind === "status" ? `Application ${ref}: ${statusOf(e.fromStatus ?? "new").label} → ${statusOf(e.toStatus ?? "new").label}` : `Note on application ${ref}: ${e.text ?? ""}`;
      out.push({ at: e.at.toISOString(), by: e.userName || "Someone", user_id: e.userId, text: text.slice(0, 1000), flag: false, reason: null, link: `/applications/${e.applicationId}` });
    }
    const rows = await tx.select().from(auditLog).where(and(eq(auditLog.tenantId, tenantId), gte(auditLog.at, start), lt(auditLog.at, end)));
    for (const r of rows) out.push(auditEntry(r, describeChange(r.action, r.details), r.action === "application.added" || r.action === "application.resume" ? (r.target ? `/applications/${r.target}` : null) : null));
    return out;
  });
}
