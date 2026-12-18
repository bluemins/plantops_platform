import { dropJson, dropLimit, dropRoute } from "@/server/drop/api";
import { certificates } from "@/server/drop/certificates";
import { appSession } from "@/server/drop/session";
import { clientIp } from "@/server/http";

/** Bluemins Connect 0.7, Elite shops only (403 for Standard): the plant's public certificates and reports. */
export const GET = dropRoute(async (req) => {
  dropLimit(`drop-certificates-ip:${clientIp(req)}`, 120, 60_000);
  const s = await appSession(req);
  dropLimit(`drop-certificates:${s.sessionId}`, 30, 60_000);
  return dropJson(await certificates(s));
});
