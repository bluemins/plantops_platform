import { INVOICE_FORMATS, type InvoiceFormat } from "@/lib/invoice";
import { badRequest, handle, json, readJson } from "@/server/http";
import { FormatInput, saveFormatSettings } from "@/server/invoice";
import { requireApiUser } from "@/server/session";

type Ctx = { params: Promise<{ format: string }> };

/** Owner: one invoice format's own settings (bank, declaration, jurisdiction, signature, footer). */
export const PUT = handle(async (req, ctx: Ctx) => {
  const user = await requireApiUser();
  const { format } = await ctx.params;
  if (!(INVOICE_FORMATS as readonly string[]).includes(format)) throw badRequest("Unknown format");
  return json(await saveFormatSettings(user, format as InvoiceFormat, await readJson(req, FormatInput)));
});
