import { dropBody, dropJson, dropRoute } from "@/server/drop/api";
import { appSession } from "@/server/drop/session";
import { appProfile, ProfileInput, saveProfile } from "@/server/drop/signup";

/** Bluemins Connect 0.9: the shop's own profile (business kind, name, contact, place, landmark). */
export const GET = dropRoute(async (req) => dropJson(await appProfile(await appSession(req))));

/** Save it; every save is kept. */
export const POST = dropRoute(async (req) => {
  const s = await appSession(req);
  return dropJson(await saveProfile(s, await dropBody(req, ProfileInput)));
});
