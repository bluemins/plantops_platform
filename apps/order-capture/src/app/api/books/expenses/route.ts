import { addOtherExpense, ExpenseInput } from "@/server/books";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: an expense paid from the bank / UPI / card (409 = looks like one you already have; resend with confirm_duplicate). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await addOtherExpense(user, await readJson(req, ExpenseInput)), { status: 201 });
});
