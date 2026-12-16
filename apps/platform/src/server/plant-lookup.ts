import { eq } from "drizzle-orm";
import type { ModuleId } from "@plantops/types";
import { resolveTenant } from "./auth";
import { schema, withTenant } from "./db";
import { HttpError } from "./http";
import { authenticateModule, enabledModules } from "./sso";

/**
 * The only modules that may look a plant up by its code, because their public pages know the plant only from the
 * address: Job applications (jobs.bluemins.life/<code>, docs/JOB_APPLICATIONS_PHASE_PLAN.md) and Document Store's
 * public documents for the plant's website (docs/PUBLIC_DOCUMENTS_PHASE_PLAN.md, owner 2026-12-16).
 */
const LOOKUP_MODULES: ReadonlySet<ModuleId> = new Set<ModuleId>(["job_applications", "document_store"]);
const CODE = /^[A-Za-z0-9_-]{3,32}$/;

/** One answer for every refusal, so nobody can find out which plant codes exist or which plants use the module. */
const unavailable = () => new HttpError(404, "This page is not available");

/** Plant code -> { tenant_id, name }, only for an active plant with the CALLING module switched on. Nothing else. */
export async function plantByCode(req: Request, code: string): Promise<{ tenant_id: string; name: string }> {
  const caller = await authenticateModule(req).catch(() => null);
  if (!caller || !LOOKUP_MODULES.has(caller) || !CODE.test(code)) throw unavailable();
  const tenantId = await resolveTenant(code); // active plants only, code upper-cased
  if (!tenantId) throw unavailable();
  const plant = await withTenant(tenantId, async (tx) => {
    if (!(await enabledModules(tx, tenantId)).includes(caller)) return null;
    const [t] = await tx.select({ name: schema.tenants.name }).from(schema.tenants).where(eq(schema.tenants.id, tenantId));
    return t ?? null;
  });
  if (!plant) throw unavailable();
  return { tenant_id: tenantId, name: plant.name };
}
