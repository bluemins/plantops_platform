import { useState } from "react";
import { Camera, ChevronLeft, CircleCheck, X } from "lucide-react";
import { call, uploadPhoto, type Deliveries, type ReturnReason, type ReturnSent } from "../api";
import { day, num } from "../format";
import { solid } from "../ui";
import { t } from "../text/en";

type Delivery = Deliveries["deliveries"][number];
const REASONS: ReturnReason[] = ["leaking", "broken", "seal", "dirty", "other"];
const MAX_PHOTOS = 3;

/** A photo shrunk on the phone: at most 1600 px on the long side, JPEG (the server takes ≤ 5 MB). */
export async function shrink(file: File, max = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("no image"))), "image/jpeg", 0.82));
}

/**
 * 0.8 (Elite): report damaged boxes of one delivery, up to 7 days after it. The request goes first, then each photo;
 * staff replace them free on the pending or next order, or say why not.
 */
export function ReturnScreen({ token, onEnded, delivery, back }: { token: string; onEnded: () => void; delivery: Delivery; back: () => void }) {
  return (
    <ReturnView
      delivery={delivery}
      back={back}
      send={async (body, photos) => {
        const r = await call<ReturnSent>("/api/app/v1/returns", { token, body });
        if (!r.ok) {
          if (r.status === 401) onEnded();
          return { error: r.code === "offline" ? t.common.offlineText : r.message || t.common.error };
        }
        let failed = false;
        for (const p of photos) {
          const up = await uploadPhoto(`/api/app/v1/returns/${r.data.id}/photos`, token, p).catch(() => null);
          if (!up || !up.ok) failed = true;
        }
        return { sent: r.data, photoFailed: failed };
      }}
    />
  );
}

export type ReturnBody = { order: string; sku_id: string; boxes: number; reason: ReturnReason; note?: string };

export function ReturnView({
  delivery,
  back,
  send,
}: {
  delivery: Delivery;
  back: () => void;
  send: (b: ReturnBody, photos: Blob[]) => Promise<{ error: string } | { sent: ReturnSent; photoFailed: boolean }>;
}) {
  const reported = new Set((delivery.returns ?? []).map((r) => r.sku_id));
  const lines = delivery.lines.filter((l) => l.sku_id && l.qty > 0);
  const [sku, setSku] = useState<string | null>(lines.find((l) => !reported.has(l.sku_id!))?.sku_id ?? null);
  const [boxes, setBoxes] = useState("1");
  const [reason, setReason] = useState<ReturnReason | null>(null);
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<Blob[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ sent: ReturnSent; photoFailed: boolean } | null>(null);
  const line = lines.find((l) => l.sku_id === sku);
  const n = Number(boxes);
  const ok = line && reason && Number.isInteger(n) && n >= 1 && n <= line.qty;

  const addPhoto = async (f: File | undefined) => {
    if (!f || photos.length >= MAX_PHOTOS) return;
    const b = await shrink(f).catch(() => null);
    if (b) setPhotos((p) => [...p, b]);
  };
  const submit = async () => {
    if (!ok || !delivery.ref) return;
    setBusy(true);
    setError(null);
    const r = await send({ order: delivery.ref, sku_id: sku!, boxes: n, reason: reason!, ...(note.trim() ? { note: note.trim() } : {}) }, photos);
    setBusy(false);
    if ("error" in r) return setError(r.error);
    setDone(r);
  };

  if (done)
    return (
      <div className="flex flex-col gap-3 px-4 pt-6 pb-6">
        <div className="card flex flex-col items-center gap-2 p-5 text-center">
          <CircleCheck className="h-14 w-14 text-good" aria-hidden />
          <h1 className="font-display text-2xl font-bold">{t.returns.sentTitle}</h1>
          <p className="text-sm text-muted">{t.returns.sentText(done.sent.ref)}</p>
          {done.photoFailed && <p className="text-sm font-semibold text-amber-800">{t.returns.photoFailed}</p>}
        </div>
        <button type="button" className={solid} onClick={back}>
          {t.returns.back}
        </button>
      </div>
    );

  const chip = (on: boolean) => `min-h-11 rounded-full px-4 text-sm font-bold ${on ? "bg-brand text-on-brand" : "border border-line bg-white text-ink"}`;
  return (
    <div className="flex flex-col gap-3 px-4 pt-3 pb-6">
      <button type="button" onClick={back} className="inline-flex h-11 items-center gap-1 self-start font-bold text-link">
        <ChevronLeft className="h-5 w-5" aria-hidden /> {t.returns.back}
      </button>
      <h1 className="font-display text-3xl font-extrabold">{t.returns.title}</h1>
      <p className="text-sm text-muted">
        {day(delivery.date)} · {t.returns.tagline}
      </p>

      <div className="card flex flex-col gap-2 p-4">
        <p className="text-sm font-semibold">{t.returns.which}</p>
        {lines.map((l) => {
          const done = reported.has(l.sku_id!);
          return (
            <button key={l.sku_id} type="button" disabled={done} aria-pressed={sku === l.sku_id} onClick={() => (setSku(l.sku_id!), setBoxes("1"))} className={`${chip(sku === l.sku_id)} flex items-center justify-between text-left disabled:opacity-50`}>
              <span>{l.product}</span>
              <span>{done ? t.returns.already : `${num(l.qty)} ${l.unit}`}</span>
            </button>
          );
        })}
      </div>

      <div className="card flex flex-col gap-2 p-4">
        <label className="flex items-center justify-between gap-3 text-sm font-semibold">
          {t.returns.how}
          <input inputMode="numeric" value={boxes} onChange={(e) => setBoxes(e.target.value.replace(/\D/g, ""))} className="h-11 w-20 rounded-xl border border-line bg-white text-center font-display text-lg font-bold" />
        </label>
        <p className="text-sm font-semibold">{t.returns.why}</p>
        <div className="flex flex-wrap gap-2">
          {REASONS.map((r) => (
            <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={chip(reason === r)}>
              {t.returns.reasons[r]}
            </button>
          ))}
        </div>
        <input value={note} maxLength={200} placeholder={t.returns.note} onChange={(e) => setNote(e.target.value)} className="h-12 rounded-xl border border-line bg-white px-3 text-base" />
      </div>

      <div className="card flex flex-col gap-2 p-4">
        <p className="text-sm font-semibold">{t.returns.photos}</p>
        <div className="flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <span key={i} className="relative">
              <img src={URL.createObjectURL(p)} alt="" className="h-20 w-20 rounded-xl object-cover" />
              <button type="button" aria-label="Remove" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))} className="absolute -top-2 -right-2 flex h-7 w-7 items-center justify-center rounded-full bg-ink text-white">
                <X className="h-4 w-4" aria-hidden />
              </button>
            </span>
          ))}
          {photos.length < MAX_PHOTOS && (
            <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line text-xs font-bold text-link">
              <Camera className="h-6 w-6" aria-hidden />
              {t.returns.addPhoto}
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void addPhoto(e.target.files?.[0]).then(() => (e.target.value = ""))} />
            </label>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-center text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
      <button type="button" className={solid} disabled={busy || !ok} onClick={submit}>
        {t.returns.send}
      </button>
    </div>
  );
}
