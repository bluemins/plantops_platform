import { MachineOrderInput, reorderMachineItems } from "@/server/machines";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: the new order of the whole list. */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await reorderMachineItems(user, (await readJson(req, MachineOrderInput)).ids));
});
