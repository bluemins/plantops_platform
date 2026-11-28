import { csv } from "@plantops/module-kit/csv";
import { rupees } from "@/lib/ledger";
import type { PlRow } from "@/lib/pl";
import { handle } from "@/server/http";
import { profitAndLoss, readPlParams } from "@/server/pl";
import { requireApiUser } from "@/server/session";

const cell = (v: bigint | null) => (v === null ? "" : rupees(v));

/** Owner (support reads): the Profit & Loss on screen as a CSV, same period (the page's address). Blank = not known yet. */
export const GET = handle(async (req) => {
  const user = await requireApiUser();
  const p = readPlParams(Object.fromEntries(new URL(req.url).searchParams));
  const r = await profitAndLoss(user, p);
  const rows: unknown[][] = [["Profit & Loss", `${r.from} to ${r.to}`, "before GST; management report, not audited"]];
  if (r.pl) {
    const pl = r.pl;
    const line = (x: PlRow, label = x.label) => rows.push([label, ...x.values.map(cell), cell(x.total)]);
    rows.push(["", ...pl.columns.map((c) => c.key), "Total"]);
    line(pl.sales, "Sales (after discounts)");
    rows.push(["Cost of goods"]);
    if (pl.trust.stockUsed.length) line(pl.openingStock, "Opening stock");
    pl.cogs.forEach((x) => line(x, pl.trust.stockUsed.length ? `${x.label} bought` : x.label));
    if (pl.trust.stockUsed.length) line(pl.closingStock, "Closing stock (taken off)");
    line(pl.cogsTotal, pl.trust.stockUsed.length ? "Cost of goods used" : "Cost of goods total");
    line(pl.gross);
    rows.push(["Running costs"]);
    pl.running.forEach((x) => line(x));
    line(pl.runningTotal, "Running costs total");
    line(pl.profit);
    rows.push(["Money out that is not a cost"]);
    pl.notCost.forEach((x) => line(x));
  }
  return new Response(csv(rows), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="profit-and-loss-${r.from}-to-${r.to}.csv"`, "cache-control": "no-store" },
  });
});
