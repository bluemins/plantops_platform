import { handle, json, readJson } from "@/server/http";
import { mergePlaces, MergeInput } from "@/server/places";
import { requireApiUser } from "@/server/session";

/** Owner only: every switched-on customer with one of the spellings gets the right place name (G4 step 1). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await mergePlaces(user, await readJson(req, MergeInput)));
});
