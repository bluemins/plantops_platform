import { clientIp, HttpError, readBody } from "@/server/http";
import { DropError, dropJson, dropLimit, dropRoute } from "@/server/drop/api";
import { appSession } from "@/server/drop/session";
import { addReturnPhoto, MAX_PHOTO_BYTES } from "@/server/returns";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** One photo (raw JPG / PNG / WebP body, already shrunk on the phone) for the shop's own damaged-box request. */
export const POST = dropRoute(async (req) => {
  dropLimit(`drop-return-photo-ip:${clientIp(req)}`, 30, 60_000);
  const s = await appSession(req);
  const id = new URL(req.url).pathname.split("/").at(-2) ?? "";
  if (!UUID.test(id)) throw new DropError(404, "not_found", "That request can't be found");
  let body: Buffer;
  try {
    body = await readBody(req, MAX_PHOTO_BYTES, "A photo can be at most 5 MB");
  } catch (err) {
    if (err instanceof HttpError) throw new DropError(413, "bad_input", err.message);
    throw err;
  }
  return dropJson(await addReturnPhoto(s, id, body), 201);
});
