import { csv } from "@plantops/module-kit/csv";
import { rupees } from "@/lib/ledger";
import { STOCK_GROUP_LABEL } from "@/lib/stock-value";
import { badRequest, handle } from "@/server/http";
import { requireApiUser } from "@/server/session";
import { stockValuePage } from "@/server/stock";

/** Owner (support reads): the stock value on ?d= as a CSV. */
export const GET = handle(async (req) => {
  const user = await requireApiUser();
  const v = await stockValuePage(user, new URL(req.url).searchParams.get("d") ?? "");
  if (!v.value) throw badRequest("Floor Stock didn't answer. Try again in a minute.");
  const rows: unknown[][] = [["Stock value", `count of ${v.value.counted_on ?? "none"}`, "before GST; items without a price are not valued"], ["Group", "Item", "Counted", "Unit", "Loose", "Price per unit", "Value"]];
  for (const r of v.value.rows) rows.push([STOCK_GROUP_LABEL[r.group], r.name, r.qty, r.unit, r.second ?? "", r.per_unit ?? "no price", r.value === null ? "" : rupees(r.value)]);
  rows.push(["Total", "", "", "", "", "", rupees(v.value.total)]);
  return new Response(csv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="stock-value-${v.day}.csv"`, "cache-control": "no-store" } });
});
