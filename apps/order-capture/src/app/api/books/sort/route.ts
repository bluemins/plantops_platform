import { saveSort, SortInput } from "@/server/books";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: cost groups for purchase items and cash-book expense types ("Save all"). */
export const PUT = handle(async (req) => {
  const user = await requireApiUser();
  return json(await saveSort(user, await readJson(req, SortInput)));
});
