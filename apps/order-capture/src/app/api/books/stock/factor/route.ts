import { setStockFactor, FactorInput } from "@/server/stock";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: 1 counted unit = N bought units (null = from Floor Stock's Contents). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await setStockFactor(user, await readJson(req, FactorInput)));
});
