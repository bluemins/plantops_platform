"use client";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { LayerGroup, Map as LMap } from "leaflet";

export interface MapDot {
  id: string;
  lat: number;
  lng: number;
  colour: string;
  /** a number drawn on the dot (route stops) */
  label?: string;
  title: string;
  /** drawn bigger, with a dark ring */
  picked?: boolean;
}

/**
 * A Leaflet map with round dots (no marker images to load). Leaflet is loaded in the browser only (it needs `window`).
 * Tiles from `tiles` with the `credit` line (OpenStreetMap by default: D1). `line` draws the route between points.
 * "⛶ Full screen" (owner, 2026-12-15) opens the same map over the whole screen; `overlay` (e.g. the picked shop's card)
 * is drawn at its bottom there. ✕ or Esc closes it. `pcHeight` = a taller map on a PC (768 px and wider).
 */
export function LeafletMap({ dots, onPick, tiles, credit, line, start, height = 380, pcHeight, overlay }: { dots: MapDot[]; onPick?: (id: string) => void; tiles: string; credit: string; line?: [number, number][]; start?: [number, number] | null; height?: number; pcHeight?: number; overlay?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [big, setBig] = useState(false);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const fitted = useRef("");
  const pick = useRef(onPick);
  pick.current = onPick;

  // draw (and redraw when the dots change)
  useEffect(() => {
    let gone = false;
    (async () => {
      if (!L.current) L.current = await import("leaflet");
      if (gone || !box.current) return;
      const lf = L.current;
      if (!map.current) {
        map.current = lf.map(box.current, { zoomControl: true, attributionControl: true });
        lf.tileLayer(tiles, { maxZoom: 19, attribution: credit }).addTo(map.current);
        layer.current = lf.layerGroup().addTo(map.current);
      }
      const g = layer.current!;
      g.clearLayers();
      if (line && line.length > 1) lf.polyline(line, { color: "#334155", weight: 3, dashArray: "6 6", opacity: 0.8 }).addTo(g);
      if (start) lf.circleMarker(start, { radius: 7, color: "#0f172a", weight: 3, fillColor: "#ffffff", fillOpacity: 1 }).bindTooltip("Start").addTo(g);
      for (const d of dots) {
        const m = d.label
          ? lf.marker([d.lat, d.lng], {
              icon: lf.divIcon({
                className: "",
                iconSize: [26, 26],
                iconAnchor: [13, 13],
                html: `<div style="width:26px;height:26px;border-radius:50%;background:${d.colour};color:#fff;font:700 12px system-ui;display:grid;place-items:center;border:2px solid #fff;box-shadow:0 1px 3px rgb(0 0 0/.4)">${d.label}</div>`,
              }),
              title: d.title,
            })
          : lf.circleMarker([d.lat, d.lng], { radius: d.picked ? 10 : 7, color: d.picked ? "#0f172a" : "#ffffff", weight: d.picked ? 3 : 2, fillColor: d.colour, fillOpacity: 0.95 }).bindTooltip(d.title);
        m.on("click", () => pick.current?.(d.id));
        m.addTo(g);
      }
      // fit to the dots when the set of dots changes (not when one is picked)
      const key = dots.map((d) => d.id).join(",") + (start ? `|${start.join(",")}` : "");
      if (key !== fitted.current) {
        fitted.current = key;
        const pts: [number, number][] = [...dots.map((d) => [d.lat, d.lng] as [number, number]), ...(start ? [start] : [])];
        if (pts.length === 1) map.current.setView(pts[0]!, 16);
        else if (pts.length > 1) map.current.fitBounds(lf.latLngBounds(pts), { padding: [28, 28], maxZoom: 17 });
        else map.current.setView([22.5, 80], 4); // India, when nothing is pinned
      }
    })();
    return () => {
      gone = true;
    };
  }, [dots, line, start, tiles, credit]);

  // full screen: tell Leaflet its size changed, close on Esc, stop the page behind from scrolling
  useEffect(() => {
    const t = setTimeout(() => map.current?.invalidateSize(), 50);
    if (!big) return () => clearTimeout(t);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setBig(false);
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", esc);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = was;
      window.removeEventListener("keydown", esc);
    };
  }, [big]);

  useEffect(
    () => () => {
      map.current?.remove();
      map.current = null;
    },
    [],
  );

  const sized = { "--map-h": `${height}px`, "--map-pc-h": `${pcHeight ?? height}px` } as CSSProperties;
  return (
    <div className={big ? "fixed inset-0 z-[2000] flex flex-col bg-white" : "relative"} style={big ? undefined : sized}>
      {/* The map box's own classes never change: React would wipe the classes Leaflet adds (leaflet-container, …) and
          the tiles would vanish. Only the box around it changes size. */}
      <div className={big ? "relative min-h-0 flex-1" : "h-(--map-h) overflow-hidden rounded-xl border border-slate-200 md:h-(--map-pc-h)"}>
        <div ref={box} className="z-0 h-full w-full bg-slate-100" role="application" aria-label="Map of shops" />
      </div>
      <button
        type="button"
        onClick={() => setBig((v) => !v)}
        className="absolute top-2.5 right-2.5 z-[1000] flex min-h-10 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 shadow"
        aria-label={big ? "Close full screen" : "Full screen"}
      >
        {big ? "✕ Close" : "⛶ Full screen"}
      </button>
      {big && overlay && <div className="max-h-[45%] shrink-0 overflow-y-auto border-t border-slate-200 p-3">{overlay}</div>}
    </div>
  );
}
