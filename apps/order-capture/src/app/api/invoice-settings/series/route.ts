import { handle, json, readJson } from "@/server/http";
import { saveInvoiceSeries, SeriesInput } from "@/server/invoice";
import { requireApiUser } from "@/server/session";

/** Owner: the GST invoice number series (GI1). The next number can only go up. */
export const PUT = handle(async (req) => {
  const user = await requireApiUser();
  return json(await saveInvoiceSeries(user, await readJson(req, SeriesInput)));
});
