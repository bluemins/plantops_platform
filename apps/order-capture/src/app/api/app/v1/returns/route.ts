import { after } from "next/server";
import { clientIp } from "@/server/http";
import { dropBody, dropJson, dropLimit, dropRoute } from "@/server/drop/api";
import { appSession } from "@/server/drop/session";
import { createReturn, notifyStaffReturn, ReturnInput } from "@/server/returns";

/** Bluemins Connect 0.8 (Elite): report damaged boxes from a delivery. Photos follow, one request each. */
export const POST = dropRoute(async (req) => {
  dropLimit(`drop-returns-ip:${clientIp(req)}`, 30, 60_000);
  const s = await appSession(req);
  const r = await createReturn(s, await dropBody(req, ReturnInput));
  after(() => notifyStaffReturn(s, r));
  return dropJson({ id: r.id, ref: r.ref, product: r.product, boxes: r.boxes, order: r.order }, 201);
});
