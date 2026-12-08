import { z } from "zod";
import { markMonthFiled } from "@/server/gstr1";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: mark a month as filed with GST (final). Body { month: "2026-12", confirm: "December" }. */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  const input = await readJson(req, z.object({ month: z.string().max(7), confirm: z.string().max(20) }));
  return json(await markMonthFiled(user, input));
});
