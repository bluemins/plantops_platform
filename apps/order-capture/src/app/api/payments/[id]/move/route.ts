import { handle, json, readJson, uuidParam } from "@/server/http";
import { MoveInput, movePayment } from "@/server/jar-account";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner: move a payment between a customer's boxes and 20 L accounts, with a reason. */
export const POST = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await movePayment(user, uuidParam((await ctx.params).id), await readJson(req, MoveInput)));
});
