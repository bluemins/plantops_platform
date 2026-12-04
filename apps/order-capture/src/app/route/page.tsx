import { redirect } from "next/navigation";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { routeOrders } from "@/server/shop-map";
import { Header } from "../header";
import { BackLink } from "../parts";
import { RoutePlanner } from "./planner";

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const TILES = process.env.MAP_TILES_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const CREDIT = process.env.MAP_TILES_CREDIT || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * Plan route (docs/SHOP_MAP_PHASE_PLAN.md SM3, mock-up F): pending orders' shops in a short order from where you stand,
 * then Google Maps 9 stops at a time. Products and quantities only (D5: Delivery staff use it too). Nothing stored.
 * `?o=<id>,<id>` = the orders ticked on the Pending tab; without it every pending order is ticked.
 */
export default async function RoutePage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/route");
  if (!can(user, "route")) redirect("/");
  const picked = one((await searchParams).o).split(",").filter(Boolean).slice(0, 300);
  const [plant, orders] = await Promise.all([kit.branding(user.tenantId), routeOrders(user)]);
  const today = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date());
  return (
    <div className="space-y-4 pb-8">
      <Header user={user} plant={plant} />
      <BackLink href={user.who === "delivery" ? "/calls" : "/"}>{user.who === "delivery" ? "← Calls" : "← Orders"}</BackLink>
      <h1 className="text-2xl font-bold">Plan route</h1>
      <RoutePlanner orders={orders} picked={picked} plain={user.isSupport} today={today} tiles={TILES} credit={CREDIT} />
    </div>
  );
}
