import { ConfirmInput, confirmRepeat } from "@/server/books";
import { handle, json, readJson, uuidParam } from "@/server/http";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner: save a repeat expense's entry for a month (once a month). */
export const POST = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await confirmRepeat(user, uuidParam((await ctx.params).id), await readJson(req, ConfirmInput)), { status: 201 });
});
