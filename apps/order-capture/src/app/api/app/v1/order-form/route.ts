import { dropJson, dropLimit, dropRoute } from "@/server/drop/api";
import { orderForm } from "@/server/drop/orders";
import { appSession } from "@/server/drop/session";
import { clientIp } from "@/server/http";

/** Bluemins Connect 0.7: what the order screen needs (products, last delivery's boxes, days, a pending order). No rates. */
export const GET = dropRoute(async (req) => {
  dropLimit(`drop-order-form-ip:${clientIp(req)}`, 120, 60_000);
  const s = await appSession(req);
  dropLimit(`drop-order-form:${s.sessionId}`, 30, 60_000);
  return dropJson(await orderForm(s));
});
