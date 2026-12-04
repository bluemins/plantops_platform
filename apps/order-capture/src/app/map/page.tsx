import { redirect } from "next/navigation";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { shopMap } from "@/server/shop-map";
import { Header } from "../header";
import { BackLink, LinkRow } from "../parts";
import { ByPlace } from "./by-place";
import { ShopMapView } from "./shop-map-view";

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** OpenStreetMap's own tiles (free, credit required: D1); MAP_TILES_URL swaps in another tile service without code. */
const TILES = process.env.MAP_TILES_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const CREDIT = process.env.MAP_TILES_CREDIT || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** Shop map (docs/SHOP_MAP_PHASE_PLAN.md SM2): every pinned shop, coloured by its last order; By place for density. */
export default async function MapPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/map");
  if (!can(user, "map_view")) redirect("/");
  const view = one((await searchParams).view) === "place" ? "place" : "map";
  const [plant, data] = await Promise.all([kit.branding(user.tenantId), shopMap(user)]);
  const tab = (v: "map" | "place", label: string) => (
    <a
      href={v === "map" ? "/map" : "/map?view=place"}
      aria-current={view === v ? "page" : undefined}
      className={`flex min-h-11 items-center justify-center rounded-lg text-sm font-semibold ${view === v ? "bg-(--brand) text-(--brand-contrast)" : "text-slate-600"}`}
    >
      {label}
    </a>
  );
  return (
    <div className="space-y-4 pb-8">
      <Header user={user} plant={plant} />
      <BackLink href={user.who === "delivery" ? "/calls" : can(user, "view_customers") ? "/customers" : "/"}>{user.who === "delivery" ? "← Calls" : can(user, "view_customers") ? "← Customers" : "← Sales"}</BackLink>
      <h1 className="text-2xl font-bold">Shop map</h1>
      <nav aria-label="Map or by place" className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {tab("map", "Map")}
        {tab("place", "By place")}
      </nav>
      {view === "map" ? (
        <ShopMapView pins={data.pins} brands={data.brands} palette={data.palette} readsOrders={data.readsOrders} canCall={data.canCall} open={data.canOpen as "account" | "shop"} tiles={TILES} credit={CREDIT} active={data.active} />
      ) : (
        <ByPlace rows={data.byPlace} money={data.money} />
      )}
      {can(user, "locations_check") && (
        <LinkRow href="/customers/locations-check" note="Pins in the wrong place, two shops on one spot, places spelled two ways">
          Locations to check
        </LinkRow>
      )}
      {can(user, "route") && (
        <LinkRow href="/route" note="Pending orders' shops in a short order, then Google Maps">
          🗺 Plan route
        </LinkRow>
      )}
    </div>
  );
}
