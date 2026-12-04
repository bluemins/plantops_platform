"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";

type Name = { place: string; count: number };
type Result = { changed: number; same: number; skipped: { name: string; reason: string }[] };

const plural = (n: number) => `${n.toLocaleString("en-IN")} customer${n === 1 ? "" : "s"}`;

/** Merge one look-alike group: pick the right spelling (or type it), then every other spelling's customers get it. */
export function MergeGroup({ names }: { names: Name[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(names[0]!.place);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<Result>();

  const to = typed.trim() || picked;
  const moving = names.filter((n) => n.place !== to);
  const count = moving.reduce((s, n) => s + n.count, 0);

  if (done)
    return (
      <div className="w-full space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950" role="status">
        <p className="font-semibold">
          {plural(done.changed)} now in {to}.
        </p>
        {done.skipped.length > 0 && (
          <ul className="list-disc pl-5 text-amber-900">
            {done.skipped.map((s) => (
              <li key={s.name}>
                {s.name}: {s.reason}
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={() => router.refresh()} className="min-h-11 font-semibold text-(--brand)">
          OK
        </button>
      </div>
    );

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 rounded-xl bg-(--brand) px-4 text-sm font-semibold text-(--brand-contrast)">
        Merge…
      </button>
    );

  return (
    <div className="w-full space-y-3 rounded-xl border border-slate-300 bg-white p-3">
      <p className="font-semibold">Which spelling is right?</p>
      <p className="text-sm text-slate-600">Every customer with the other spellings gets it.</p>
      <div className="space-y-2" role="radiogroup" aria-label="Right spelling">
        {names.map((n) => {
          const on = !typed.trim() && n.place === picked;
          return (
            <button
              key={n.place}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setPicked(n.place);
                setTyped("");
              }}
              className={`flex min-h-12 w-full items-center justify-between rounded-xl px-3 text-left ${on ? "border-2 border-(--brand) bg-(--brand-soft)" : "border border-slate-300 bg-white"}`}
            >
              <span className="font-semibold break-words whitespace-pre">{n.place}</span>
              <span className="text-sm text-slate-600">{plural(n.count)}</span>
            </button>
          );
        })}
      </div>
      <label className="block space-y-1 text-sm text-slate-600">
        <span>Or type the right spelling</span>
        <input value={typed} maxLength={200} onChange={(e) => setTyped(e.target.value)} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900" />
      </label>
      <p className="rounded-xl bg-slate-100 p-3 text-sm">
        {count > 0 ? (
          <>
            {plural(count)} change: {moving.map((n) => `${n.place} (${n.count})`).join(", ")} → <strong>{to}</strong>.
          </>
        ) : (
          "Nothing to change."
        )}
      </p>
      <p className="text-xs text-slate-500">Each customer gets its own line in Recent changes. Old orders keep the place they were saved with.</p>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button
          disabled={busy || count === 0 || to.length < 2}
          onClick={async () => {
            setBusy(true);
            setError(undefined);
            const r = await api<Result>("/api/places/merge", { body: { from: moving.map((n) => n.place), to } });
            setBusy(false);
            if (!r.ok) return setError(r.error);
            setDone(r.data);
          }}
        >
          {busy ? "Merging…" : `Merge ${plural(count)}`}
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
