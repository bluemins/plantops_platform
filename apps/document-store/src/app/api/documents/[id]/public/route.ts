import { ListingInput, publicBox, setListing } from "@/server/public";
import { handle, json, readJson, uuidParam } from "@/server/http";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** The document's Public website box: what is shown and how often it was opened (owner and support). */
export const GET = handle(async (_req, ctx: Ctx) => {
  const user = await requireApiUser();
  if (!user.isOwner && !user.isSupport) return json({ error: "Only the plant owner can see this" }, { status: 403 });
  return json(await publicBox(user, uuidParam((await ctx.params).id)));
});

/** Tick / untick / rename it for the public website (owner only). */
export const POST = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await setListing(user, uuidParam((await ctx.params).id), await readJson(req, ListingInput)));
});
