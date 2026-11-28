import { addRepeat, RepeatInput } from "@/server/books";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: a repeat expense (rent, internet, EMI ...), confirmed once a month. */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await addRepeat(user, await readJson(req, RepeatInput)), { status: 201 });
});
