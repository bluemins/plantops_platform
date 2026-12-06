"use client";

// The customer place box (G4 step 2, mock-up https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G screen 3): suggests places
// from the plant's list while typing, and on Save asks once about a name not on the list: "Did you mean Barpali?" /
// "Add Barpalli as a new place" (Delivery staff: "Keep Barpalli"). Never refuses (G4-b). Before the owner starts the
// list, or when the list can't be loaded, it is a plain box. Used on Add / Edit customer, New order's new customer,
// Calls' new caller and Select → Place.
import { useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { checkPlace, suggestPlaces, type ListPlace } from "@/lib/place-list";

type List = { places: ListPlace[]; canAdd: boolean };
type Ask = { typed: string; suggestion: ListPlace | null; resolve: (v: string | null) => void };

const plural = (n: number) => `${n.toLocaleString("en-IN")} customer${n === 1 ? "" : "s"}`;
const BOX = "min-h-12 w-full rounded-xl border bg-white px-4 text-base text-slate-900 focus:border-(--brand) focus:outline-none focus:ring-2 focus:ring-(--brand-ring)";

/**
 * `initial` = the customer's place now (Edit): saving it unchanged never asks. `await confirm()` on Save gives the place
 * to save: at once when it is on the list (with the list's spelling) or there is nothing to ask; otherwise after the
 * person taps Use / Add / Keep in the question under the box, so the save carries on with one tap. It gives null when
 * the person changes the box instead (or presses Save again): stop that save.
 */
export function usePlaceBox(initial = "") {
  const [value, setValueRaw] = useState(initial);
  const [list, setList] = useState<List | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [error, setError] = useState<string>();
  // loaded on first use (focus or Save), so a page with many boxes (Calls) doesn't fetch for each card
  const loading = useRef<Promise<List | null> | null>(null);
  const load = () =>
    (loading.current ??= api<List>("/api/places")
      .then((r) => {
        const l = r.ok ? r.data : null;
        if (l) setList(l);
        return l;
      })
      .catch(() => null)); // no list = a plain box; nothing is ever blocked

  function setValue(v: string) {
    setValueRaw(v);
    setError(undefined);
    if (ask) {
      ask.resolve(null);
      setAsk(null);
    }
  }

  async function confirm(): Promise<string | null> {
    ask?.resolve(null);
    setAsk(null);
    const typed = value.trim();
    if (typed === initial.trim()) return typed;
    const l = list ?? (await load());
    if (!l) return typed;
    const c = checkPlace(l.places, typed);
    if (c.kind === "skip") return typed;
    if (c.kind === "on_list") {
      setValueRaw(c.name);
      return c.name;
    }
    return new Promise((resolve) => setAsk({ typed: c.typed, suggestion: c.suggestion, resolve }));
  }

  async function choose(a: Ask, how: "use" | "add" | "keep") {
    if (how === "use" && a.suggestion) {
      setValueRaw(a.suggestion.name);
      setAsk(null);
      return a.resolve(a.suggestion.name);
    }
    if (how === "add") {
      const r = await api<{ name: string }>("/api/places", { body: { name: a.typed } }).catch(() => null);
      if (!r || !r.ok) return setError(r?.error ?? "Not added: no connection. Try again.");
      setList((l) => (l ? { ...l, places: [...l.places, { name: r.data.name, count: 0 }] } : l));
      setValueRaw(r.data.name);
      setAsk(null);
      return a.resolve(r.data.name);
    }
    setAsk(null);
    a.resolve(a.typed);
  }

  const field = (o: { label: ReactNode; id: string; required?: boolean; maxLength?: number; name?: string; labelClass?: string }) => (
    <PlaceBoxView {...o} onFocusLoad={load} value={value} onChange={setValue} list={list} ask={ask} error={error} onChoose={choose} />
  );
  return { value, setValue, confirm, field, asking: ask !== null, started: Boolean(list?.places.length) };
}

function PlaceBoxView({
  label,
  id,
  required,
  maxLength = 200,
  name,
  labelClass,
  onFocusLoad,
  value,
  onChange,
  list,
  ask,
  error,
  onChoose,
}: {
  label: ReactNode;
  id: string;
  required?: boolean;
  maxLength?: number;
  name?: string;
  labelClass?: string;
  onFocusLoad: () => void;
  value: string;
  onChange: (v: string) => void;
  list: List | null;
  ask: Ask | null;
  error?: string;
  onChoose: (a: Ask, how: "use" | "add" | "keep") => void;
}) {
  const [focused, setFocused] = useState(false);
  const hits = focused && list ? suggestPlaces(list.places, value) : [];
  const t = value.trim().toLowerCase();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={labelClass ?? "mb-1 block text-sm font-medium text-slate-700"}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        value={value}
        required={required}
        maxLength={maxLength}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => {
          setFocused(true);
          onFocusLoad();
        }}
        onBlur={() => setFocused(false)}
        aria-invalid={ask ? true : undefined}
        className={`${BOX} ${ask ? "border-2 border-amber-600" : "border-slate-300"}`}
      />
      {hits.length > 0 && (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-300 bg-white shadow-lg" role="listbox" aria-label="Places on your list">
          {hits.map((p) => {
            const at = p.name.toLowerCase().indexOf(t);
            return (
              <button
                key={p.name}
                type="button"
                role="option"
                aria-selected={false}
                // mousedown: pick before the box loses focus and the list closes
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(p.name);
                }}
                className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left"
              >
                <span className="break-words">
                  {p.name.slice(0, at)}
                  <strong>{p.name.slice(at, at + t.length)}</strong>
                  {p.name.slice(at + t.length)}
                </span>
                <span className="shrink-0 text-sm text-slate-500">{plural(p.count)}</span>
              </button>
            );
          })}
        </div>
      )}
      {list && list.places.length > 0 && !ask && <p className="text-xs text-slate-500">Only places on your list are suggested. Tap one to fill the box.</p>}
      {ask && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950" role="alert">
          <p className="font-semibold">&ldquo;{ask.typed}&rdquo; is not on your place list.</p>
          {ask.suggestion && (
            <>
              <p className="text-sm">
                Did you mean <strong>{ask.suggestion.name}</strong> ({plural(ask.suggestion.count)})?
              </p>
              <button type="button" onClick={() => onChoose(ask, "use")} className="min-h-11 w-full rounded-xl bg-(--brand) px-4 font-semibold text-(--brand-contrast)">
                Use {ask.suggestion.name}
              </button>
            </>
          )}
          {list?.canAdd ? (
            <button type="button" onClick={() => onChoose(ask, "add")} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 font-semibold text-slate-900">
              Add &ldquo;{ask.typed}&rdquo; as a new place
            </button>
          ) : (
            <button type="button" onClick={() => onChoose(ask, "keep")} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 font-semibold text-slate-900">
              Keep &ldquo;{ask.typed}&rdquo;
            </button>
          )}
          {error && <p className="text-sm font-semibold text-red-700">{error}</p>}
          <p className="text-xs">{list?.canAdd ? "A new village is fine: add it once and it's suggested from then on." : "The owner sees it and can add it to the list."}</p>
        </div>
      )}
    </div>
  );
}
