/** The "Items" tick boxes in a report's filter form (several `item` values in the address). None ticked = all items. */
export function ItemFilter({ choices, ticked }: { choices: { key: string; label: string }[]; ticked: string[] }) {
  const nameOf = (k: string) => choices.find((x) => x.key === k)?.label ?? "1 item";
  const summary = ticked.length === 0 ? "All items" : ticked.length === 1 ? nameOf(ticked[0]!) : `${ticked.length} items`;
  return (
    <div className="flex flex-col gap-1 text-xs text-slate-600">Items
      <details className="relative">
        <summary className="flex min-h-10 max-w-64 cursor-pointer list-none items-center justify-between gap-2 truncate rounded-lg border border-slate-300 bg-white px-2 text-sm">
          <span className="truncate">{summary}</span><span aria-hidden>▾</span>
        </summary>
        <div className="absolute z-10 mt-1 max-h-80 w-72 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <p className="px-1 pb-1 text-xs text-slate-500">Tick the items you want, then Run report. None ticked = all items.</p>
          {choices.map((x) => (
            <label key={x.key} className="flex min-h-10 cursor-pointer items-center gap-2 rounded px-1 text-sm text-slate-800 hover:bg-slate-50">
              <input type="checkbox" name="item" value={x.key} defaultChecked={ticked.includes(x.key)} className="size-4" />
              {x.label}
            </label>
          ))}
          {choices.length === 0 && <p className="px-1 py-2 text-sm text-slate-500">No items sold in this period.</p>}
        </div>
      </details>
    </div>
  );
}
