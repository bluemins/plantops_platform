"use client";

// Places → the plant's place list (G4 step 2, mock-up https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G screen 4): start
// the list once, + Add place, switch a place off / on (owner), and the places on customers that aren't on the list
// (the bot, CSV upload and Drop never ask) with Merge into a listed place / Add.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";

const plural = (n: number) => `${n.toLocaleString("en-IN")} customer${n === 1 ? "" : "s"}`;
const SMALL = "min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-50";

function useSend() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function send(path: string, body: unknown) {
    setBusy(true);
    setError(undefined);
    const r = await api(path, { body }).catch(() => null);
    setBusy(false);
    if (!r) return setError("Not saved: no connection. Try again."), false;
    if (!r.ok) return setError(r.error), false;
    router.refresh();
    return true;
  }
  return { busy, error, send };
}

export function StartList({ count }: { count: number }) {
  const { busy, error, send } = useSend();
  return (
    <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3">
      <p className="text-sm text-slate-800">
        <strong>First time only:</strong> start your place list from the {count.toLocaleString("en-IN")} places your customers already have. Merge look-alikes first. You can switch off any
        that are wrong (such as &ldquo;Not set&rdquo;) afterwards.
      </p>
      <ErrorText>{error}</ErrorText>
      <Button disabled={busy} onClick={() => send("/api/places/start", {})}>
        {busy ? "Starting…" : `Start the list with ${count.toLocaleString("en-IN")} places`}
      </Button>
    </div>
  );
}

export function AddPlace() {
  const { busy, error, send } = useSend();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 rounded-xl border border-(--brand) bg-white px-4 text-sm font-semibold text-(--brand)">
        + Add place
      </button>
    );
  return (
    <div className="w-full space-y-2 rounded-xl border border-slate-300 bg-white p-3">
      <label htmlFor="add-place" className="block text-sm font-semibold">
        New place
      </label>
      <input id="add-place" value={name} maxLength={200} autoComplete="off" onChange={(e) => setName(e.target.value)} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-base" />
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button
          disabled={busy || name.trim().length < 2}
          onClick={async () => {
            if (await send("/api/places", { name: name.trim() })) {
              setName("");
              setOpen(false);
            }
          }}
        >
          {busy ? "Adding…" : "Add"}
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function SwitchPlace({ id, name, active }: { id: string; name: string; active: boolean }) {
  const { busy, error, send } = useSend();
  return (
    <div className="shrink-0 text-right">
      <button
        type="button"
        disabled={busy}
        className={SMALL}
        onClick={() => (active ? window.confirm(`Switch off ${name}? It is no longer suggested; customers keep it.`) : true) && send(`/api/places/${id}`, { active: !active })}
      >
        {active ? "Switch off" : "Switch on"}
      </button>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** One place on customers that isn't on the list: merge it into a listed place, or add it to the list. */
export function NotOnList({ place, count, listed }: { place: string; count: number; listed: string[] }) {
  const { busy, error, send } = useSend();
  const [merging, setMerging] = useState(false);
  const [to, setTo] = useState("");
  return (
    <li className="space-y-2 px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words whitespace-pre-wrap">{place}</p>
          <p className="text-xs text-slate-500">{plural(count)}</p>
        </div>
        {!merging && (
          <div className="flex shrink-0 gap-1.5">
            <button type="button" className={SMALL} onClick={() => setMerging(true)}>
              Merge…
            </button>
            <button type="button" className={SMALL} disabled={busy || place.trim().length < 2} onClick={() => send("/api/places", { name: place.trim() })}>
              Add
            </button>
          </div>
        )}
      </div>
      {merging && (
        <div className="space-y-2 rounded-xl border border-slate-300 bg-white p-3">
          <label htmlFor={`merge-${place}`} className="block text-sm font-semibold">
            Merge {plural(count)} into
          </label>
          <select id={`merge-${place}`} value={to} onChange={(e) => setTo(e.target.value)} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base">
            <option value="">Pick a place on your list</option>
            {listed.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <Button disabled={busy || !to} onClick={() => send("/api/places/merge", { from: [place], to })}>
              {busy ? "Merging…" : "Merge"}
            </Button>
            <Button variant="secondary" onClick={() => setMerging(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </li>
  );
}
