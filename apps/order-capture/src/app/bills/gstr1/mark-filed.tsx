"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorText } from "@plantops/ui";

/** Owner: "Mark <month> as filed" with a confirm panel; typing the month's name confirms (mock-up screen 7). Final. */
export function MarkFiled({ month, name }: { month: string; name: string }) {
  const router = useRouter();
  const word = name.split(" ")[0]!;
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      const res = await fetch("/api/bills/gstr1/filed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ month, confirm: typed }) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "It couldn't be saved. Try again.");
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <button className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 font-semibold" onClick={() => setOpen(true)}>
        Mark {name} as filed
      </button>
    );
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-md">
      <p className="text-lg font-bold">Mark {name} as filed?</p>
      <p className="text-sm">
        Do this after your CA has filed GSTR-1 for {name}. After that <b>no {word} invoice can be cancelled</b>; a mistake is fixed with a credit note. This can&apos;t be undone.
      </p>
      <label htmlFor="filed-word" className="block text-sm text-slate-600">Type <b>{word}</b> to confirm</label>
      <input id="filed-word" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-base" />
      <div className="flex gap-2">
        <button className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white font-semibold" onClick={() => { setOpen(false); setTyped(""); setError(undefined); }}>Cancel</button>
        <Button className="flex-1" disabled={busy || typed.trim().toLowerCase() !== word.toLowerCase()} onClick={save}>{busy ? "Saving..." : "Mark filed"}</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
