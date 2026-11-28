import { setOpeningStock, OpeningInput } from "@/server/stock";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: the stock on the books' start date, per group (an estimate). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await setOpeningStock(user, await readJson(req, OpeningInput)));
});
