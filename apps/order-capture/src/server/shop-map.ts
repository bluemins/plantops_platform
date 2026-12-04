// Shop map (docs/SHOP_MAP_PHASE_PLAN.md SM1–SM3): the staff map with By place, Locations to check, and the route for
// pending orders. Everything is read when the page opens; nothing is stored. Amounts: only the owner's "Sales 90 days"
// on By place (and support, read-only); the route carries products and quantities, never rates or totals (D5).
import { sql } from "drizzle-orm";
import { OPENING_SQL } from "@/lib/ledger";
import { formatRef } from "@/lib/ref";
import { pinsToCheck, placeKey, placeSpellings, recency, type Pin, type Recency } from "@/lib/shop-map";
import { can, requireAccess } from "./access";
import { brandIndexOf } from "./customer-brands";
import { latestLocations } from "./customer-details";
import { withTenant, type OcTx } from "./db";
import type { OcUser } from "./session";

const istDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);

/** Every active customer's current pin (the newest location row, unless it is a clear), with name / place / phone. */
async function currentPins(tx: OcTx, tenantId: string) {
  const { rows } = await tx.execute<{ customer_id: string; name: string; place: string; phone: string; lat: string; lng: string; accuracy_m: number | null; by_name: string; created_at: Date | string }>(sql`
    select x.customer_id, c.name, c.place, c.phone, x.lat::text, x.lng::text, x.accuracy_m, x.by_name, x.created_at
      from (select distinct on (l.customer_id) l.customer_id, l.kind, l.lat, l.lng, l.accuracy_m, l.by_name, l.created_at
              from order_capture.customer_locations l
             where l.tenant_id = ${tenantId}
             order by l.customer_id, l.created_at desc) x
      join order_capture.customers c on c.tenant_id = ${tenantId} and c.id = x.customer_id
     where x.kind = 'set' and c.active
     order by lower(c.name)`);
  return rows.map((r) => ({
    customerId: r.customer_id,
    name: r.name,
    place: r.place,
    phone: r.phone,
    lat: Number(r.lat),
    lng: Number(r.lng),
    accuracy: r.accuracy_m,
    by: r.by_name,
    at: new Date(r.created_at).toISOString(),
  }));
}

// ---------- SM1: Locations to check ----------

export async function locationsToCheck(user: OcUser) {
  requireAccess(user, "locations_check");
  return withTenant(user.tenantId, async (tx) => {
    const pins: Pin[] = (await currentPins(tx, user.tenantId)).map(({ phone: _phone, ...p }) => p);
    const { rows: places } = await tx.execute<{ place: string; count: number }>(sql`
      select place, count(*)::int as count from order_capture.customers
       where tenant_id = ${user.tenantId} and active group by place`);
    return { ...pinsToCheck(pins), spellings: placeSpellings(places), pinned: pins.length, canClear: can(user, "location_clear") };
  });
}

// ---------- SM2: the map and By place ----------

export interface MapPin {
  id: string;
  name: string;
  place: string;
  phone: string;
  lat: number;
  lng: number;
  brands: string[];
  /** last order or bill (India date), null = never */
  last: string | null;
  recency: Recency;
  /** pending order refs (only for people who read orders) */
  pending: string[];
}

export interface PlaceRow {
  place: string;
  /** other spellings of the same place */
  spellings: string[];
  customers: number;
  pinned: number;
  ordered30: number;
  /** owner only: bills of the last 90 days, with GST (₹, 2 decimals as text) */
  sales90: string | null;
}

export async function shopMap(user: OcUser) {
  requireAccess(user, "map_view");
  const index = await brandIndexOf(user.tenantId);
  const today = istDay(new Date());
  const readsOrders = can(user, "read");
  const money = can(user, "ledger_totals");
  return withTenant(user.tenantId, async (tx) => {
    const pins = await currentPins(tx, user.tenantId);
    // last order or bill per active customer (PlantOps orders not cancelled; bills not cancelled, no opening balances,
    // Zoho bills through the matched contact), and the last 90 days' bills for the owner's By place column
    const { rows: act } = await tx.execute<{ id: string; place: string; last: string | null; s90: string }>(sql`
      with o as (
        select customer_id, max((created_at at time zone 'Asia/Kolkata')::date) as d
          from order_capture.orders where tenant_id = ${user.tenantId} and status <> 'cancelled' group by customer_id),
      b as (
        select coalesce(b.customer_id, zc.customer_id) as cid, max(b.bill_date) as d,
               coalesce(sum(b.total) filter (where b.bill_date > ${today}::date - 90), 0) as s90
          from order_capture.bills b
          left join order_capture.zoho_contacts zc on zc.tenant_id = b.tenant_id and zc.id = b.zoho_contact_id
         where b.tenant_id = ${user.tenantId} and b.cancelled_at is null and not ${sql.raw(OPENING_SQL("b"))}
         group by 1)
      select c.id, c.place, greatest(o.d, b.d)::text as last, coalesce(b.s90, 0)::text as s90
        from order_capture.customers c
        left join o on o.customer_id = c.id
        left join b on b.cid = c.id
       where c.tenant_id = ${user.tenantId} and c.active`);
    const lastOf = new Map(act.map((r) => [r.id, r.last]));
    const pendingOf = new Map<string, string[]>();
    if (readsOrders) {
      const { rows } = await tx.execute<{ customer_id: string; ref_no: number }>(sql`
        select customer_id, ref_no from order_capture.orders
         where tenant_id = ${user.tenantId} and status = 'pending' order by ref_no`);
      for (const r of rows) pendingOf.set(r.customer_id, [...(pendingOf.get(r.customer_id) ?? []), formatRef(r.ref_no)]);
    }
    const mapPins: MapPin[] = pins.map((p) => {
      const last = lastOf.get(p.customerId) ?? null;
      return {
        id: p.customerId,
        name: p.name,
        place: p.place,
        phone: p.phone,
        lat: p.lat,
        lng: p.lng,
        brands: index.labels[p.customerId] ?? [],
        last,
        recency: recency(last, today),
        pending: pendingOf.get(p.customerId) ?? [],
      };
    });
    // By place: places written differently (case, spaces, one letter) are one row, named by the commonest spelling
    const pinnedIds = new Set(pins.map((p) => p.customerId));
    const groups = placeSpellings([...count(act.map((r) => r.place))].map(([place, n]) => ({ place, count: n })));
    const groupOf = new Map<string, number>();
    groups.forEach((g, i) => g.names.forEach((n) => groupOf.set(placeKey(n.place), i)));
    const rows = new Map<string, PlaceRow & { paise: number; names: Map<string, number> }>();
    for (const r of act) {
      const k = placeKey(r.place);
      const g = groupOf.get(k);
      const key = g === undefined ? `k:${k || r.place.trim().toLowerCase()}` : `g:${g}`;
      const row = rows.get(key) ?? { place: r.place, spellings: [], customers: 0, pinned: 0, ordered30: 0, sales90: null, paise: 0, names: new Map() };
      row.customers++;
      if (pinnedIds.has(r.id)) row.pinned++;
      if (recency(r.last, today) === "recent") row.ordered30++;
      row.paise += Math.round(Number(r.s90) * 100);
      row.names.set(r.place, (row.names.get(r.place) ?? 0) + 1);
      rows.set(key, row);
    }
    const byPlace: PlaceRow[] = [...rows.values()]
      .map(({ paise, names, ...row }) => {
        const sorted = [...names].sort((a, b) => b[1] - a[1]).map(([n]) => n);
        return { ...row, place: sorted[0]!, spellings: sorted.slice(1), sales90: money ? (paise / 100).toFixed(2) : null };
      })
      .sort((a, b) => b.customers - a.customers || a.place.localeCompare(b.place));
    return {
      pins: mapPins,
      byPlace,
      brands: index.chips.map((c) => c.brand),
      palette: index.palette,
      active: act.length,
      readsOrders,
      money,
      canCall: !user.isSupport,
      canOpen: can(user, "account_view") ? "account" : "shop",
    };
  });
}

function count(xs: string[]) {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
}

// ---------- SM3: the route ----------

export interface RouteOrder {
  id: string;
  ref: string;
  name: string;
  place: string;
  phone: string;
  entered: string;
  lines: { product: string; unit: string; qty: number; free: boolean }[];
  lat: number | null;
  lng: number | null;
}

/** Every pending order with its products (never rates or totals) and the shop's pin, oldest first. */
export async function routeOrders(user: OcUser): Promise<RouteOrder[]> {
  requireAccess(user, "route");
  return withTenant(user.tenantId, async (tx) => {
    const { rows } = await tx.execute<{ id: string; ref_no: number; customer_id: string; customer_name: string; customer_place: string; customer_phone: string; created_at: Date | string }>(sql`
      select id, ref_no, customer_id, customer_name, customer_place, customer_phone, created_at
        from order_capture.orders where tenant_id = ${user.tenantId} and status = 'pending' order by created_at`);
    if (!rows.length) return [];
    const { rows: lines } = await tx.execute<{ order_id: string; product_name: string; unit: string; quantity: number; free: boolean }>(sql`
      select l.order_id, l.product_name, l.unit, l.quantity, l.free
        from order_capture.order_lines l
        join order_capture.orders o on o.tenant_id = l.tenant_id and o.id = l.order_id and o.version = l.version
       where l.tenant_id = ${user.tenantId} and o.status = 'pending'
       order by l.order_id, l.free, l.line_no`);
    const linesOf = new Map<string, RouteOrder["lines"]>();
    for (const l of lines) linesOf.set(l.order_id, [...(linesOf.get(l.order_id) ?? []), { product: l.product_name, unit: l.unit, qty: l.quantity, free: l.free }]);
    const pins = await latestLocations(tx, user.tenantId, rows.map((r) => r.customer_id));
    return rows.map((r) => {
      const p = pins.get(r.customer_id);
      return {
        id: r.id,
        ref: formatRef(r.ref_no),
        name: r.customer_name,
        place: r.customer_place,
        phone: r.customer_phone,
        entered: new Date(r.created_at).toISOString(),
        lines: linesOf.get(r.id) ?? [],
        lat: p ? Number(p.lat) : null,
        lng: p ? Number(p.lng) : null,
      };
    });
  });
}
