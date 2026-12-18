import { handle, json, readJson, uuidParam } from "@/server/http";
import { CheckInput, checkSignup } from "@/server/drop/signup";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner, Order desk: after calling a shop that signed up in the app, "Accepted after call" or "Not a real shop". */
export const POST = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await checkSignup(user, uuidParam((await ctx.params).id), await readJson(req, CheckInput)));
});
