import { OrderInput, publicList, setOrder } from "@/server/public";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** The documents on the public website, in page order (owner and support). */
export const GET = handle(async () => {
  const user = await requireApiUser();
  if (!user.isOwner && !user.isSupport) return json({ error: "Only the plant owner can see this" }, { status: 403 });
  return json(await publicList(user));
});

/** Their order on the page (owner only). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await setOrder(user, await readJson(req, OrderInput)));
});
