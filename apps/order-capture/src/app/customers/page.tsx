import { redirect } from "next/navigation";
import { asLetter } from "@/lib/letters";
import { can } from "@/server/access";
import { customerBrandIndex, pickBrand } from "@/server/customer-brands";
import { bulkSetup } from "@/server/customer-bulk";
import { listCustomers } from "@/server/customers";
import { customerListLeads, leadLetter } from "@/server/leads";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { appNameOf } from "@/server/drop/config";
import { Header } from "../header";
import { BackLink, LinkRow } from "../parts";
import { CustomersEditor } from "./editor";

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** The plant's customers: owner, Order desk and Marketing staff add / edit / switch off; PlantOps support reads. */
export default async function CustomersPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/customers");
  const app = appNameOf(user.tenantId);
  if (!can(user, "view_customers")) redirect("/");
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 100);
  const showOff = one(sp.off) === "1";
  const letter = asLetter(one(sp.l));
  const index = await customerBrandIndex(user, { showOff });
  const brand = pickBrand(index, one(sp.b));
  const loc = one(sp.loc) === "yes" ? "yes" : one(sp.loc) === "no" ? "no" : undefined;
  const leadsOnly = one(sp.lead) === "1";
  const [plant, list, leads] = await Promise.all([
    kit.branding(user.tenantId),
    listCustomers(user, { q, showOff, letter, loc, onlyIds: brand ? index.ids[brand] : undefined }),
    // Never ordered: WhatsApp leads and chats shown without being customers (L8, U8); no brand or shop location
    brand || loc ? null : customerListLeads(user, { q, showOff }),
  ]);
  const leadView = leads && {
    shown: letter ? leads.leads.filter((l) => leadLetter(l.name) === letter) : leads.leads,
    total: leads.leads.length,
    hidden: leads.hidden,
    letters: [...new Set(leads.leads.map((l) => leadLetter(l.name)))],
    byCustomer: leads.byCustomer,
    only: leadsOnly,
    canOrder: can(user, "enter"),
  };
  // only the shown customers' labels go to the page
  const labels = Object.fromEntries(list.customers.filter((c) => index.labels[c.id]).map((c) => [c.id, index.labels[c.id]!]));
  const brands = { labels, palette: index.palette, chips: index.chips, none: index.none };
  // Select mode: the owner only (2026-11-20)
  const bulk = can(user, "customers_bulk") ? await bulkSetup(user) : null;
  return (
    <div className="space-y-5">
      <Header user={user} plant={plant} />
      {can(user, "read") && <BackLink />}
      <h1 className="text-2xl font-bold">Customers</h1>
      {can(user, "leads_view") && !can(user, "read") && (
        <LinkRow href="/leads" note="WhatsApp chats that didn't become an order by themselves">
          WhatsApp leads
        </LinkRow>
      )}
      {can(user, "map_view") && (
        <LinkRow href="/map" note="Every pinned shop on a map, and shops by place">
          🗺 Shop map
        </LinkRow>
      )}
      {can(user, "places") && (
        <LinkRow href="/customers/places" note="Places your customers are in; merge spellings of one place">
          Places
        </LinkRow>
      )}
      {!can(user, "read") && can(user, "location_view") && (
        <LinkRow href="/shops" note="Find a shop and its saved pin">
          Shop locations
        </LinkRow>
      )}
      {list.jarFound > 0 && (
        <LinkRow href={`/jar/customers?q=${encodeURIComponent(q)}`} note="20 L customers have their own list">
          {list.jarFound} 20 L customer{list.jarFound === 1 ? "" : "s"} match{list.jarFound === 1 ? "es" : ""} “{q}”
        </LinkRow>
      )}
      <CustomersEditor list={list} brands={brands} q={q} showOff={showOff} letter={letter} brand={brand} loc={loc} canEdit={can(user, "customers")} plainPhones={user.isSupport} accounts={can(user, "account_view")} dropPhones={can(user, "drop_phones")} brandsLink={can(user, "brands_set")} bulk={bulk} leads={leadView} />
      {can(user, "drop_shops") && (
        <LinkRow href="/customers/drop" note={`Shops switched on for ${app}, last logins`}>
          {app} shops
        </LinkRow>
      )}
      {can(user, "drop_rewards_view") && (
        <LinkRow href="/customers/drop/rewards" note={`Free boxes shops asked for with ${app} points`}>
          Free boxes asked
        </LinkRow>
      )}
      {can(user, "drop_polls_view") && (
        <LinkRow href="/customers/drop/polls" note={`Tap questions for ${app} shops, answers by place and buying size`}>
          {app} polls
        </LinkRow>
      )}
      {can(user, "drop_points_view") && (
        <LinkRow href="/customers/drop/points" note="₹ per point, late payments, free boxes, start date">
          {app} points settings
        </LinkRow>
      )}
      {can(user, "customer_upload") && (
        <LinkRow href="/customers/upload" note="From Google Sheets, Excel or Zoho (CSV)">
          Upload a customer list
        </LinkRow>
      )}
      {can(user, "zoho_import") && (
        <LinkRow href="/customers/zoho" note="Contacts, invoices and payments from Zoho Books (CSV)">
          Import from Zoho
        </LinkRow>
      )}
      {can(user, "zoho_match") && (
        <LinkRow href="/customers/match" note="Link every Zoho contact to one of your customers">
          Match Zoho customers
        </LinkRow>
      )}
    </div>
  );
}
