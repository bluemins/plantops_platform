"use client";

// Sort your costs (Books F1): each purchase item and cash-book expense type into one cost group. A grey "guess" comes
// from the name and counts once "Save all" is pressed. Owner; support sees the list read-only.
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import { PL_GROUP_LABEL, PL_GROUPS, type PlGroup } from "@/lib/pl-groups";

type Row = { kind: "item" | "type"; id: string; name: string; group: PlGroup | null; guess: PlGroup | null; uses: number; active: boolean };
type Filter = "unsorted" | "item" | "type" | "all";

export function SortForm({ items, types, edit }: { items: Row[]; types: Row[]; edit: boolean }) {
  const router = useRouter();
  const all = useMemo(() => [...items, ...types], [items, types]);
  const [picked, setPicked] = useState<Record<string, PlGroup | "">>(() => Object.fromEntries(all.map((r) => [r.id, r.group ?? r.guess ?? ""])));
  const unsorted = all.filter((r) => !r.group).length;
  const [filter, setFilter] = useState<Filter>(unsorted ? "unsorted" : "all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();

  const shown = (list: Row[]) => list.filter((r) => filter === "all" || (filter === "unsorted" ? !r.group : r.kind === filter));
  const changes = all.filter((r) => (picked[r.id] || null) !== r.group);

  async function save() {
    setBusy(true);
    setError(undefined);
    setDone(undefined);
    const r = await api<{ changed: number }>("/api/books/sort", { method: "PUT", body: { rows: changes.map((x) => ({ kind: x.kind, id: x.id, group: picked[x.id] || null })) } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setDone(`Saved ${r.data.changed} change${r.data.changed === 1 ? "" : "s"}.`);
    router.refresh();
  }

  const chip = (f: Filter, text: string) => (
    <button type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-10 rounded-full border px-3 text-sm ${filter === f ? "border-(--brand-soft) bg-(--brand-soft) font-semibold text-(--brand)" : "border-slate-300 bg-white"}`}>
      {text}
    </button>
  );

  const list = (title: string, rows: Row[], what: string) =>
    rows.length > 0 && (
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold">{title}</h2>
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => {
            const v = picked[r.id] ?? "";
            const isGuess = !r.group && v !== "" && v === r.guess;
            return (
              <li key={r.id} className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] items-center gap-2 py-2 text-sm">
                <span className={`min-w-0 ${r.active ? "" : "text-slate-500"}`}>
                  <b>{r.name}</b>
                  <span className="text-slate-500"> · {r.uses} {what}{r.uses === 1 ? "" : "s"}{r.active ? "" : " · switched off"}</span>
                </span>
                <span>
                  <label className="sr-only" htmlFor={`g-${r.id}`}>Group for {r.name}</label>
                  <select
                    id={`g-${r.id}`}
                    disabled={!edit || busy}
                    value={v}
                    onChange={(e) => setPicked((p) => ({ ...p, [r.id]: e.target.value as PlGroup | "" }))}
                    className={`min-h-11 w-full rounded-xl border border-slate-300 bg-white px-2 ${isGuess ? "italic text-slate-500" : ""} ${v === "" ? "text-amber-800" : ""}`}
                  >
                    <option value="">Not sorted yet</option>
                    {PL_GROUPS.map((g) => (
                      <option key={g} value={g}>{(!r.group && g === r.guess ? "guess: " : "") + PL_GROUP_LABEL[g]}</option>
                    ))}
                  </select>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    );

  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-xl font-bold">Sort your costs</h1>
          {unsorted > 0 && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">{unsorted} not sorted yet</span>}
        </div>
        <p className="text-sm text-slate-600">
          Each purchase item and cash-book expense type goes into one group, used by the Profit &amp; Loss. A grey <i>guess</i> comes from the name; it counts once you press Save all. Van report costs (diesel, toll, meal, tiffin) always go to Van running.
        </p>
        <div className="flex flex-wrap gap-2">
          {chip("unsorted", `Not sorted yet (${unsorted})`)}
          {chip("item", `Purchase items (${items.length})`)}
          {chip("type", `Cash-book types (${types.length})`)}
          {chip("all", "All")}
        </div>
      </section>
      {list("Purchase items", shown(items), "bill line")}
      {list("Cash-book expense types", shown(types), "entry")}
      {shown(items).length + shown(types).length === 0 && <p className="text-sm text-slate-600">Nothing here: everything is sorted.</p>}
      {edit && (
        <div className="sticky bottom-0 space-y-2 border-t border-slate-200 bg-white/95 py-3">
          <Button className="w-full" disabled={busy || changes.length === 0} onClick={save}>
            {busy ? "Saving…" : changes.length ? `Save all (${changes.length} change${changes.length === 1 ? "" : "s"})` : "Nothing to save"}
          </Button>
          {done && <p className="text-sm text-green-800">{done}</p>}
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </div>
  );
}
