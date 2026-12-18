import { dropJson, dropLimit, dropRoute } from "@/server/drop/api";
import { elitePayments } from "@/server/drop/elite";
import { appSession } from "@/server/drop/session";
import { clientIp } from "@/server/http";

/** Bluemins Connect, Elite shops only (403 for Standard): the last 12 months' payments with amounts. */
export const GET = dropRoute(async (req) => {
  dropLimit(`drop-payments-ip:${clientIp(req)}`, 120, 60_000);
  const s = await appSession(req);
  dropLimit(`drop-payments:${s.sessionId}`, 30, 60_000);
  return dropJson(await elitePayments(s));
});
