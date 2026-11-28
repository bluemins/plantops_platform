// Books (F1, docs/FINANCIALS_PHASE_PLAN.md): the sub-navigation shared by its pages. Owner; PlantOps support reads.
export function BooksNav({ current }: { current: "books" | "sort" | "stock" | "value" | "bank" | "pl" }) {
  const tabs: [typeof current, string, string][] = [
    ["books", "/books", "Books"],
    ["sort", "/books/sort", "Sort your costs"],
    ["stock", "/books/stock", "Stock prices"],
    ["value", "/books/stock/value", "Stock value"],
    ["bank", "/books/bank", "Bank accounts"],
    ["pl", "/reports/pl", "Profit & Loss"],
  ];
  return (
    <nav aria-label="Books" className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1">
      {tabs.map(([key, href, label]) => (
        <a
          key={key}
          href={href}
          aria-current={key === current ? "page" : undefined}
          className={`flex min-h-11 items-center justify-center rounded-lg px-1 text-center text-sm font-semibold ${key === current ? "bg-(--brand-soft) text-(--brand)" : "text-slate-600"}`}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}

export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
export const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
export const longDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
