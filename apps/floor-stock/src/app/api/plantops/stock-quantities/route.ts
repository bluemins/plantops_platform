import { InvalidTokenError, verifyLookupRequest } from "@plantops/auth";
import { StockQuantities } from "@plantops/types";
import { kit } from "@/server/kit";
import { stockQuantities } from "@/server/stock-quantities";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Sales' Books F2 (owner 2026-11-28): items, Contents, recipes, the closing count on or before each `on` date (comma
 * separated, at most 40) and production from `from` to `to`. Counts only. Only with a lookup ticket (scope stock_quantities).
 */
export async function GET(req: Request) {
  const ticket = await verifyLookupRequest(req.headers.get("authorization"), { audience: kit.moduleId, keys: kit.keys(), scope: "stock_quantities" }).catch((e: unknown) => {
    if (e instanceof InvalidTokenError) return null;
    throw e;
  });
  if (!ticket) return Response.json({ error: "Not a valid PlantOps lookup ticket" }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const on = (q.get("on") ?? "").split(",").filter((d) => YMD.test(d));
  if (on.length > 40) return Response.json({ error: "At most 40 dates" }, { status: 400 });
  const from = YMD.test(q.get("from") ?? "") ? q.get("from") : null;
  const to = YMD.test(q.get("to") ?? "") ? q.get("to") : null;
  return Response.json(StockQuantities.parse(await stockQuantities(ticket.tenant_id, [...new Set(on)], from, to)), { headers: { "cache-control": "no-store" } });
}
