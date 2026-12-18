import { redirect } from "next/navigation";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { placesOverview } from "@/server/places";
import { requirePageUser } from "@/server/session";
import { appNameOf } from "@/server/drop/config";
import { Header } from "../../header";
import { BackLink } from "../../parts";
import { AddPlace, NotOnList, StartList, SwitchPlace } from "./list";
import { MergeGroup } from "./merge";

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const plural = (n: number) => `${n.toLocaleString("en-IN")} customer${n === 1 ? "" : "s"}`;
/** "4 Dec" in India time */
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const H2 = "text-xs font-semibold tracking-wider text-slate-500 uppercase";

/**
 * Customers → Places (G4 step 1, owner 2026-12-04; mock-up https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G): every
 * place on the switched-on customers, look-alike spellings with Merge (owner), and all places. Support reads.
 */
export default async function PlacesPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/customers/places");
  const app = appNameOf(user.tenantId);
  if (!can(user, "places")) redirect("/");
  const q = one((await searchParams).q).trim().slice(0, 100);
  const [plant, o] = await Promise.all([kit.branding(user.tenantId), placesOverview(user)]);
  // the places the list was started with all carry the same time: "added by" only for later ones
  const startedAt = o.list.reduce<string | null>((m, p) => (m === null || p.created_at < m ? p.created_at : m), null);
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

      {o.startCount > 0 && o.canManage && <StartList count={o.startCount} />}
      {o.list.length === 0 && !o.canManage && <p className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600">The place list isn&apos;t started yet.</p>}

      {o.list.length > 0 && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className={H2}>Your place list ({o.list.filter((p) => p.active).length})</h2>
            {o.canManage && <AddPlace />}
          </div>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {o.list.map((p) => (
              <li key={p.id} className={`flex items-center justify-between gap-3 px-3 py-3 ${p.active ? "" : "bg-slate-50"}`}>
                <div className="min-w-0">
                  <p className={`break-words ${p.active ? "" : "text-slate-500 line-through"}`}>{p.name}</p>
                  <p className="text-xs text-slate-500">
                    {p.active ? plural(p.count) : `Switched off · not suggested · ${plural(p.count)} keep${p.count === 1 ? "s" : ""} it`}
                    {p.created_at !== startedAt && ` · added by ${p.added_by_name}, ${dayOf(p.created_at)}`}
                  </p>
                </div>
                {o.canManage && <SwitchPlace id={p.id} name={p.name} active={p.active} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {o.list.length > 0 && (
        <section className="space-y-2">
          <h2 className={H2}>On customers, not on the list ({o.notOnList.length})</h2>
          {o.notOnList.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600">Every customer&apos;s place is on your list.</p>
          ) : o.canManage ? (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {o.notOnList.map((p) => (
                <NotOnList key={p.place} place={p.place} count={p.count} listed={o.list.filter((x) => x.active).map((x) => x.name).sort((a, b) => a.localeCompare(b))} />
              ))}
            </ul>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {o.notOnList.map((p) => (
                <li key={p.place} className="flex justify-between gap-3 px-3 py-3">
                  <span className="break-words whitespace-pre-wrap">{p.place}</span>
                  <span className="shrink-0 text-sm text-slate-500">{plural(p.count)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-slate-600">The WhatsApp bot, CSV upload and {app} never ask, so their new spellings show here for you to merge or add.</p>
          <p className="text-sm text-slate-600">Places are switched off, never deleted. Owner, Order desk, Accounts and Marketing staff can add; only the owner switches off and merges.</p>
        </section>
      )}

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
