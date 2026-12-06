import { MachineItemPatch, updateMachineItem } from "@/server/machines";
import { handle, json, readJson, uuidParam } from "@/server/http";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner: rename, "change every N days", switch off / on. */
export const PATCH = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await updateMachineItem(user, uuidParam((await ctx.params).id), await readJson(req, MachineItemPatch)));
});
