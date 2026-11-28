import { addBankStatementCopy, MAX_COPY_BYTES } from "@/server/bank";
import { handleUpload, json, uuidParam } from "@/server/http";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner: a statement copy (PDF, or a photo shrunk on the phone) for one balance; ?name= the file name. */
export const POST = handleUpload(MAX_COPY_BYTES, async (req, body, ctx: Ctx) => {
  const user = await requireApiUser();
  const name = new URL(req.url).searchParams.get("name");
  return json(await addBankStatementCopy(user, uuidParam((await ctx.params).id), body, name), { status: 201 });
});
