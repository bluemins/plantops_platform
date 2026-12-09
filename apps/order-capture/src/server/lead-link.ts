// Make order from a WhatsApp lead (docs/WHATSAPP_LEADS_PHASE_PLAN.md): the link, written inside the order's own save.
// Its own file so orders.ts doesn't import the bot API (leads.ts → bot.ts → orders.ts).
import { and, eq } from "drizzle-orm";
import { formatLeadRef } from "@/lib/leads";
import { requireAccess } from "./access";
import { audit } from "./audit";
import { schema, type OcTx } from "./db";
import { notFound } from "./http";
import type { OcUser } from "./session";

const { whatsappLeads, leadEvents } = schema;

/** Inside the order's own save (createOrder): this order was made from the lead. */
export async function linkLeadOrder(tx: OcTx, user: OcUser, leadId: string, order: { id: string; ref: string }) {
  requireAccess(user, "leads_work");
  const [lead] = await tx.select({ id: whatsappLeads.id, refNo: whatsappLeads.refNo }).from(whatsappLeads).where(and(eq(whatsappLeads.tenantId, user.tenantId), eq(whatsappLeads.id, leadId)));
  if (!lead) throw notFound("That WhatsApp lead was not found. Reload the page and try again.");
  await tx.insert(leadEvents).values({ tenantId: user.tenantId, leadId, kind: "order", orderId: order.id, byUser: user.userId, byName: user.name });
  await audit(tx, user, "lead.order", leadId, { ref: formatLeadRef(lead.refNo), order: order.ref });
}
