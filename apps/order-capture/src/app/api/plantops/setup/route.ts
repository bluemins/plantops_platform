import { verifySummaryRequest } from "@plantops/auth";
import { kit } from "@/server/kit";
import { setupFor } from "@/server/setup";

/** Business details → Setup checklist (docs/SETUP_CHECKLIST_PHASE_PLAN.md). Only the platform can call this: a 60-second
 * ticket signed with its key, for one plant, with view "setup" (a tile ticket is refused). Counts and yes / no only. */
export async function GET(req: Request) {
  const ask = await verifySummaryRequest(req.headers.get("authorization"), { audience: kit.moduleId, keys: kit.keys() }).catch(() => null);
  if (!ask || ask.view !== "setup") return Response.json({ error: "Not a valid platform request" }, { status: 401 });
  return Response.json(await setupFor(ask.tenant_id), { headers: { "cache-control": "no-store" } });
}
