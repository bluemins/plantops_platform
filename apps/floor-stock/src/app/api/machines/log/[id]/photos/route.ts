import { addEntryPhoto } from "@/server/machines";
import { handleUpload, json, uuidParam } from "@/server/http";
import { requireApiUser } from "@/server/session";
import { MAX_PHOTO_BYTES } from "@/server/storage";

type Ctx = { params: Promise<{ id: string }> };

/** One photo (raw body, shrunk on the phone) for an entry: whoever entered it, or the owner, within 24 h; at most 3. */
export const POST = handleUpload(MAX_PHOTO_BYTES, async (_req, body, ctx: Ctx) => {
  const user = await requireApiUser();
  return json(await addEntryPhoto(user, uuidParam((await ctx.params).id), body), { status: 201 });
});
