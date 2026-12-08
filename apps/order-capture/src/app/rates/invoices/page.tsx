import { redirect } from "next/navigation";
import { can } from "@/server/access";
import { invoiceSettings } from "@/server/invoice";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { BackLink } from "../../parts";
import { InvoiceSettingsForm } from "./invoice-settings";

/** Rates → GST invoices (GI1, docs/GST_INVOICE_PHASE_PLAN.md): owner edits, PlantOps support reads. */
export default async function InvoiceSettingsPage() {
  const user = await requirePageUser("/rates/invoices");
  if (!can(user, "invoice_settings_view")) redirect("/");
  const [plant, s] = await Promise.all([kit.branding(user.tenantId), invoiceSettings(user)]);
  return (
    <div className="space-y-5 pb-8">
      <Header user={user} plant={plant} />
      <BackLink href="/rates">← Rates</BackLink>
      <h1 className="text-2xl font-bold">GST invoices</h1>
      <p className="text-slate-600">A bill saved with the GST tick gets the next number below and is your tax invoice. Print it from the bill&apos;s page.</p>
      <InvoiceSettingsForm s={s} canEdit={can(user, "invoice_settings")} />
    </div>
  );
}
