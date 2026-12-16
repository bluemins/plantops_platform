import { activityForOwner } from "@/server/activity";
import { requireTenantAdmin } from "@/server/auth";
import { handle, json } from "@/server/http";

/** The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md): every module's changes for ?from=&to= (India dates, ≤ 31 days),
 * read live and never stored. Owners only. */
export const GET = handle(async (req) => {
  const user = await requireTenantAdmin(req);
  const q = new URL(req.url).searchParams;
  return json(await activityForOwner(user, q.get("from") ?? "", q.get("to") ?? ""));
});
