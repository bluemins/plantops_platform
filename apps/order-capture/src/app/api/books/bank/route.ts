import { addBankAccount, AccountInput } from "@/server/bank";
import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";

/** Owner: add a bank account (last 4 digits only) with its balance on the day before the books start. */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await addBankAccount(user, await readJson(req, AccountInput)), { status: 201 });
});
