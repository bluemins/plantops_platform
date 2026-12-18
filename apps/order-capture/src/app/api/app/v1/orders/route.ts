import { after } from "next/server";
import { dropBody, dropJson, dropLimit, dropRoute } from "@/server/drop/api";
import { AppOrderInput, appCreateOrder, notifyAppOrder } from "@/server/drop/orders";
import { pushOrder } from "@/server/drop/push";
import { appSession } from "@/server/drop/session";
import { clientIp } from "@/server/http";

/**
 * Bluemins Connect 0.7: the shop sends an order. The same request key again returns the same order (200) and tells
 * nobody again. Staff get the new-order alert and the shop's phones "Order received" after the answer.
 */
export const POST = dropRoute(async (req) => {
  dropLimit(`drop-orders-ip:${clientIp(req)}`, 30, 60_000);
  const s = await appSession(req);
  const { order, answer } = await appCreateOrder(s, await dropBody(req, AppOrderInput));
  if (order.created)
    after(async () => {
      await notifyAppOrder(s, order, answer);
      await pushOrder(s.app.tenantId, order.id, "received");
    });
  return dropJson(answer, order.created ? 201 : 200);
});
