import Link from "next/link";
import { fmtDateTime } from "@plantops/module-kit/format";
import { appNameOf } from "@/server/drop/config";
import { signupView } from "@/server/drop/signup";
import { listReturns } from "@/server/returns";
import { SignupCheck } from "../../signup-check";
import { notFound, redirect } from "next/navigation";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { account, istToday } from "@/server/ledger";
import { dropCard } from "@/server/drop/manage";
import { brandsCard } from "@/server/customer-brands";
import { jarDueOf } from "@/server/jar-account";
import { orNotFound } from "@/server/pages";
import { requirePageUser } from "@/server/session";
import { AccountView, pickTab } from "../../account-view";
import { Header } from "../../header";
import { BackLink } from "../../parts";

type Params = Promise<{ id: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** A customer's account: bills, orders, payments, statement (owner, Accounts, Marketing staff; support read-only). */
export default async function CustomerAccountPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const user = await requirePageUser(`/customers/${id}`);
  if (!can(user, "account_view")) redirect("/customers");
  const sp = await searchParams;
  const tab = pickTab(one(sp.tab));
  const range = { from: one(sp.from) || undefined, to: one(sp.to) || undefined };
  const fy = /^\d{4}$/.test(one(sp.fy)) ? Number(one(sp.fy)) : undefined;
  const overview = tab === "overview";
  const [signup, returns] = await Promise.all([
    overview && can(user, "drop_view") ? signupView(user, id).catch(() => null) : null,
    overview && can(user, "returns_view") ? listReturns(user, { customerId: id }).catch(() => []) : [],
  ]);
  const [plant, a, drop, brands, jarDue] = await Promise.all([
    kit.branding(user.tenantId),
    orNotFound(account(user, { kind: "customer", id }, { ...range, fy })),
    can(user, "drop_view") && tab === "overview" ? dropCard(user, id).catch(() => undefined) : undefined,
    can(user, "brands_view") && tab === "overview" ? brandsCard(user, id).catch(() => undefined) : undefined,
    can(user, "jar_view") ? jarDueOf(user, id) : null,
  ]);
  return (
    <div className="space-y-4 pb-8">
      <div className="print:hidden"><Header user={user} plant={plant} /></div>
      <div className="print:hidden"><BackLink href="/customers">← Customers</BackLink></div>
      {signup && !signup.check && signup.at && <SignupCheck customerId={id} canCheck={can(user, "signup_check") && !user.isSupport} appName={appNameOf(user.tenantId)} />}
      {signup?.profile && (
        <section aria-label="Shop profile from the app" className="rounded-2xl border border-slate-200 bg-white p-4 text-sm print:hidden">
          <p className="font-semibold">Shop profile from {appNameOf(user.tenantId)}</p>
          <p>
            {signup.profile.shop_name} · {signup.profile.business} · {signup.profile.place}
            {signup.profile.landmark ? ` · ${signup.profile.landmark}` : ""}
          </p>
          <p className="text-slate-600">
            Contact: {signup.profile.contact_name} · saved {fmtDateTime(signup.profile.at)}
            {signup.check ? ` · ${signup.check.kind === "accepted" ? "accepted after call" : "not a real shop"} by ${signup.check.by}` : ""}
          </p>
        </section>
      )}
      {returns.length > 0 && (
        <section aria-label="Damaged boxes" className="rounded-2xl border border-slate-200 bg-white p-4 text-sm print:hidden">
          <p className="font-semibold">Damaged boxes reported in the app</p>
          <ul className="mt-1 space-y-1">
            {returns.slice(0, 5).map((r) => (
              <li key={r.id}>
                {r.ref}: {r.boxes} {r.unit} of {r.product} from {r.order.ref} · {r.state === "waiting" ? "waiting" : r.state === "declined" ? "turned down" : r.state === "replaced" ? "replaced" : "replace on next order"}
              </li>
            ))}
          </ul>
          <Link href="/returns" className="mt-1 inline-block font-semibold text-(--brand)">All damaged boxes ›</Link>
        </section>
      )}
      <AccountView user={user} a={a} tab={tab} base={`/customers/${id}`} range={range} today={istToday()} show={{ bills: one(sp.bs), pays: one(sp.ps) }} plant={plant ? { name: plant.name, gstin: plant.gstin } : undefined} drop={drop} brands={brands} jarDue={jarDue} />
    </div>
  );
}
