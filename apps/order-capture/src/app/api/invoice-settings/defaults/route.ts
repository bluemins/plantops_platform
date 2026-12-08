import { handle, json, readJson } from "@/server/http";
import { DefaultsInput, saveInvoiceDefaults } from "@/server/invoice";
import { requireApiUser } from "@/server/session";

/** Owner: the plant's default invoice format and the business name printed on invoices. */
export const PUT = handle(async (req) => {
  const user = await requireApiUser();
  return json(await saveInvoiceDefaults(user, await readJson(req, DefaultsInput)));
});
