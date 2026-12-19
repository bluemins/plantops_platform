import { requireUser } from "@/server/auth";
import { handle, json } from "@/server/http";
import { jarSummaryForUser } from "@/server/summary";

/** The 20 L card: customers, who owe, to post: counts only, fetched from Sales right now. */
export const GET = handle(async (req) => {
  const user = await requireUser(req);
  return json(await jarSummaryForUser(user));
});
