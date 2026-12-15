import { notFound, redirect } from "next/navigation";
import { GST_STATES } from "@plantops/types";
import { FORMAT_LABEL, INVOICE_COPIES, INVOICE_FORMATS, invoiceRows, rupeesInWords, type InvoiceCopy, type InvoiceFormat } from "@/lib/invoice";
import { TERMS_LABEL, type BillTerms } from "@/lib/ledger";
import { can } from "@/server/access";
import { invoicePrintExtras } from "@/server/invoice";
import { billDetail } from "@/server/ledger";
import { orNotFound } from "@/server/pages";
import { requirePageUser } from "@/server/session";
import { BackLink } from "../../../parts";
import { PrintButton } from "../../../ledger-forms";
import { DetailedInvoice } from "./detailed";
import { StandardInvoice } from "./standard";

type Params = Promise<{ id: string }>;
type Search = Promise<{ f?: string; copy?: string }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The GST tax invoice of a bill (GI1): print or save as PDF in the Standard or Detailed format (owner's two samples). */
export default async function InvoicePage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { id } = await params;
  const q = await searchParams;
  if (!UUID.test(id)) notFound();
  const user = await requirePageUser(`/bills/${id}/invoice`);
  if (!can(user, "invoice_print")) redirect("/");
  const wanted = (INVOICE_FORMATS as readonly string[]).includes(q.f ?? "") ? (q.f as InvoiceFormat) : null;
  const copy: InvoiceCopy = q.copy && q.copy in INVOICE_COPIES ? (q.copy as InvoiceCopy) : "original";
  const [b, x] = await Promise.all([orNotFound(billDetail(user, id)), invoicePrintExtras(user, id, wanted)]);
  if (!x || !b.invoice_no || !b.gst) notFound();

  const intra = !!x.plant.state_code && b.gst.place === x.plant.state_code;
  const t = invoiceRows(b.lines, { inclusive: !!b.gst.inclusive, intra });
  const inv = {
    no: b.invoice_no,
    date: b.bill_date,
    due: b.due_date,
    terms: b.terms ? TERMS_LABEL[b.terms as BillTerms] : null,
    place: b.gst.place ? `${GST_STATES[b.gst.place] ?? ""} (${b.gst.place})` : "",
    place_name: b.gst.place ? (GST_STATES[b.gst.place] ?? "") : "",
    place_code: b.gst.place ?? "",
    bill_to: b.gst.bill_to_name ?? b.customer_name,
    bill_to_address: b.gst.bill_to_address,
    gstin: b.gst.gstin,
    order: b.order?.ref ?? null,
    reference_no: b.reference_no,
    vehicle: b.vehicle,
    notes: b.notes,
    sub_total: b.sub_total,
    discount: b.discount,
    adjustment: b.adjustment,
    total: b.total,
    due_now: b.due,
    inclusive: !!b.gst.inclusive,
    cancelled: !!b.cancelled,
  };
  const words = rupeesInWords(b.total, x.format);
  const self = (f: InvoiceFormat, c: InvoiceCopy) => `/bills/${id}/invoice?f=${f}&copy=${c}`;
  const chip = (on: boolean) => `min-h-10 rounded-full border px-3 py-2 text-sm ${on ? "border-(--brand) bg-(--brand-soft) font-semibold" : "border-slate-300 bg-white"}`;

  return (
    <div className="space-y-4">
      <style>{`@media print { @page { size: A4; margin: 10mm } main { padding: 0 !important; max-width: none !important } }`}</style>
      <div className="space-y-3 print:hidden">
        <BackLink href={`/bills/${id}`}>← Bill {b.number}</BackLink>
        <h1 className="text-2xl font-bold">Tax invoice {b.invoice_no}</h1>
        <div className="flex flex-wrap gap-2" aria-label="Format">
          {INVOICE_FORMATS.map((f) => <a key={f} href={self(f, copy)} className={chip(f === x.format)}>{FORMAT_LABEL[f]}</a>)}
        </div>
        {x.format === "standard" && <div className="flex flex-wrap gap-2" aria-label="Copy">
          {(Object.keys(INVOICE_COPIES) as InvoiceCopy[]).map((c) => <a key={c} href={self(x.format, c)} className={chip(c === copy)}>{c[0]!.toUpperCase() + c.slice(1)}</a>)}
        </div>}
        <PrintButton />
        <p className="text-xs text-slate-500">Print, or choose “Save as PDF” in the print window to send it.</p>
      </div>
      <div className="overflow-x-auto print:overflow-visible">
        <div className="mx-auto min-w-[680px] bg-white text-black print:min-w-0">
          {x.format === "standard"
            ? <StandardInvoice inv={inv} t={t} lines={b.lines} plant={x.plant} settings={x.settings} signature={x.signature} words={words} copy={INVOICE_COPIES[copy]} intra={intra} />
            : <DetailedInvoice inv={inv} t={t} lines={b.lines} plant={x.plant} settings={x.settings} signature={x.signature} words={words} taxWords={rupeesInWords(b.tax_total, "detailed")} copy={INVOICE_COPIES[copy]} intra={intra} delivered={x.delivered_on} destination={x.destination} />}
        </div>
      </div>
    </div>
  );
}
