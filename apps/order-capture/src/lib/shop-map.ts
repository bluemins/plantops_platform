// Shop map (docs/SHOP_MAP_PHASE_PLAN.md): the pure rules, used by the server and the browser. Distances are straight
// lines on the earth (no roads, no Google bill: D1 / D6). Nothing here touches the database.

export interface Point {
  lat: number;
  lng: number;
}

/** Metres between two points (haversine). */
export function metres(a: Point, b: Point) {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const median = (xs: number[]) => {
  const s = [...xs].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** The middle of the plant's pins (median latitude, median longitude): one far-off pin can't move it much. */
export function middleOf(points: Point[]): Point | null {
  if (!points.length) return null;
  return { lat: median(points.map((p) => p.lat)), lng: median(points.map((p) => p.lng)) };
}

// ---------- checks before a pin is saved (SM1, D4: warn, never refuse) ----------

export const SAME_SPOT_M = 25;
export const SAME_SPOT_MINUTES = 30;
export const FAR_KM = 50;
/** the far check needs this many other pins, else "the plant's area" isn't known yet */
export const FAR_MIN_PINS = 5;

export interface OtherPin extends Point {
  customerId: string;
  name: string;
  byUser: string;
  at: Date;
}

export type PinWarning =
  | { kind: "same_spot"; other: string; minutes: number; metres: number; message: string }
  | { kind: "far"; km: number; message: string };

/**
 * Does this new pin look wrong? `others` = the plant's current pins of OTHER customers. Same spot: one of them saved by
 * this person in the last 30 minutes within 25 m (pressing 📍 for the next shop while still in the last one). Far: more
 * than 50 km from the middle of the other pins (saved from somewhere else, like Bada Dhaba from Bengaluru, 2 Dec).
 */
export function pinWarning(pos: Point, userId: string, others: OtherPin[], now: Date, shopName: string): PinWarning | null {
  let best: { pin: OtherPin; m: number } | null = null;
  for (const o of others) {
    if (o.byUser !== userId) continue;
    const minutes = (now.getTime() - o.at.getTime()) / 60_000;
    if (minutes < 0 || minutes > SAME_SPOT_MINUTES) continue;
    const m = metres(pos, o);
    if (m <= SAME_SPOT_M && (!best || o.at > best.pin.at)) best = { pin: o, m };
  }
  if (best) {
    const minutes = Math.max(0, Math.round((now.getTime() - best.pin.at.getTime()) / 60_000));
    const m = Math.round(best.m);
    return {
      kind: "same_spot",
      other: best.pin.name,
      minutes,
      metres: m,
      message: `You saved ${best.pin.name} at this same spot ${minutes === 0 ? "just now" : `${minutes} minute${minutes === 1 ? "" : "s"} ago`} (${m} m away). Are you standing inside ${shopName} now?`,
    };
  }
  if (others.length >= FAR_MIN_PINS) {
    const mid = middleOf(others)!;
    const km = metres(pos, mid) / 1000;
    if (km > FAR_KM) return { kind: "far", km: Math.round(km), message: `This spot is ${Math.round(km).toLocaleString("en-IN")} km from your other shops. Are you standing inside ${shopName} now?` };
  }
  return null;
}

// ---------- Locations to check (SM1) ----------

export const CHECK_PAIR_M = 10;
export const CHECK_ROUGH_M = 50;

export interface Pin extends Point {
  customerId: string;
  name: string;
  place: string;
  accuracy: number | null;
  by: string;
  at: string;
}

export interface ToCheck {
  far: { pin: Pin; km: number }[];
  pairs: { a: Pin; b: Pin; metres: number }[];
  rough: Pin[];
}

/** Pins that look wrong, worked out when the page opens (never stored). */
export function pinsToCheck(pins: Pin[]): ToCheck {
  const far: ToCheck["far"] = [];
  if (pins.length >= FAR_MIN_PINS + 1) {
    const mid = middleOf(pins)!;
    for (const p of pins) {
      const km = metres(p, mid) / 1000;
      if (km > FAR_KM) far.push({ pin: p, km: Math.round(km) });
    }
  }
  const pairs: ToCheck["pairs"] = [];
  // sort by latitude so only near neighbours are compared (10 m ≈ 0.0001°)
  const byLat = [...pins].sort((x, y) => x.lat - y.lat);
  for (let i = 0; i < byLat.length; i++)
    for (let j = i + 1; j < byLat.length && byLat[j]!.lat - byLat[i]!.lat < 0.0002; j++) {
      const m = metres(byLat[i]!, byLat[j]!);
      if (m <= CHECK_PAIR_M) pairs.push({ a: byLat[i]!, b: byLat[j]!, metres: Math.round(m) });
    }
  const rough = pins.filter((p) => p.accuracy !== null && p.accuracy > CHECK_ROUGH_M);
  return { far: far.sort((x, y) => y.km - x.km), pairs, rough };
}

// ---------- places spelled more than one way ----------

/** "Barpali (PVT Busstand)" → "barpalipvtbusstand": case, spaces, signs and brackets don't count. */
export const placeKey = (place: string) => place.toLowerCase().replace(/[^a-zऀ-෿]/g, "");

export function oneEditApart(a: string, b: string) {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) === 1;
}

/** Groups of place spellings that are one place written differently ("Sarasmal" / "Saramal", "Barpali" / "BARPALI "). */
export function placeSpellings(places: { place: string; count: number }[]): { names: { place: string; count: number }[] }[] {
  const byKey = new Map<string, { place: string; count: number }[]>();
  for (const p of places) {
    const k = placeKey(p.place);
    if (!k) continue;
    const list = byKey.get(k) ?? [];
    list.push(p);
    byKey.set(k, list);
  }
  // join keys one letter apart (only longer names: "a" / "b" would join anything)
  const keys = [...byKey.keys()];
  const parent = new Map(keys.map((k) => [k, k]));
  const root = (k: string): string => (parent.get(k) === k ? k : root(parent.get(k)!));
  for (let i = 0; i < keys.length; i++)
    for (let j = i + 1; j < keys.length; j++)
      if (keys[i]!.length >= 5 && keys[j]!.length >= 5 && oneEditApart(keys[i]!, keys[j]!)) parent.set(root(keys[j]!), root(keys[i]!));
  const groups = new Map<string, { place: string; count: number }[]>();
  for (const k of keys) {
    const r = root(k);
    groups.set(r, [...(groups.get(r) ?? []), ...byKey.get(k)!]);
  }
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => ({ names: g.sort((x, y) => y.count - x.count) }))
    .sort((x, y) => y.names.reduce((s, n) => s + n.count, 0) - x.names.reduce((s, n) => s + n.count, 0));
}

// ---------- pin colour: last order (D3) ----------

export type Recency = "recent" | "month3" | "quiet" | "never";
export const RECENCY: { key: Recency; label: string }[] = [
  { key: "recent", label: "Ordered ≤ 30 days" },
  { key: "month3", label: "31–90 days" },
  { key: "quiet", label: "Over 90 days" },
  { key: "never", label: "Never" },
];

/** Days between two India dates "YYYY-MM-DD". */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** pin colours (green / amber / red / grey) */
export const RECENCY_COLOUR: Record<Recency, string> = { recent: "#15803d", month3: "#d97706", quiet: "#b91c1c", never: "#94a3b8" };

export function recency(lastOrder: string | null, today: string): Recency {
  if (!lastOrder) return "never";
  const d = daysBetween(lastOrder, today);
  return d <= 30 ? "recent" : d <= 90 ? "month3" : "quiet";
}

// ---------- the route (SM3, D6) ----------

/** Total straight-line metres of start → stops in this order. */
export function routeMetres(start: Point | null, stops: Point[]) {
  let total = 0;
  let prev = start;
  for (const s of stops) {
    if (prev) total += metres(prev, s);
    prev = s;
  }
  return total;
}

/**
 * A short order for the stops: nearest next from the start (or the first stop), then 2-opt (reverse any stretch that
 * makes the trip shorter) until nothing improves. Straight lines only; roads will be longer. Small trips (≤ 60 stops)
 * take a moment in the browser.
 */
export function orderStops<T extends Point>(start: Point | null, stops: T[]): T[] {
  if (stops.length <= 1) return [...stops];
  const left = [...stops];
  const out: T[] = [];
  let at: Point = start ?? left.shift()!;
  if (!start) out.push(at as T);
  while (left.length) {
    let bi = 0;
    for (let i = 1; i < left.length; i++) if (metres(at, left[i]!) < metres(at, left[bi]!)) bi = i;
    at = left.splice(bi, 1)[0]!;
    out.push(at as T);
  }
  // 2-opt: the route is open (it ends at the last stop), the start is fixed
  const d = (a: Point | null, b: Point) => (a ? metres(a, b) : 0);
  let improved = true;
  for (let round = 0; improved && round < 50; round++) {
    improved = false;
    for (let i = 0; i < out.length - 1; i++)
      for (let k = i + 1; k < out.length; k++) {
        const before = i === 0 ? (start ?? null) : out[i - 1]!;
        // with no start, the first stop is where the trip begins: keep it
        if (!start && i === 0) continue;
        const after = k + 1 < out.length ? out[k + 1]! : null;
        const old = d(before, out[i]!) + (after ? metres(out[k]!, after) : 0);
        const neu = d(before, out[k]!) + (after ? metres(out[i]!, after) : 0);
        if (neu + 0.01 < old) {
          out.splice(i, k - i + 1, ...out.slice(i, k + 1).reverse());
          improved = true;
        }
      }
  }
  return out;
}

/** Google Maps takes about 9 stops between the start and the end of one link. */
export const STOPS_PER_LINK = 9;

const pt = (p: Point) => `${p.lat},${p.lng}`;

/**
 * "Open in Google Maps" links for the ordered stops, 9 at a time. The first leg starts at `start` (or Google uses the
 * phone's location when there is none); each next leg starts at the last stop of the leg before.
 */
export function mapsLegs(start: Point | null, stops: Point[]): { from: number; to: number; url: string }[] {
  const legs: { from: number; to: number; url: string }[] = [];
  for (let i = 0; i < stops.length; i += STOPS_PER_LINK) {
    const chunk = stops.slice(i, i + STOPS_PER_LINK);
    const origin = i === 0 ? start : stops[i - 1]!;
    const dest = chunk[chunk.length - 1]!;
    const via = chunk.slice(0, -1);
    const q = new URLSearchParams({ api: "1", destination: pt(dest), travelmode: "driving" });
    if (origin) q.set("origin", pt(origin));
    if (via.length) q.set("waypoints", via.map(pt).join("|"));
    legs.push({ from: i + 1, to: i + chunk.length, url: `https://www.google.com/maps/dir/?${q}` });
  }
  return legs;
}

/** "1.2 km" / "350 m". */
export const distanceText = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
