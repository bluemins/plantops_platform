import { handle, json, readJson } from "@/server/http";
import { PlanShareInput, setPlanShare } from "@/server/plan";
import { requireApiUser } from "@/server/session";

/** Owner: "Can see Month plan" for one person (Staff → person). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await setPlanShare(user, await readJson(req, PlanShareInput)));
});
