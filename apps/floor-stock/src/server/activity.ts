// The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md): Floor Stock's part, its append-only audit log (counts saved
// and corrected, sections and items, limits, recipes, Machine log) in the same sentences as Recent changes, plus counts
// saved and CSV downloads, which Recent changes leaves out.
import { and, eq, gte, lt } from "drizzle-orm";
import type { ActivityEntry } from "@plantops/types";
import { auditEntry } from "@plantops/module-kit/activity";
import { describeChange } from "@/lib/changes";
import { schema, withTenant } from "./db";

const { auditLog, sections } = schema;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function stockActivity(tenantId: string, start: Date, end: Date): Promise<ActivityEntry[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(auditLog).where(and(eq(auditLog.tenantId, tenantId), gte(auditLog.at, start), lt(auditLog.at, end)));
    const names = new Map((await tx.select({ id: sections.id, name: sections.name }).from(sections).where(eq(sections.tenantId, tenantId))).map((s) => [s.id, s.name]));
    return rows.map((r) => {
      const isCount = r.action === "count.submit" || r.action === "count.correct";
      return auditEntry(r, describeChange(r.action, r.target, r.details, names), isCount && r.target && DAY.test(r.target) ? `/day/${r.target}` : null);
    });
  });
}
