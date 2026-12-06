"use client";

import { useState } from "react";
import { Button, Card, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import { PhotoPicker, sendPhotos } from "../photos";

type Item = { id: string; name: string; last: { done_on: string; by: string; days: number } | null };

const fmt = (ymd: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
const yesterdayOf = (ymd: string) => new Date(Date.parse(`${ymd}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const pill = (on: boolean) =>
  `min-h-12 rounded-xl px-3 text-base ${on ? "border-2 border-(--brand) bg-(--brand-soft) font-semibold" : "border border-slate-300 bg-white"}`;

export function LogForm({ items, picked, today, earliest }: { items: Item[]; picked: string | null; today: string; earliest: string }) {
  const [itemId, setItemId] = useState<string | null>(picked);
  const yesterday = yesterdayOf(today);
  const [when, setWhen] = useState<"today" | "yesterday" | "pick">("today");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const item = items.find((i) => i.id === itemId) ?? null;
  const doneOn = when === "today" ? today : when === "yesterday" ? yesterday : date;

  async function save() {
    if (!item) return setError("Pick what was changed");
    if (!doneOn || doneOn > today || doneOn < earliest) return setError("Pick a date from the last 365 days");
    setBusy(true);
    setError(undefined);
    const r = await api<{ id: string; item_id: string }>("/api/machines/log", { body: { item_id: item.id, done_on: doneOn, note: note.trim() || undefined } });
    if (!r.ok) {
      setBusy(false);
      return setError(r.error);
    }
    const photoError = photos.length ? await sendPhotos(r.data.id, photos) : null;
    window.location.href = `/machines/${r.data.item_id}?saved=1${photoError ? `&photo=${encodeURIComponent(photoError)}` : ""}`;
  }

  return (
    <Card className="space-y-5">
      <fieldset>
        <legend className="mb-2 font-semibold">What was changed?</legend>
        <div className="grid grid-cols-2 gap-2">
          {items.map((i) => (
            <button key={i.id} type="button" aria-pressed={i.id === itemId} className={pill(i.id === itemId)} onClick={() => setItemId(i.id)}>
              {i.name}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 font-semibold">When?</legend>
        <div className="grid grid-cols-3 gap-2">
          <button type="button" aria-pressed={when === "today"} className={pill(when === "today")} onClick={() => setWhen("today")}>Today</button>
          <button type="button" aria-pressed={when === "yesterday"} className={pill(when === "yesterday")} onClick={() => setWhen("yesterday")}>Yesterday</button>
          <button type="button" aria-pressed={when === "pick"} className={pill(when === "pick")} onClick={() => setWhen("pick")}>Pick date</button>
        </div>
        {when === "pick" && (
          <input type="date" aria-label="Date of the change" value={date} min={earliest} max={today} onChange={(e) => setDate(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base" />
        )}
        <p className="mt-1 text-sm text-slate-500">Up to 365 days back. {doneOn && <span>Saving for {fmt(doneOn)}.</span>}</p>
      </fieldset>

      <label className="block">
        <span className="mb-1 block font-semibold">Note (optional)</span>
        <textarea value={note} maxLength={300} rows={2} onChange={(e) => setNote(e.target.value)} placeholder="e.g. media from the supplier, 2 bags" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base" />
      </label>

      <div>
        <p className="mb-2 font-semibold">Photos (optional, up to 3)</p>
        <PhotoPicker files={photos} onChange={setPhotos} max={3} disabled={busy} />
      </div>

      {item && <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">{item.last ? `Last time: ${fmt(item.last.done_on)} by ${item.last.by} (${item.last.days} days ago)` : `${item.name}: not logged before`}</p>}

      <ErrorText>{error}</ErrorText>
      <Button className="w-full" disabled={busy} onClick={save}>
        {busy ? "Saving…" : "Save"}
      </Button>
      <p className="text-center text-sm text-slate-500">Saved with your name and the time. Stock is not changed.</p>
    </Card>
  );
}
