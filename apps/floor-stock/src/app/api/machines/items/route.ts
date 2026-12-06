import { addMachineItem, addStarterItems, listMachines, MachineItemInput } from "@/server/machines";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";
import { z } from "zod";

/** The Machine log list with each item's last change (owner, store keeper, support). `?all=1` includes switched-off items. */
export const GET = handle(async (req) => {
  const user = await requireApiUser();
  return json(await listMachines(user, { all: new URL(req.url).searchParams.get("all") === "1" }));
});

/** Owner: add one item, or `{ "starter": true }` for the starter list (only while the list is empty). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  const body = await readJson(req, z.union([z.object({ starter: z.literal(true) }), MachineItemInput]));
  if ("starter" in body) return json(await addStarterItems(user), { status: 201 });
  return json(await addMachineItem(user, body), { status: 201 });
});
