import type { RecCell, RecTable } from "@/lib/receivables";
import { fitToPage } from "@/lib/print-fit";

type Line = { key: string; kind: "group" | "row" | "total"; label: string; cells: RecCell[] };

// the page's own margins and the app's page padding would push the last lines to a second page
const PRINT_CSS = `@page{size:A4 portrait;margin:8mm}@media print{body{background:#fff;min-height:0}main{max-width:none!important;padding:0!important}}`;

/** The table as it prints: one A4 page whenever it can still be read (src/lib/print-fit.ts). Not shown on screen. */
export function PrintSheet({ table: t, plant, title, sub, notes, show }: {
  table: RecTable; plant?: string; title: string; sub: string; notes: string; show: (c: RecCell) => string;
}) {
  const lines: Line[] = t.groups.flatMap((g) => [
    ...(t.grouped ? [{ key: `g:${g.key}`, kind: "group" as const, label: g.label, cells: g.total }] : []),
    ...g.rows.map((r) => ({ key: `${g.key}:${r.key}`, kind: "row" as const, label: r.label, cells: r.cells })),
  ]);
  if (lines.length) lines.push({ key: "total", kind: "total", label: "Total", cells: t.total });
  const { rowMm, columns, pages } = fitToPage(lines, t.firstHead === "Customer");
  // each number column as wide as its longest text; names take the rest
  const grid = `minmax(0, 1fr) ${t.heads.map((h) => (h === "Customer" ? "minmax(0, 1.3fr)" : "auto")).join(" ")}`;
  const cellBox = { height: `${rowMm}mm`, lineHeight: `${rowMm * 0.92}mm`, paddingLeft: t.heads.length > 5 && columns === 2 ? "0.8mm" : "2mm" };
  return (
    <div className="hidden text-black print:block">
      <style>{PRINT_CSS}</style>
      <div className="text-center" style={{ marginBottom: "1.5mm" }}>
        <p style={{ fontSize: "10pt", lineHeight: "4.6mm", fontWeight: 700 }}>{plant ? `${plant} · ` : ""}{title}</p>
        <p style={{ fontSize: "7.5pt", lineHeight: "3.6mm" }}>{sub}</p>
        {notes && <p style={{ fontSize: "5.5pt", lineHeight: "2.4mm" }}>{notes}</p>}
      </div>
      {lines.length === 0 && <p className="text-center text-sm">{t.empty}</p>}
      {lines.length > 0 && pages.map((page, n) => (
        <div
          key={n}
          className="grid items-start"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, columnGap: "4mm", fontSize: `${Math.min(9.5, rowMm * 2.3)}pt`, breakAfter: n < pages.length - 1 ? "page" : "auto" }}
        >
          {page.map((col, c) => (
            <div key={c} className="grid" style={{ gridTemplateColumns: grid }}>
              {col.length > 0 && [t.firstHead, ...t.heads].map((h, i) => (
                <span key={h} className={`truncate border-b border-slate-500 font-bold ${i && t.right[i - 1] ? "text-right" : ""}`} style={cellBox}>
                  {columns === 2 ? h.replace(/ balance$/, "") : h}
                </span>
              ))}
              {col.flatMap((l) => [l.label, ...l.cells.map(show)].map((x, i) => (
                <span
                  key={`${l.key}:${i}`}
                  className={`truncate border-b border-slate-200 ${i && t.right[i - 1] ? "text-right" : ""} ${l.kind === "row" ? "" : "font-bold"}`}
                  style={cellBox}
                >
                  {x}
                </span>
              )))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
