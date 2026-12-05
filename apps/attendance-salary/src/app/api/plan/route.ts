import { handle, json, readJson } from "@/server/http";
import { PlanDaysInput, setPlanDays } from "@/server/plan";
import { requireApiUser } from "@/server/session";

/** Owner or Supervisor: one person's plan on one or more days (Working / Weekly off / Leave / Holiday + note). Planning only. */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await setPlanDays(user, await readJson(req, PlanDaysInput)), { status: 201 });
});
