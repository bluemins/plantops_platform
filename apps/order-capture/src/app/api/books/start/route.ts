import { setBooksStart, StartInput } from "@/server/books";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: the books' start date (plant 001: 1 Apr 2026). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await setBooksStart(user, await readJson(req, StartInput)));
});
