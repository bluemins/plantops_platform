import { dropJson, dropLimit, dropRoute } from "@/server/drop/api";
import { eliteDeliveries } from "@/server/drop/elite";
import { appSession } from "@/server/drop/session";
import { clientIp } from "@/server/http";

/** Bluemins Connect, Elite shops only (403 for Standard): the last 12 months' deliveries with amounts. */
export const GET = dropRoute(async (req) => {
  dropLimit(`drop-deliveries-ip:${clientIp(req)}`, 120, 60_000);
  const s = await appSession(req);
  dropLimit(`drop-deliveries:${s.sessionId}`, 30, 60_000);
  return dropJson(await eliteDeliveries(s));
});
