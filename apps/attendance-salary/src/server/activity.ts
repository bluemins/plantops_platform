// The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md): Attendance's part, its append-only audit log (fixes, marks
// by the office desk, advances, salary settings and payments, holidays, Month plan, settings) in the same sentences as
// Recent changes. Ordinary QR scans are not changes and stay out (they are on the Today board and each person's days).
import { and, eq, gte, lt } from "drizzle-orm";
import type { ActivityEntry } from "@plantops/types";
import { auditEntry } from "@plantops/module-kit/activity";
import { describeChange } from "@/lib/changes";
import { schema, withTenant } from "./db";

const { auditLog } = schema;

export function attendanceActivity(tenantId: string, start: Date, end: Date): Promise<ActivityEntry[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select().from(auditLog).where(and(eq(auditLog.tenantId, tenantId), gte(auditLog.at, start), lt(auditLog.at, end)));
    return rows.map((r) => auditEntry(r, describeChange(r.action, r.details)));
  });
}
