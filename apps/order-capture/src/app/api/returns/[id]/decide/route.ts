import { after } from "next/server";
import { handle, json, readJson, uuidParam } from "@/server/http";
import { DecideInput, decideReturn, pushReturn } from "@/server/returns";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner, Order desk: replace (free boxes on the pending or next order) or turn down a damaged-box request, once. */
export const POST = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  const d = await decideReturn(user, uuidParam((await ctx.params).id), await readJson(req, DecideInput));
  after(() => pushReturn(user.tenantId, d));
  return json(d);
});
