import { setStockPrice, PriceInput } from "@/server/stock";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: a typed price, or the extra per box on a finished product, from a date. */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await setStockPrice(user, await readJson(req, PriceInput)), { status: 201 });
});
