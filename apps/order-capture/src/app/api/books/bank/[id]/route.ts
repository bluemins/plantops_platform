import { AccountEdit, editBankAccount } from "@/server/bank";
import { handle, json, readJson, uuidParam } from "@/server/http";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner: rename an account, change its kind, switch it off / on. */
export const PATCH = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await editBankAccount(user, uuidParam((await ctx.params).id), await readJson(req, AccountEdit)));
});
