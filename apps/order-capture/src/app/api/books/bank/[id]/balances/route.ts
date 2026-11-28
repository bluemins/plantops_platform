import { BalanceInput, setBankBalance } from "@/server/bank";
import { handle, json, readJson, uuidParam } from "@/server/http";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner: a month-end balance from the statement (a second one for the same day needs a reason). */
export const POST = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await setBankBalance(user, uuidParam((await ctx.params).id), await readJson(req, BalanceInput)), { status: 201 });
});
