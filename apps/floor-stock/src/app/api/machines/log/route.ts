import { after } from "next/server";
import { LogInput, logChange, loggedNotification, notifyOwners } from "@/server/machines";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner or store keeper: one change (today or up to 365 days back). Photos follow, one per request. */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  const saved = await logChange(user, await readJson(req, LogInput));
  // owners' bell after the answer (never for the owner's own entry)
  const note = loggedNotification(user, saved);
  if (note) after(() => notifyOwners(user.tenantId, note));
  return json(saved, { status: 201 });
});
