import { redirect } from "next/navigation";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { placesOverview } from "@/server/places";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { BackLink } from "../../parts";
import { MergeGroup } from "./merge";

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const plural = (n: number) => `${n.toLocaleString("en-IN")} customer${n === 1 ? "" : "s"}`;
const H2 = "text-xs font-semibold tracking-wider text-slate-500 uppercase";

/**
 * Customers → Places (G4 step 1, owner 2026-12-04; mock-up https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G): every
 * place on the switched-on customers, look-alike spellings with Merge (owner), and all places. Support reads.
 */
export default async function PlacesPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/customers/places");
  if (!can(user, "places")) redirect("/");
  const q = one((await searchParams).q).trim().slice(0, 100);
  const [plant, o] = await Promise.all([kit.branding(user.tenantId), placesOverview(user)]);
  const shown = q ? o.places.filter((p) => p.place.toLowerCase().includes(q.toLowerCase())) : o.places;
  return (
    <div className="space-y-4 pb-8">
      <Header user={user} plant={plant} />
      <BackLink href="/customers">← Customers</BackLink>
      <h1 className="text-2xl font-bold">Places</h1>
      <p className="text-sm text-slate-600">
        Every place typed on your customers. Merge spellings of one place so the map, routes and &quot;orders by place&quot; count it once.
      </p>

      <section className="space-y-2">
        <h2 className={H2}>Spelled more than one way ({o.spellings.length})</h2>
        {o.spellings.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600">No look-alike spellings found.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {o.spellings.map((g) => (
              <li key={g.names.map((x) => x.place).join("|")} className="space-y-2 px-3 py-3">
                <p className="break-words">
                  {g.names.map((x, i) => (
                    <span key={x.place}>
                      {i > 0 && " · "}
                      <strong className="whitespace-pre-wrap">{x.place}</strong> <span className="text-slate-500">({x.count})</span>
                    </span>
                  ))}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-slate-500">{plural(g.names.reduce((s, x) => s + x.count, 0))}</span>
                  {o.canMerge && <MergeGroup names={g.names} />}
                </div>
              </li>
            ))}
          </ul>
        )}
        {o.spellings.length > 0 && <p className="text-sm text-slate-600">Two different villages shown here by mistake? Just leave them. Nothing changes until you merge.</p>}
      </section>

      <section className="space-y-2">
        <h2 className={H2}>All places ({o.places.length})</h2>
        <form className="flex gap-2" action="/customers/places">
          <label className="sr-only" htmlFor="place-q">Find a place</label>
          <input id="place-q" name="q" type="search" defaultValue={q} placeholder="Find a place" className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-base" />
          <button type="submit" className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold">Find</button>
        </form>
        {shown.length === 0 ? (
          <p className="text-sm text-slate-600">{q ? `No place has "${q}".` : "No customers yet."}</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {shown.map((p) => (
              <li key={p.place} className="flex items-center justify-between gap-3 px-3 py-3">
                <span className="break-words whitespace-pre-wrap">{p.place}</span>
                <a href={`/customers?q=${encodeURIComponent(p.place.trim())}`} className="shrink-0 text-sm font-semibold text-(--brand)">
                  {plural(p.count)} ›
                </a>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-slate-600">Switched-off customers are not counted.</p>
      </section>
    </div>
  );
}
