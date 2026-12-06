"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText } from "@plantops/ui";
import { api } from "@/lib/api";
import { PhotoPicker, sendPhotos } from "../photos";

/** Owner: cancel a wrong entry with a reason (it stays, crossed out). */
export function CancelEntry({ entryId }: { entryId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!open)
    return (
      <button type="button" className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700" onClick={() => setOpen(true)}>
        Cancel entry
      </button>
    );
  async function send() {
    setBusy(true);
    setError(undefined);
    const r = await api(`/api/machines/log/${entryId}/cancel`, { body: { reason } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }
  return (
    <div className="w-full space-y-2 rounded-xl border border-red-200 bg-red-50 p-3">
      <label className="block">
        <span className="mb-1 block text-sm font-semibold text-red-900">Why is it wrong?</span>
        <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base" />
      </label>
      <p className="text-sm text-red-900">The entry stays on record, crossed out.</p>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button variant="danger" disabled={busy || reason.trim().length < 3} onClick={send}>
          Cancel entry
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

/** Whoever entered it (or the owner), within 24 h: add photos. */
export function AddPhoto({ entryId, left }: { entryId: string; left: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!open)
    return (
      <button type="button" className="min-h-11 rounded-xl border border-dashed border-slate-400 px-4 text-sm font-semibold text-slate-700" onClick={() => setOpen(true)}>
        + Add photo
      </button>
    );
  async function send() {
    setBusy(true);
    setError(undefined);
    const err = await sendPhotos(entryId, files);
    setBusy(false);
    if (err) return setError(err);
    setFiles([]);
    setOpen(false);
    router.refresh();
  }
  return (
    <div className="w-full space-y-2 rounded-xl border border-slate-200 p-3">
      <PhotoPicker files={files} onChange={setFiles} max={left} disabled={busy} />
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button disabled={busy || !files.length} onClick={send}>
          {busy ? "Sending…" : "Send"}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>
    </div>
  );
}
