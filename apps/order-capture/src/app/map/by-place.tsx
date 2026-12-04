import type { PlaceRow } from "@/server/shop-map";

const rupees = (s: string) => {
  const n = Number(s);
  if (n >= 1_00_000) return `₹${(n / 1_00_000).toFixed(1)} L`;
  if (n >= 1000) return `₹${Math.round(n / 1000)} k`;
  return `₹${Math.round(n)}`;
};

/**
 * By place (SM2, mock-up E): density from the customer's place name, so it works before most shops are pinned. Places
 * spelled more than one way are one row. "Sales 90 d" (bills with GST) for the owner only; nobody else receives it.
 */
export function ByPlace({ rows, money }: { rows: PlaceRow[]; money: boolean }) {
  if (!rows.length) return <p className="text-slate-500">No customers yet.</p>;
  const total = rows.reduce((t, r) => ({ c: t.c + r.customers, p: t.p + r.pinned, o: t.o + r.ordered30 }), { c: 0, p: 0, o: 0 });
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-500">
        {rows.length} places · {total.c} customers · 📍 {total.p} pinned · {total.o} ordered in the last 30 days
      </p>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-slate-500">
              <th className="px-3 py-2 text-left font-semibold">Place</th>
              <th className="px-2 py-2 text-right font-semibold">Shops</th>
              <th className="px-2 py-2 text-right font-semibold" title="Shops with a saved location">📍</th>
              <th className="px-2 py-2 text-right font-semibold" title="Ordered or billed in the last 30 days">Ordered 30 d</th>
              {money && <th className="px-3 py-2 text-right font-semibold" title="Bills of the last 90 days, with GST">Sales 90 d</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.place} className="border-t border-slate-100">
                <td className="px-3 py-2">
                  <span className="font-semibold">{r.place}</span>
                  {r.spellings.length > 0 && (
                    <span className="block text-xs text-amber-700" title={`Also written: ${r.spellings.join(", ")}`}>
                      {r.spellings.length + 1} spellings: {r.spellings.join(", ")}
                    </span>
                  )}
                </td>
                <td className="px-2 py-2 text-right">{r.customers}</td>
                <td className="px-2 py-2 text-right">{r.pinned || "—"}</td>
                <td className="px-2 py-2 text-right">{r.ordered30 || "—"}</td>
                {money && <td className="px-3 py-2 text-right">{r.sales90 && Number(r.sales90) > 0 ? rupees(r.sales90) : "—"}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Switched-off customers are left out. &ldquo;Ordered&rdquo; counts orders and bills (Zoho bills too).</p>
    </div>
  );
}
