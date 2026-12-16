import { activityForSuper } from "@/server/activity";
import { handle, json, uuidParam } from "@/server/http";
import { requireSuperAdmin } from "@/server/super-auth";

type Ctx = { params: Promise<{ id: string }> };

/** super_admin reads a plant's Activity log (read-only); each look is a line the owner sees on it. */
export const GET = handle(async (req, ctx: Ctx) => {
  const admin = await requireSuperAdmin(req);
  const q = new URL(req.url).searchParams;
  return json(await activityForSuper(admin.id, uuidParam((await ctx.params).id), q.get("from") ?? "", q.get("to") ?? ""));
});
