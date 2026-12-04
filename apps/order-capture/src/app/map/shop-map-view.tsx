"use client";
import { useMemo, useState } from "react";
import type { BrandPalette } from "@/lib/brand";
import { RECENCY, RECENCY_COLOUR, type Recency } from "@/lib/shop-map";
import type { MapPin } from "@/server/shop-map";
import { BrandTag, PhoneLink } from "../parts";
import { LeafletMap } from "./leaflet-map";

const SHORT = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayText = (d: string) => SHORT.format(new Date(`${d}T00:00:00Z`));
const directions = (p: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

/**
 * The map (SM2, mock-up D): one dot per pinned shop, coloured by its last order or bill (D3). Filters run in the page
 * (brand, place, last order, has a pending order). Tap a dot: name, place, brands, last order, pending orders,
 * Directions (Google Maps), Call, Open.
 */
export function ShopMapView({ pins, brands, palette, readsOrders, canCall, open, tiles, credit, active }: { pins: MapPin[]; brands: string[]; palette: BrandPalette; readsOrders: boolean; canCall: boolean; open: "account" | "shop"; tiles: string; credit: string; active: number }) {
  const [brand, setBrand] = useState<string>("");
  const [place, setPlace] = useState("");
  const [when, setWhen] = useState<Set<Recency>>(new Set());
  const [onlyPending, setOnlyPending] = useState(false);
  const [picked, setPicked] = useState<string>();

  const places = useMemo(() => [...new Set(pins.map((p) => p.place))].sort((a, b) => a.localeCompare(b)), [pins]);
  const shown = useMemo(
    () =>
      pins.filter(
        (p) =>
          (!brand || p.brands.some((b) => b.trim().toLowerCase() === brand)) &&
          (!place || p.place === place) &&
          (!when.size || when.has(p.recency)) &&
          (!onlyPending || p.pending.length > 0),
      ),
    [pins, brand, place, when, onlyPending],
  );
  const dots = useMemo(() => shown.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, colour: RECENCY_COLOUR[p.recency], title: `${p.name} · ${p.place}`, picked: p.id === picked })), [shown, picked]);
  const sel = shown.find((p) => p.id === picked);
  const chip = "flex min-h-9 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-semibold";
  const on = `${chip} bg-(--brand) text-(--brand-contrast)`;
  const off = `${chip} border border-slate-200 bg-white text-slate-700`;

  if (!pins.length)
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600">
        No shop has a location yet. Open a customer&apos;s <b>📍 Location</b> while standing in the shop and tap <b>Save my location here</b>.
      </div>
    );

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">
        📍 {pins.length} of {active} customers pinned{shown.length !== pins.length ? ` · ${shown.length} shown` : ""}
      </p>
      {brands.length > 0 && (
        <nav aria-label="Brand" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          <button type="button" className={!brand ? on : off} onClick={() => setBrand("")}>All brands</button>
          {brands.map((b) => (
            <button key={b} type="button" className={brand === b.trim().toLowerCase() ? on : off} onClick={() => setBrand(b.trim().toLowerCase())}>
              {b}
            </button>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="map-place">Place</label>
        <select id="map-place" value={place} onChange={(e) => setPlace(e.target.value)} className="min-h-9 max-w-[60%] rounded-full border border-slate-200 bg-white px-3 text-sm font-semibold">
          <option value="">Place: All</option>
          {places.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        {readsOrders && (
          <button type="button" className={onlyPending ? on : off} onClick={() => setOnlyPending((v) => !v)}>Has pending order</button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5" aria-label="Last order">
        {RECENCY.map((r) => {
          const lit = when.has(r.key);
          return (
            <button
              key={r.key}
              type="button"
              aria-pressed={lit}
              onClick={() => setWhen((s) => { const n = new Set(s); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n; })}
              className={`flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${lit ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-700"}`}
            >
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: RECENCY_COLOUR[r.key] }} />
              {r.label}
            </button>
          );
        })}
      </div>
      <LeafletMap dots={dots} onPick={setPicked} tiles={tiles} credit={credit} />
      {sel ? (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <b className="break-words">{sel.name}</b>
            {sel.brands.map((b) => (
              <BrandTag key={b} brand={b} palette={palette} />
            ))}
          </div>
          <p className="text-sm text-slate-600">
            {sel.place} · {sel.last ? `last order ${dayText(sel.last)}` : "never ordered"}
            {sel.pending.length > 0 && <> · <b>{sel.pending.join(", ")} pending</b></>}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <a href={directions(sel)} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center rounded-xl bg-(--brand) px-4 font-semibold text-(--brand-contrast)">Directions</a>
            {canCall && <PhoneLink phone={sel.phone} />}
            <a href={open === "account" ? `/customers/${sel.id}` : `/shops/${sel.id}`} className="inline-flex min-h-11 items-center font-semibold text-(--brand)">Open ›</a>
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-500">Tap a dot to see the shop.</p>
      )}
    </div>
  );
}
