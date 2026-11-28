import { editRepeat, RepeatEdit } from "@/server/books";
import { handle, json, readJson, uuidParam } from "@/server/http";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner: change a repeat expense's amount / day / group, or switch it off. */
export const PATCH = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await editRepeat(user, uuidParam((await ctx.params).id), await readJson(req, RepeatEdit)));
});
