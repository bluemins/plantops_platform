import { after } from "next/server";
import { clientIp } from "@/server/http";
import { appOf, dropBody, dropJson, dropLimit, dropRoute } from "@/server/drop/api";
import { verifyLoginFull, VerifyInput } from "@/server/drop/login";
import { notifySignup } from "@/server/drop/signup";

/**
 * Drop: check the code; the right one gives a 90-day session token (shown once). A number that was no customer
 * (0.9) becomes a new shop at once (`new_shop: true` in the answer) and staff are told to call it.
 */
export const POST = dropRoute(async (req) => {
  dropLimit(`drop-verify:${clientIp(req)}`, 30, 60 * 60_000);
  const app = await appOf(req);
  const { answer, signup } = await verifyLoginFull(app, await dropBody(req, VerifyInput));
  if (signup) after(() => notifySignup(app, signup));
  return dropJson(answer);
});
