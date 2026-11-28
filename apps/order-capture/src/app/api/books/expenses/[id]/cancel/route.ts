import { CancelInput, cancelOtherExpense } from "@/server/books";
import { handle, json, readJson, uuidParam } from "@/server/http";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner: cancel an other expense, with a reason (never deleted). */
export const POST = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await cancelOtherExpense(user, uuidParam((await ctx.params).id), await readJson(req, CancelInput)));
});
