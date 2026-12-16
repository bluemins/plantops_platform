// The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md, release 2): Document Store's part, its append-only audit log
// (documents added, renewed, corrected with a reason, responsible person changed, archived / restored, CSV and ZIP
// exports). Its rows carry no name, so the platform fills in who from the user id; each document is named by its latest
// version.
import { and, desc, eq, gte, inArray, lt } from "drizzle-orm";
import type { ActivityEntry } from "@plantops/types";
import { actorUserId } from "@plantops/module-kit/activity";
import { schema, withTenant } from "./db";

const { auditLog, documentVersions } = schema;
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));

export function documentWords(action: string, d: Record<string, unknown>, name: string): string {
  switch (action) {
    case "document.created":
      return `Added document ${name}`;
    case "document.renewed":
      return `Renewed ${name}${d.expires_on ? `, new expiry ${show(d.expires_on)}` : ""}`;
    case "document.corrected":
      return `Corrected the details of ${name}`;
    case "document.responsible":
      return `${name}: responsible person ${show(d.from)} → ${show(d.to)}`;
    case "document.archived":
      return `Archived ${name}`;
    case "document.restored":
      return `Restored ${name} from the archive`;
    case "export.documents":
      return `Downloaded the documents CSV (${show(d.documents)} documents)`;
    case "export.documents_bundle":
      return `Downloaded all documents as a ZIP (${show(d.documents)} documents, ${show(d.files)} files)`;
    case "public.show":
      return `Put ${name} on the public website${d.name && d.name !== name ? ` (as "${show(d.name)}")` : ""}`;
    case "public.hide":
      return `Took ${name} off the public website`;
    case "public.edit":
      return `Changed how ${name} shows on the public website`;
    case "public.order":
      return "Changed the order of the documents on the public website";
    default:
      return action;
  }
}

export function documentActivity(tenantId: string, start: Date, end: Date): Promise<ActivityEntry[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(auditLog).where(and(eq(auditLog.tenantId, tenantId), gte(auditLog.at, start), lt(auditLog.at, end)));
    const isDocAction = (a: string) => a.startsWith("document.") || (a.startsWith("public.") && a !== "public.order");
    const ids = [...new Set(rows.filter((r) => isDocAction(r.action) && r.target).map((r) => r.target!))];
    const names = new Map<string, string>();
    if (ids.length)
      for (const v of await tx.select({ id: documentVersions.documentId, name: documentVersions.name }).from(documentVersions).where(and(eq(documentVersions.tenantId, tenantId), inArray(documentVersions.documentId, ids))).orderBy(desc(documentVersions.version)))
        if (!names.has(v.id)) names.set(v.id, v.name);
    return rows.map((r) => {
      const d = (r.details ?? {}) as Record<string, unknown>;
      const name = (r.target && names.get(r.target)) || show(d.name);
      const isDoc = isDocAction(r.action) && !!r.target;
      return {
        at: r.at.toISOString(),
        by: "Someone",
        user_id: actorUserId(r.actor),
        text: documentWords(r.action, d, name),
        flag: r.action === "document.corrected" || r.action === "document.archived",
        reason: typeof d.reason === "string" && d.reason.trim() ? d.reason.trim().slice(0, 500) : null,
        link: isDoc ? `/documents/${r.target}` : null,
      };
    });
  });
}
