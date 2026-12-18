import { handle, json, uuidParam } from "@/server/http";
import { endScheme } from "@/server/schemes";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner: end a scheme now (orders already saved keep their free boxes). */
export const POST = handle(async (_req, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await endScheme(user, uuidParam((await ctx.params).id)));
});
