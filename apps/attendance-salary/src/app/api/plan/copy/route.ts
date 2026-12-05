import { handle, json, readJson } from "@/server/http";
import { copyWeeklyOffs, CopyInput } from "@/server/plan";
import { requireApiUser } from "@/server/session";

/** Owner or Supervisor: "Copy last month's weekly offs" into a month (today or later, plain working days only). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await copyWeeklyOffs(user, await readJson(req, CopyInput)), { status: 201 });
});
