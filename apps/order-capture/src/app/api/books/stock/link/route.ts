import { linkPurchaseItem, LinkInput } from "@/server/stock";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: link a purchase item to a Floor Stock item (null = unlink). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await linkPurchaseItem(user, await readJson(req, LinkInput)));
});
