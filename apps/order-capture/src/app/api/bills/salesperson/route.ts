import { after } from "next/server";
import { SetSalespersonInput, setSalespersonMany } from "@/server/bill-edit";
import { handle, json, readJson } from "@/server/http";
import { kit } from "@/server/kit";
import { billBatchNotification } from "@/server/notify";
import { requireApiUser } from "@/server/session";

/** Owner and Accounts: set the salesperson on many bills that have none (one reason); one bell for the batch. */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  const done = await setSalespersonMany(user, await readJson(req, SetSalespersonInput));
  if (done.done.length) after(() => kit.notify(user.tenantId, billBatchNotification(user, { batch: done.batch, count: done.done.length, reason: done.reason })));
  return json({ ok: true, done: done.done, skipped: done.skipped });
});
