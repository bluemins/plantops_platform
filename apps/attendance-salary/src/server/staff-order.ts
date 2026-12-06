// Staff order (v0.101.0, migration 0016; owner 2026-12-06): the owner arranges the plant's staff once on Staff → Arrange
// staff, and every Attendance list (Today, Mark for someone, Staff, Month plan, Salary, Claims, the CSVs) follows it for
// everyone. Each save is a new row with the whole order (append-only); the newest row is the order.
import { z } from "zod";
import { isAZ } from "@/lib/staff-order";
import { requireAccess } from "./access";
import { audit } from "./audit";
import { schema, withTenant } from "./db";
import { badRequest, conflict } from "./http";
import { activeEmployees } from "./people";
import type { AtUser } from "./session";

export const StaffOrderInput = z.object({
  user_ids: z.array(z.uuid()).max(500, "At most 500 people"),
});

/**
 * Owner: saves the order of the active employees. The list must name each active employee once (someone added or
 * removed meanwhile: 409, reload). The A-Z order is saved as empty ("Usual order"), so new people later fall into
 * their A-Z place. Saving the same order again saves nothing.
 */
export async function saveStaffOrder(user: AtUser, input: z.infer<typeof StaffOrderInput>) {
  requireAccess(user, "staff_order");
  const ids = input.user_ids;
  if (new Set(ids).size !== ids.length) throw badRequest("A person is listed twice");
  const staff = await activeEmployees(user.tenantId);
  if (staff.platformDown) throw conflict("PlantOps can't be reached right now. Try again in a minute.");
  const active = new Set(staff.active.map((p) => p.userId));
  if (ids.length !== active.size || ids.some((id) => !active.has(id))) throw conflict("The staff list changed meanwhile. Open Arrange staff again.");
  const usual = isAZ(ids, staff.active);
  const saved = usual ? [] : ids;
  const now = staff.active.map((p) => p.userId); // the order as it shows today
  if (now.every((id, i) => id === ids[i])) return { changed: false, usual };
  return withTenant(user.tenantId, async (tx) => {
    await tx.insert(schema.staffOrders).values({ tenantId: user.tenantId, userIds: saved, createdBy: user.userId, createdByName: user.name.slice(0, 100) });
    await audit(tx, user, "staff.order", null, { people: ids.length, usual });
    return { changed: true, usual };
  });
}
