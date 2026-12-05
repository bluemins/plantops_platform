import { handle, json, readJson } from "@/server/http";
import { MinOnDutyInput, saveMinOnDuty } from "@/server/plan";
import { requireApiUser } from "@/server/session";

/** Owner: the Month plan's minimum on duty (amber below it), or `min: null` for no warning. */
export const PUT = handle(async (req) => {
  const user = await requireApiUser();
  return json(await saveMinOnDuty(user, await readJson(req, MinOnDutyInput)));
});
