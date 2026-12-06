import { handle, json } from "@/server/http";
import { startPlaceList } from "@/server/places";
import { requireApiUser } from "@/server/session";

/** Owner, first time only: start the place list from the places already on customers (G4 step 2). */
export const POST = handle(async () => {
  const user = await requireApiUser();
  return json(await startPlaceList(user));
});
