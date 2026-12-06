"use client";

// Photos for a Machine log entry (owner, 2026-12-06: photos in version 1): up to 3, shrunk on the phone (≤ 1600 px JPEG),
// sent one at a time after the entry is saved, or later from the item's page within 24 h.
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorText } from "@plantops/ui";
import { shrink } from "@plantops/module-kit/photo";

/** Sends the photos to a saved entry; returns an error text for the first one that failed, else null. */
export async function sendPhotos(entryId: string, files: File[]): Promise<string | null> {
  for (const [i, f] of files.entries()) {
    let body: Blob;
    try {
      body = await shrink(f);
    } catch {
      return `Photo ${i + 1} could not be read. The change is saved; add the photo again on the item's page.`;
    }
    const res = await fetch(`/api/machines/log/${entryId}/photos`, { method: "POST", headers: { "content-type": "image/jpeg" }, body }).catch(() => null);
    if (!res) return "No connection. The change is saved; add the photo again on the item's page.";
    if (res.status === 401) {
      window.location.reload();
      return "Please log in again";
    }
    if (!res.ok) return ((await res.json().catch(() => null))?.error as string | undefined) ?? "The photo could not be sent";
  }
  return null;
}

/** Take photo / Choose photo with previews. Controlled: the parent keeps the files. */
export function PhotoPicker({ files, onChange, max, disabled }: { files: File[]; onChange: (f: File[]) => void; max: number; disabled?: boolean }) {
  const camera = useRef<HTMLInputElement>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  function add(list: FileList | null) {
    setError(undefined);
    const picked = [...(list ?? [])].filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
    if (!picked.length) return list?.length ? setError("Only photos can be added") : undefined;
    const next = [...files, ...picked];
    if (next.length > max) setError(`At most ${max} photo${max === 1 ? "" : "s"}; the first ${max} were taken.`);
    onChange(next.slice(0, max));
  }

  const full = files.length >= max;
  return (
    <div className="space-y-2">
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      <input ref={chooser} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={disabled || full} className="min-h-12 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 disabled:opacity-50" onClick={() => camera.current?.click()}>
          Take photo
        </button>
        <button type="button" disabled={disabled || full} className="min-h-12 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 disabled:opacity-50" onClick={() => chooser.current?.click()}>
          Choose photo
        </button>
      </div>
      {files.length > 0 && (
        <div className="flex flex-wrap gap-3 pt-1">
          {urls.map((u, i) => (
            <div key={u} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
              <img src={u} alt={`Photo ${i + 1}`} className="h-20 w-20 rounded-lg object-cover" />
              <button type="button" aria-label={`Remove photo ${i + 1}`} disabled={disabled} className="absolute -top-2 -right-2 h-7 w-7 rounded-full border border-slate-300 bg-white text-xs" onClick={() => onChange(files.filter((_, k) => k !== i))}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
