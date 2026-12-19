import { csv } from "@plantops/module-kit/csv";
import { handle } from "@/server/http";
import { jarCsvRows } from "@/server/jar-account";
import { istToday } from "@/server/ledger";
import { requireApiUser } from "@/server/session";

/** Owner: every 20 L customer with what they owe, as a CSV file (formulas neutralised). */
export const GET = handle(async () => {
  const user = await requireApiUser();
  return new Response(csv(await jarCsvRows(user)), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="20L-customers-${istToday()}.csv"`, "cache-control": "no-store" },
  });
});
