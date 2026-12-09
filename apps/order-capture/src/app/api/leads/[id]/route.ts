import { handle, json, readJson, uuidParam } from "@/server/http";
import { addLeadEvent, LeadEventInput } from "@/server/leads";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** A note on a WhatsApp lead, Not interested (with a reason) or Open again (owner, Order desk, Marketing staff). */
export const POST = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await addLeadEvent(user, uuidParam((await ctx.params).id), await readJson(req, LeadEventInput)));
});
