import { after } from "next/server";
import { BillEditInput, editBill, FIELD_LABEL, type EditField } from "@/server/bill-edit";
import { handle, json, readJson, uuidParam } from "@/server/http";
import { kit } from "@/server/kit";
import { billEditNotification } from "@/server/notify";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

/** Owner and Accounts: change a bill's details (never its money), with a reason; owners get a bell after the answer. */
export const POST = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  const id = uuidParam((await ctx.params).id);
  const done = await editBill(user, id, await readJson(req, BillEditInput));
  const fields = (Object.keys(done.changes) as EditField[]).map((k) => FIELD_LABEL[k]);
  after(() => kit.notify(user.tenantId, billEditNotification(user, { id: done.id, number: done.number, customer: done.customer, fields, reason: done.reason })));
  return json({ ok: true, changes: done.changes, zoho_sent: done.zoho_sent });
});
