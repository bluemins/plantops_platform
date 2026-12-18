import { redirect } from "next/navigation";
import { can } from "@/server/access";
import { dropShops } from "@/server/drop/manage";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { appNameOf } from "@/server/drop/config";
import { Header } from "../../header";
import { BackLink } from "../../parts";

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Owner (and support): the shops switched on for the Drop app, with the pilot's numbers (mock-up 4). */
export default async function DropShopsPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/customers/drop");
  const app = appNameOf(user.tenantId);
  if (!can(user, "drop_shops")) redirect("/customers");
  const sp = await searchParams;
  const brand = one(sp.brand).slice(0, 40);
  const tier = one(sp.tier) === "elite" ? "elite" : one(sp.tier) === "standard" ? "standard" : "";
  const [plant, data] = await Promise.all([kit.branding(user.tenantId), dropShops(user)]);
  const brands = [...new Set(data.shops.flatMap((s) => s.brands.slice(1)))].sort((a, b) => a.localeCompare(b));
  const shown = data.shops
    .filter((s) => !brand || s.brands.some((b) => b.toLowerCase() === brand.toLowerCase()))
    .filter((s) => !tier || s.tier === tier);
  const link = (b: string, t: string) => {
    const q = new URLSearchParams();
    if (b) q.set("brand", b);
    if (t) q.set("tier", t);
    return `/customers/drop${q.size ? `?${q}` : ""}`;
  };
  const chip = (on: boolean) => `min-h-11 rounded-full px-3 py-2.5 font-semibold ${on ? "bg-(--brand) text-(--brand-contrast)" : "border border-slate-300 bg-white"}`;
  const box = "rounded-xl border border-slate-200 bg-white p-3";
  return (
    <div className="space-y-4 pb-8">
      <Header user={user} plant={plant} />
      <BackLink href="/customers">← Customers</BackLink>
      <h1 className="text-2xl font-bold">{app} shops</h1>
      {!data.set_up && <p className="text-sm text-slate-600">The customer app isn&apos;t set up for this plant yet.</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className={box}><p className="text-xl font-bold">{data.counts.on}</p><p className="text-xs text-slate-600">switched on</p></div>
        <div className={box}><p className="text-xl font-bold">{data.counts.elite}</p><p className="text-xs text-slate-600">★ Elite</p></div>
        <div className={box}><p className="text-xl font-bold">{data.counts.logged_in}</p><p className="text-xs text-slate-600">logged in</p></div>
        <div className={box}><p className="text-xl font-bold">{data.counts.used_week}</p><p className="text-xs text-slate-600">used this week</p></div>
      </div>
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Customer type">
        <a href={link(brand, "")} className={chip(!tier)}>All types</a>
        <a href={link(brand, "standard")} className={chip(tier === "standard")}>Standard</a>
        <a href={link(brand, "elite")} className={chip(tier === "elite")}>★ Elite</a>
      </nav>
      {brands.length > 0 && (
        <nav className="flex flex-wrap gap-2 text-sm" aria-label="Brand">
          <a href={link("", tier)} className={chip(!brand)}>All</a>
          {brands.map((b) => (
            <a key={b} href={link(b, tier)} className={chip(brand.toLowerCase() === b.toLowerCase())}>
              {b} ticked
            </a>
          ))}
        </nav>
      )}
      {shown.length === 0 && data.shops.length > 0 ? (
        <p className="text-sm text-slate-600">No shop matches these filters.</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-slate-600">No shop is switched on yet. Switch a shop on from its customer page (Overview → {app}).</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {shown.map((s) => (
            <li key={s.id} className="flex items-start justify-between gap-3 p-3">
              <div className="min-w-0">
                <a href={`/customers/${s.id}`} className="font-semibold text-(--brand) hover:underline">{s.name}</a>
                {s.tier === "elite" && <span className="ml-2 rounded-md bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">★ Elite</span>}
                <p className="text-xs text-slate-600">{s.place} · {s.phones} {s.phones === 1 ? "phone" : "phones"} · {s.brands.join(", ")}</p>
              </div>
              <p className={`shrink-0 text-right text-xs ${s.last_login ? "text-slate-600" : "font-semibold text-amber-800"}`}>
                {s.last_login ? <>Last login<br />{when(s.last_login)}</> : <>Never<br />logged in</>}
              </p>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-slate-500">Owner only. These numbers help judge the pilot.</p>
    </div>
  );
}
