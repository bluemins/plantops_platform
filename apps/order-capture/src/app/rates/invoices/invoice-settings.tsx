"use client";

// Rates → GST invoices (GI1; owner, mock-up screen 1): the number series, the default format, each format's own settings
// and the signature picture. Support sees it read-only.
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button, Card, ErrorText } from "@plantops/ui";
import { shrink } from "@plantops/module-kit/photo";
import { api } from "@/lib/api";
import { FORMAT_LABEL, formatInvoiceNo, fyOf, INVOICE_FORMATS, type InvoiceFormat } from "@/lib/invoice";
import type { InvoiceSettings } from "@/server/invoice";

const field = "min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-(--brand) focus:outline-none focus:ring-2 focus:ring-(--brand-ring) disabled:bg-slate-50";
const label = "mb-1 block text-sm font-medium text-slate-700";
const tick = "h-5 w-5 accent-(--brand)";
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function Saved({ show }: { show: boolean }) {
  return show ? <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Saved.</p> : null;
}

/** The number series: prefix, next number, digits, year in the number; live preview. */
function SeriesCard({ s, canEdit }: { s: InvoiceSettings; canEdit: boolean }) {
  const router = useRouter();
  const [f, setF] = useState({
    prefix: s.series?.prefix ?? "INV-",
    next_no: String(s.series?.next_no ?? ""),
    digits: String(s.series?.digits ?? 6),
    year_in_number: s.series?.year_in_number ?? false,
  });
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = Number(f.next_no);
  const d = Number(f.digits);
  const preview = n >= 1 && d >= 1 && d <= 8 ? formatInvoiceNo({ prefix: f.prefix.trim(), digits: d, year_in_number: f.year_in_number }, n, fyOf(today())) : null;
  const set = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setSaved(false); };

  async function save() {
    setBusy(true);
    setError(undefined);
    const r = await api("/api/invoice-settings/series", { method: "PUT", body: { prefix: f.prefix.trim(), next_no: n, digits: d, year_in_number: f.year_in_number } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setSaved(true);
    router.refresh();
  }

  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">Invoice number</h2>
      {!s.series && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Not set yet: GST bills still go to Zoho (Bills → GST invoices to make). From the moment you save this, every bill made with the GST tick gets the next number here and is your tax invoice.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className={label}>Prefix</span>
          <input className={field} maxLength={10} disabled={!canEdit} value={f.prefix} onChange={(e) => set({ prefix: e.target.value })} /></label>
        <label className="block"><span className={label}>Next number</span>
          <input className={field} inputMode="numeric" disabled={!canEdit} value={f.next_no} placeholder="1852" onChange={(e) => set({ next_no: e.target.value.replace(/\D/g, "").slice(0, 8) })} /></label>
        <label className="block"><span className={label}>Digits</span>
          <select className={field} disabled={!canEdit} value={f.digits} onChange={(e) => set({ digits: e.target.value })}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((x) => <option key={x} value={x}>{x}</option>)}
          </select></label>
        <label className="block"><span className={label}>Year in the number</span>
          <select className={field} disabled={!canEdit} value={f.year_in_number ? "yes" : "no"} onChange={(e) => set({ year_in_number: e.target.value === "yes" })}>
            <option value="no">No</option><option value="yes">Yes (starts at 1 each April)</option>
          </select></label>
      </div>
      <p className="rounded-lg bg-slate-50 px-3 py-2">{s.series ? "Next invoice" : "First invoice"}: <b className="text-lg">{(s.series && !saved ? s.next_invoice : preview) ?? "—"}</b>
        {s.series && preview && preview !== s.next_invoice && !saved ? <span className="block text-sm text-slate-600">After saving: {preview}</span> : null}</p>
      <p className="text-xs text-slate-500">
        Goes up by 1 on every GST bill and is never used twice, not even when a bill is cancelled. It can only be raised, never set below a number already used. At most 16 characters (GST rule).
        {s.series ? ` Set by ${s.series.changed_by}. ${s.invoices_made} invoice${s.invoices_made === 1 ? "" : "s"} made in PlantOps.` : " To continue your Zoho numbers, type the number after Zoho's last invoice (e.g. 1852 after INV-001851)."}
      </p>
      <ErrorText>{error}</ErrorText>
      <Saved show={saved} />
      {canEdit && <Button className="w-full" disabled={busy || !preview} onClick={save}>{busy ? "Saving..." : "Save invoice number"}</Button>}
    </Card>
  );
}

/** Default format + the business name printed at the top. */
function DefaultsCard({ s, canEdit }: { s: InvoiceSettings; canEdit: boolean }) {
  const [f, setF] = useState({ default_format: s.default_format, invoice_name: s.invoice_name ?? "" });
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setError(undefined);
    const r = await api("/api/invoice-settings/defaults", { method: "PUT", body: f });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setSaved(true);
  }
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">Format</h2>
      <div className="grid gap-2">
        {INVOICE_FORMATS.map((x) => (
          <label key={x} className={`flex min-h-12 items-start gap-3 rounded-xl border-2 p-3 ${f.default_format === x ? "border-(--brand) bg-(--brand-soft)" : "border-slate-200"}`}>
            <input type="radio" name="fmt" className={`${tick} mt-0.5`} disabled={!canEdit} checked={f.default_format === x} onChange={() => { setF({ ...f, default_format: x }); setSaved(false); }} />
            <span>
              <b>{FORMAT_LABEL[x]}</b>{f.default_format === x ? <span className="text-sm text-(--brand)"> · default</span> : null}
              <span className="block text-sm text-slate-600">{x === "standard" ? "Like your Zoho INV-001850: CGST / SGST per line, totals box, signature." : "Like the Mina Minerals (Tally) invoice: delivery boxes, HSN tax table, bank details, declaration."}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs text-slate-500">Any invoice can still be printed in the other format from its bill page.</p>
      <label className="block"><span className={label}>Business name on the invoice</span>
        <input className={field} maxLength={120} disabled={!canEdit} value={f.invoice_name} placeholder={s.plant_name ?? ""} onChange={(e) => { setF({ ...f, invoice_name: e.target.value }); setSaved(false); }} />
        <span className="mt-1 block text-xs text-slate-500">Empty = the plant&apos;s name ({s.plant_name}). Address, phone and GSTIN come from PlantOps → Business details.</span></label>
      <ErrorText>{error}</ErrorText>
      <Saved show={saved} />
      {canEdit && <Button className="w-full" disabled={busy} onClick={save}>{busy ? "Saving..." : "Save format"}</Button>}
    </Card>
  );
}

/** One format's own settings (owner 2026-12-08: "configurable template wise"). */
function FormatCard({ format, s, canEdit }: { format: InvoiceFormat; s: InvoiceSettings; canEdit: boolean }) {
  const v = s.formats[format];
  const [f, setF] = useState({
    show_bank: v.show_bank, bank_holder: v.bank_holder ?? "", bank_name: v.bank_name ?? "", bank_account: v.bank_account ?? "", bank_branch_ifsc: v.bank_branch_ifsc ?? "",
    declaration: v.declaration ?? "", jurisdiction: v.jurisdiction ?? "", show_signature: v.show_signature, footer: v.footer ?? "",
  });
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setSaved(false); };
  const text = (k: "bank_holder" | "bank_name" | "bank_account" | "bank_branch_ifsc" | "jurisdiction", l: string, max: number, ph = "") => (
    <label className="block"><span className={label}>{l}</span>
      <input className={field} maxLength={max} disabled={!canEdit} value={f[k]} placeholder={ph} onChange={(e) => set({ [k]: e.target.value })} /></label>
  );
  async function save() {
    setBusy(true);
    setError(undefined);
    const r = await api(`/api/invoice-settings/format/${format}`, { method: "PUT", body: f });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setSaved(true);
  }
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{FORMAT_LABEL[format]} format: what it prints</h2>
      <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className={tick} disabled={!canEdit} checked={f.show_bank} onChange={(e) => set({ show_bank: e.target.checked })} /> Print bank details</label>
      {f.show_bank && (
        <div className="grid gap-3 sm:grid-cols-2">
          {text("bank_holder", "Account holder", 100, s.plant_name ?? "")}
          {text("bank_name", "Bank name", 100, "State Bank of India")}
          {text("bank_account", "Account no.", 40)}
          {text("bank_branch_ifsc", "Branch & IFSC", 120, "Bijepur & SBIN0000000")}
        </div>
      )}
      <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className={tick} disabled={!canEdit} checked={f.show_signature} onChange={(e) => set({ show_signature: e.target.checked })} /> Print the signature picture</label>
      {format === "detailed" && (
        <>
          <label className="block"><span className={label}>Declaration</span>
            <textarea className={`${field} py-2`} rows={3} maxLength={500} disabled={!canEdit} value={f.declaration} onChange={(e) => set({ declaration: e.target.value })} /></label>
          {text("jurisdiction", "Jurisdiction town (prints “SUBJECT TO … JURISDICTION”)", 60, "Bargarh")}
        </>
      )}
      <label className="block"><span className={label}>Line at the bottom</span>
        <input className={field} maxLength={300} disabled={!canEdit} value={f.footer} placeholder={format === "detailed" ? "This is a Computer Generated Invoice" : "Empty = nothing"} onChange={(e) => set({ footer: e.target.value })} /></label>
      {v.changed_by && <p className="text-xs text-slate-500">Last changed by {v.changed_by}.</p>}
      <ErrorText>{error}</ErrorText>
      <Saved show={saved} />
      {canEdit && <Button className="w-full" disabled={busy} onClick={save}>{busy ? "Saving..." : `Save ${FORMAT_LABEL[format]} format`}</Button>}
    </Card>
  );
}

/** The signature picture: upload (owner); the newest one is printed. */
function SignatureCard({ s, canEdit }: { s: InvoiceSettings; canEdit: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    let body: Blob = file;
    let type = file.type || "image/png";
    // a big photo of a signature on paper: shrink it on the phone first (a small PNG keeps its clear background)
    if (file.size > 900 * 1024) {
      try { body = await shrink(file); type = "image/jpeg"; } catch { setBusy(false); return setError("The picture could not be read. Try another one."); }
    }
    const res = await fetch("/api/invoice-settings/signature", { method: "POST", headers: { "content-type": type }, body }).catch(() => null);
    setBusy(false);
    if (input.current) input.current.value = "";
    if (!res) return setError("No connection. Try again.");
    if (res.status === 401) return window.location.reload();
    if (!res.ok) return setError(((await res.json().catch(() => null))?.error as string | undefined) ?? "The picture could not be saved");
    setVersion((x) => x + 1);
    router.refresh();
  }
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">Signature</h2>
      {s.signature || version ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/invoice-settings/signature?v=${version}`} alt="Signature on invoices" className="max-h-28 rounded-lg border border-slate-200 bg-white p-2" />
      ) : (
        <p className="text-sm text-slate-600">No signature yet: invoices print an empty space for a hand signature.</p>
      )}
      {s.signature && <p className="text-xs text-slate-500">Uploaded by {s.signature.by}.</p>}
      <p className="text-xs text-slate-500">A photo or scan of the signature on white paper (PNG, JPG or WebP). Each format can switch it off above.</p>
      <ErrorText>{error}</ErrorText>
      {canEdit && (
        <>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
          <Button className="w-full" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Uploading..." : s.signature ? "Upload a new signature" : "Upload signature"}</Button>
        </>
      )}
    </Card>
  );
}

export function InvoiceSettingsForm({ s, canEdit }: { s: InvoiceSettings; canEdit: boolean }) {
  return (
    <div className="space-y-4">
      {(!s.plant_ready.gstin || !s.plant_ready.address) && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Add your {[!s.plant_ready.gstin && "GSTIN", !s.plant_ready.address && "address"].filter(Boolean).join(" and ")} on PlantOps → Business details: a tax invoice must show them.
        </p>
      )}
      <SeriesCard s={s} canEdit={canEdit} />
      <DefaultsCard s={s} canEdit={canEdit} />
      <SignatureCard s={s} canEdit={canEdit} />
      {INVOICE_FORMATS.map((f) => <FormatCard key={f} format={f} s={s} canEdit={canEdit} />)}
    </div>
  );
}
