"use client";
import { useMemo, useState } from "react";
import { mapsLink } from "@/lib/customer-page";
import { distanceText, mapsLegs, metres, orderStops, routeMetres, type Point } from "@/lib/shop-map";
import type { RouteOrder } from "@/server/shop-map";
import { LeafletMap } from "../map/leaflet-map";
import { FreeTag, PhoneLink } from "../parts";

type Stop = RouteOrder & Point;

const linesText = (o: RouteOrder) => o.lines.map((l) => `${l.product} × ${l.qty} ${l.unit}${l.free ? " FREE" : ""}`).join(", ");

/**
 * Tick the orders for this trip, pick where to start, and PlantOps orders the stops (nearest next + 2-opt, straight
 * lines: D6). Staff can move a stop up / down. Orders whose shop has no pin come last ("call first").
 */
export function RoutePlanner({ orders, picked, plain, today, tiles, credit }: { orders: RouteOrder[]; picked: string[]; plain: boolean; today: string; tiles: string; credit: string }) {
  const [ticked, setTicked] = useState<Set<string>>(() => {
    const valid = picked.filter((id) => orders.some((o) => o.id === id));
    return new Set(valid.length ? valid : orders.map((o) => o.id));
  });
  const [choosing, setChoosing] = useState(!picked.length && orders.length > 0);
  const [start, setStart] = useState<Point | null>(null);
  const [locating, setLocating] = useState<string>();
  const [manual, setManual] = useState<string[] | null>(null); // stop ids in the order the person set
  const [copy, setCopy] = useState<"idle" | "copied" | "show">("idle");

  const chosen = orders.filter((o) => ticked.has(o.id));
  const pinned: Stop[] = chosen.filter((o): o is Stop => o.lat !== null && o.lng !== null);
  const unpinned = chosen.filter((o) => o.lat === null);
  const pinnedKey = pinned.map((p) => p.id).join(",");
  const auto = useMemo(() => orderStops(start, pinned), [start, pinnedKey]);
  const stops: Stop[] = manual ? manual.map((id) => pinned.find((p) => p.id === id)).filter((p): p is Stop => !!p) : auto;
  const legs = mapsLegs(start, stops);
  const total = routeMetres(start, stops);
  const dots = useMemo(() => stops.map((s, i) => ({ id: s.id, lat: s.lat, lng: s.lng, colour: "#1e3a8a", label: String(i + 1), title: `${i + 1}. ${s.name}` })), [stops]);
  const line = useMemo(() => [...(start ? [[start.lat, start.lng] as [number, number]] : []), ...stops.map((s) => [s.lat, s.lng] as [number, number])], [start, stops]);

  function startHere() {
    if (!navigator.geolocation) return setLocating("This phone can't give its location. The trip starts at stop 1.");
    setLocating("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setStart({ lat: p.coords.latitude, lng: p.coords.longitude });
        setManual(null);
        setLocating(undefined);
      },
      () => setLocating("Location not allowed. The trip starts at stop 1."),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
    );
  }
  function move(i: number, by: -1 | 1) {
    const ids = stops.map((s) => s.id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    setManual(ids);
  }
  const text = [
    `Route · ${today}`,
    ...stops.map((s, i) => `${i + 1}. ${s.name} (${s.place}) ${s.ref}\n   ${linesText(s)}\n   📍 ${mapsLink(s.lat, s.lng)}`),
    ...(unpinned.length ? ["No location: call first", ...unpinned.map((o) => `- ${o.name} (${o.place}) ${o.ref} · ${o.phone}\n   ${linesText(o)}`)] : []),
  ].join("\n");
  async function copyNow() {
    try {
      await navigator.clipboard.writeText(text);
      setCopy("copied");
      setTimeout(() => setCopy("idle"), 2500);
    } catch {
      setCopy("show");
    }
  }

  if (!orders.length) return <p className="text-slate-500">No pending orders.</p>;

  if (choosing)
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-600">Tick the orders for this trip.</p>
        <div className="flex gap-4 text-sm">
          <button type="button" className="min-h-11 font-semibold text-(--brand)" onClick={() => setTicked(new Set(orders.map((o) => o.id)))}>Select all</button>
          <button type="button" className="min-h-11 font-semibold text-(--brand)" onClick={() => setTicked(new Set())}>Clear</button>
        </div>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {orders.map((o) => (
            <li key={o.id}>
              <label className="flex min-h-12 items-center gap-3 px-3 py-2">
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-(--brand)" checked={ticked.has(o.id)} onChange={() => setTicked((s) => { const n = new Set(s); if (n.has(o.id)) n.delete(o.id); else n.add(o.id); return n; })} />
                <span className="min-w-0">
                  <span className="block font-semibold break-words">{o.name} <span className="font-normal text-slate-500">{o.ref}</span></span>
                  <span className="block text-sm text-slate-500">{o.place} · {o.lat === null ? <span className="text-amber-700">no location</span> : "📍"}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <button type="button" disabled={!ticked.size} onClick={() => { setManual(null); setChoosing(false); }} className="min-h-14 w-full rounded-xl bg-(--brand) px-5 text-lg font-semibold text-(--brand-contrast) disabled:opacity-50">
          Plan route for {ticked.size} order{ticked.size === 1 ? "" : "s"}
        </button>
      </div>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
        <span>
          <span className="block text-xs text-slate-500">Start from</span>
          {start ? "📍 My location now" : "Stop 1"}
        </span>
        <button type="button" onClick={startHere} className="min-h-11 rounded-xl border border-slate-300 px-3 font-semibold text-(--brand)">
          {start ? "Update my location" : "📍 Start from my location"}
        </button>
      </div>
      {locating && <p className="text-sm text-slate-600" role="status">{locating}</p>}
      {stops.length > 0 && <LeafletMap dots={dots} tiles={tiles} credit={credit} line={line} start={start ? [start.lat, start.lng] : null} height={300} />}
      <ol className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-3">
        {stops.map((s, i) => {
          const prev = i === 0 ? start : stops[i - 1]!;
          return (
            <li key={s.id} className="flex items-start gap-3 py-2">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-blue-900 text-xs font-bold text-white">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold break-words">{s.name} <span className="font-normal text-slate-500">{s.ref}</span></p>
                <p className="text-sm text-slate-600">
                  {s.place} ·{" "}
                  {s.lines.map((l, k) => (
                    <span key={k}>
                      {k > 0 && ", "}
                      {l.product} × {l.qty} {l.unit}
                      {l.free && <> <FreeTag /></>}
                    </span>
                  ))}
                </p>
                <div className="flex flex-wrap items-center gap-x-4">
                  <PhoneLink phone={s.phone} plain={plain} />
                  <a href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--brand)">Directions</a>
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                {prev && <span className="text-xs text-slate-500">{distanceText(metres(prev, s))}</span>}
                <span className="flex">
                  <button type="button" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className="h-9 w-9 rounded-lg text-slate-600 disabled:opacity-30">↑</button>
                  <button type="button" aria-label={`Move ${s.name} down`} disabled={i === stops.length - 1} onClick={() => move(i, 1)} className="h-9 w-9 rounded-lg text-slate-600 disabled:opacity-30">↓</button>
                </span>
              </div>
            </li>
          );
        })}
        {unpinned.map((o) => (
          <li key={o.id} className="flex items-start gap-3 py-2">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-400 text-xs font-bold text-white">?</span>
            <div className="min-w-0">
              <p className="font-semibold break-words">{o.name} <span className="font-normal text-slate-500">{o.ref}</span></p>
              <p className="text-sm text-amber-800">{o.place} · no location: call first · {linesText(o)}</p>
              <PhoneLink phone={o.phone} plain={plain} />
            </div>
          </li>
        ))}
      </ol>
      {stops.length > 0 && (
        <p className="text-sm text-slate-500">
          About {distanceText(total)} in a straight line{manual ? " (your order)" : ""}. Roads will be longer.
          {manual && (
            <button type="button" className="ml-2 font-semibold text-(--brand)" onClick={() => setManual(null)}>Shortest order again</button>
          )}
        </p>
      )}
      {legs.map((l) => (
        <a key={l.from} href={l.url} target="_blank" rel="noopener" className="flex min-h-14 w-full items-center justify-center rounded-xl bg-(--brand) px-5 text-center text-lg font-semibold text-(--brand-contrast)">
          Open in Google Maps {legs.length > 1 || stops.length > 1 ? `(stops ${l.from}–${l.to})` : ""}
        </a>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copyNow} className="min-h-12 flex-1 rounded-xl bg-green-700 px-4 font-semibold text-white">
          {copy === "copied" ? "✓ Copied" : copy === "show" ? "Select the text below and copy it" : "Copy as WhatsApp"}
        </button>
        <button type="button" onClick={() => setChoosing(true)} className="min-h-12 flex-1 rounded-xl border border-slate-300 bg-white px-4 font-semibold">Change orders</button>
      </div>
      {copy === "show" && <textarea readOnly value={text} className="h-48 w-full rounded-xl border border-slate-300 p-3 text-sm" aria-label="Route as a WhatsApp message" />}
    </div>
  );
}
