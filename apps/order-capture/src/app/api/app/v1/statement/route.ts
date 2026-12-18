import { dropJson, dropLimit, dropRoute } from "@/server/drop/api";
import { eliteStatement } from "@/server/drop/elite";
import { appSession } from "@/server/drop/session";
import { clientIp } from "@/server/http";

/** Bluemins Connect, Elite shops only (403 for Standard): the statement ?from=YYYY-MM-DD&to=YYYY-MM-DD (default 12 months). */
export const GET = dropRoute(async (req) => {
  dropLimit(`drop-statement-ip:${clientIp(req)}`, 120, 60_000);
  const s = await appSession(req);
  dropLimit(`drop-statement:${s.sessionId}`, 30, 60_000);
  const q = new URL(req.url).searchParams;
  return dropJson(await eliteStatement(s, { from: q.get("from"), to: q.get("to") }));
});
