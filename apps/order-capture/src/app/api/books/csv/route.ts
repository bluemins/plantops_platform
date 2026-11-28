import { csv } from "@plantops/module-kit/csv";
import { otherExpensesCsvRows } from "@/server/books";
import { badRequest, handle } from "@/server/http";
import { requireApiUser } from "@/server/session";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Owner (support reads): other expenses from ?from= to ?to= as a CSV. */
export const GET = handle(async (req) => {
  const user = await requireApiUser();
  const q = new URL(req.url).searchParams;
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  if (!YMD.test(from) || !YMD.test(to) || from > to) throw badRequest("from / to as YYYY-MM-DD");
  const rows = await otherExpensesCsvRows(user, from, to);
  const heads = ["Ref", "Date", "Group", "Amount", "Paid from", "Account", "Paid to", "Note", "Entered by", "Status"] as const;
  return new Response(csv([[...heads], ...rows.map((r) => heads.map((h) => r[h]))]), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="other-expenses-${from}-to-${to}.csv"`, "cache-control": "no-store" },
  });
});
