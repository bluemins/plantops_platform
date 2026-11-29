import { requireTenantAdmin } from "@/server/auth";
import { handle, json } from "@/server/http";
import { setupForOwner } from "@/server/setup";

/** Business details → Setup checklist: which setup steps are done, worked out live (docs/SETUP_CHECKLIST_PHASE_PLAN.md). Owners only. */
export const GET = handle(async (req) => json(await setupForOwner(await requireTenantAdmin(req))));
