import { handle, json, readJson } from "@/server/http";
import { addPlace, AddPlaceInput, placeSuggestions } from "@/server/places";
import { requireApiUser } from "@/server/session";

/** The place list for a customer place box (G4 step 2): switched-on places with customer counts; empty = not started. */
export const GET = handle(async () => {
  const user = await requireApiUser();
  return json(await placeSuggestions(user));
});

/** Add a place to the list (owner, Order desk, Accounts, Marketing staff; G4-c). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await addPlace(user, await readJson(req, AddPlaceInput)));
});
