import { z } from "zod";
import { handle, json, readJson, uuidParam } from "@/server/http";
import { setPlaceActive } from "@/server/places";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner: switch a place off (no longer suggested; customers keep it) or back on (G4 step 2). */
export const POST = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  const { active } = await readJson(req, z.object({ active: z.boolean() }).strict());
  return json(await setPlaceActive(user, uuidParam((await ctx.params).id), active));
});
