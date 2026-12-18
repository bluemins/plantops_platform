import { handle, json, readJson } from "@/server/http";
import { addScheme, SchemeInput } from "@/server/schemes";
import { requireApiUser } from "@/server/session";

/** Owner: a new scheme ("every 12 boxes, 1 free") for a product, on customer-app orders of Standard shops. */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await addScheme(user, await readJson(req, SchemeInput)), { status: 201 });
});
