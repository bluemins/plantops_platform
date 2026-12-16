// The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md, release 2): Complaint Box's part, from its append-only
// records: each complaint logged, its history (in progress, resolved with how, reopened with why, notes), and the audit
// log's item-list changes and CSV exports in Recent changes' words.
import { and, eq, gte, lt } from "drizzle-orm";
import type { ActivityEntry } from "@plantops/types";
import { auditEntry } from "@plantops/module-kit/activity";
import { describeChange } from "@/lib/changes";
import { formatRef } from "@/lib/phone";
import { schema, withTenant } from "./db";

const { auditLog, complaintEvents, complaints } = schema;

export function complaintActivity(tenantId: string, start: Date, end: Date): Promise<ActivityEntry[]> {
  return withTenant(tenantId, async (tx) => {
    const out: ActivityEntry[] = [];
    const logged = await tx.select().from(complaints).where(and(eq(complaints.tenantId, tenantId), gte(complaints.createdAt, start), lt(complaints.createdAt, end)));
    for (const c of logged)
      out.push({ at: c.createdAt.toISOString(), by: c.reportedByName || "Someone", user_id: c.reportedBy, text: `Logged complaint ${formatRef(c.refNo)} from ${c.customerName}, ${c.place} (${c.itemName})`, flag: false, reason: null, link: `/c/${c.id}` });
    const evs = await tx
      .select({ e: complaintEvents, refNo: complaints.refNo, customer: complaints.customerName })
      .from(complaintEvents)
      .innerJoin(complaints, and(eq(complaints.id, complaintEvents.complaintId), eq(complaints.tenantId, complaintEvents.tenantId)))
      .where(and(eq(complaintEvents.tenantId, tenantId), gte(complaintEvents.createdAt, start), lt(complaintEvents.createdAt, end)));
    for (const { e, refNo, customer } of evs) {
      const ref = `${formatRef(refNo)} (${customer})`;
      const note = e.text?.trim() || "";
      const text = { in_progress: `Complaint ${ref} marked In progress`, resolved: `Resolved complaint ${ref}${note ? `: ${note}` : ""}`, reopened: `Reopened complaint ${ref}`, note: `Note on complaint ${ref}: ${note}` }[e.kind];
      out.push({ at: e.createdAt.toISOString(), by: e.createdByName || "Someone", user_id: e.createdBy, text: text.slice(0, 1000), flag: e.kind === "reopened", reason: e.kind === "reopened" && note ? note.slice(0, 500) : null, link: `/c/${e.complaintId}` });
    }
    const rows = await tx.select().from(auditLog).where(and(eq(auditLog.tenantId, tenantId), gte(auditLog.at, start), lt(auditLog.at, end)));
    for (const r of rows) out.push(auditEntry(r, r.action === "export.csv" ? `Downloaded the complaints CSV (${String(r.details.complaints ?? "")} complaints)` : describeChange(r.action, r.details)));
    return out;
  });
}
