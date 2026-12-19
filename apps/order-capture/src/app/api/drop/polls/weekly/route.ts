import { AutoInput, setWeekly } from "@/server/drop/weekly-polls";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: weekly polls on / off, or skip / use one question of the list. */
export const POST = handle(async (req) => json(await setWeekly(await requireApiUser(), await readJson(req, AutoInput))));
