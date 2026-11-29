import { handle, json, uuidParam } from "@/server/http";
import { setupForSuper } from "@/server/setup";
import { requireSuperAdmin } from "@/server/super-auth";

type Ctx = { params: Promise<{ id: string }> };

/** super_admin reads a plant's Setup checklist (read-only; nothing on it can be changed). */
export const GET = handle(async (req, ctx: Ctx) => {
  await requireSuperAdmin(req);
  return json(await setupForSuper(uuidParam((await ctx.params).id)));
});
