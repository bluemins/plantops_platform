import { dropBody, dropJson, dropRoute } from "@/server/drop/api";
import { appSession } from "@/server/drop/session";
import { saveType, TypeInput } from "@/server/drop/signup";

/** Home's one tap: the shop's kind of business (schemes go by it). Only while Sales holds none. */
export const POST = dropRoute(async (req) => {
  const s = await appSession(req);
  return dropJson(await saveType(s, (await dropBody(req, TypeInput)).business_type));
});
