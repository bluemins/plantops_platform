import { redirect } from "next/navigation";
import { Card } from "@plantops/ui";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { leadPrefill } from "@/server/leads";
import { orderCopy } from "@/server/order-copy";
import { formProducts } from "@/server/orders";
import { requirePageUser } from "@/server/session";
import { Header } from "../header";
import { BackLink } from "../parts";
import { OrderForm } from "./form";

type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * New order (owner and Order desk): customer by phone, products with quantity and rate, Save. `?from=<order id>`
 * ("Order again" on an old order) starts it with that order's customer, products and quantities (`order-copy.ts`).
 */
export default async function NewOrderPage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const from = Array.isArray(sp.from) ? sp.from[0] : sp.from;
  const leadId = Array.isArray(sp.lead) ? sp.lead[0] : sp.lead;
  const user = await requirePageUser(from ? `/new?from=${encodeURIComponent(from)}` : leadId ? `/new?lead=${encodeURIComponent(leadId)}` : "/new");
  if (!can(user, "enter")) redirect("/");
  const [plant, products] = await Promise.all([kit.branding(user.tenantId), formProducts(user)]);
  const copy = from && products.length ? await orderCopy(user, from, products) : null;
  // Make order from a WhatsApp lead (docs/WHATSAPP_LEADS_PHASE_PLAN.md): products matched by their PlantOps code
  const codes = new Map((await kit.products(user.tenantId)).filter((p) => p.sku_code).map((p) => [p.sku_code!, p.id]));
  const lead = !from && leadId && products.length ? await leadPrefill(user, leadId, products, codes) : null;
  return (
    <div className="space-y-4 pb-48">
      <Header user={user} plant={plant} />
      <BackLink />
      <h1 className="text-2xl font-bold">New order</h1>
      {products.length === 0 ? (
        <Card>
          <p className="font-semibold">Products can&apos;t be loaded right now, try again.</p>
          <p className="mt-1 text-slate-600">If this keeps happening, check the products in PlantOps → Business details → Products.</p>
          <a href="/new" className="mt-3 inline-flex min-h-12 items-center rounded-xl bg-(--brand) px-5 font-semibold text-(--brand-contrast)">
            Try again
          </a>
        </Card>
      ) : (
        <OrderForm products={products} ownerNotified={!user.isOwner} copy={copy} copyFailed={Boolean(from) && !copy} lead={lead} leadFailed={Boolean(leadId) && !from && !lead} />
      )}
    </div>
  );
}
