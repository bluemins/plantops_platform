"use client";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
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
 */
export function LeafletMap({ dots, onPick, tiles, credit, line, start, height = 380 }: { dots: MapDot[]; onPick?: (id: string) => void; tiles: string; credit: string; line?: [number, number][]; start?: [number, number] | null; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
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

  useEffect(
    () => () => {
      map.current?.remove();
      map.current = null;
    },
    [],
  );

  return <div ref={box} style={{ height }} className="z-0 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100" role="application" aria-label="Map of shops" />;
}
