import { after } from "next/server";
import { botRoute } from "@/server/bot";
import { kit } from "@/server/kit";
import { botLead, LeadInput } from "@/server/leads";

/**
 * WhatsApp bot: a chat it couldn't turn into an order (201), or the same lead again for a repeated lead_key (200,
 * created: false). Owners (and people ticked for Sales alerts) get "WhatsApp lead" after the answer, once.
 * Works while ORDER_BOT_ORDERS=off too: then every chat is a lead.
 */
export const POST = botRoute(LeadInput, async (key, input) => {
  const { answer, notification } = await botLead(key, input);
  if (notification) after(() => kit.notify(key.tenant_id, notification));
  return Response.json(answer, { status: answer.created ? 201 : 200 });
});
