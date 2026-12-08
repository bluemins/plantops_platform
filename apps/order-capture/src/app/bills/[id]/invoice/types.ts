import type { invoiceRows } from "@/lib/invoice";
import type { FormatSettings, InvoicePrintExtras } from "@/server/invoice";

/** What both printed formats get (page.tsx builds it from the bill + the plant's invoice settings). */
export interface InvoiceProps {
  inv: {
    no: string;
    date: string;
    due: string | null;
    terms: string | null;
    place: string;
    place_name: string;
    place_code: string;
    bill_to: string;
    bill_to_address: string | null;
    gstin: string | null;
    order: string | null;
    reference_no: string | null;
    vehicle: string | null;
    notes: string | null;
    sub_total: string;
    discount: string;
    adjustment: string;
    total: string;
    due_now: string;
    inclusive: boolean;
    cancelled: boolean;
  };
  t: ReturnType<typeof invoiceRows>;
  lines: { free: boolean }[];
  plant: InvoicePrintExtras["plant"];
  settings: FormatSettings;
  signature: string | null;
  words: string;
  copy: string;
  intra: boolean;
}

/** 1234567.5 → "12,34,567.50" (Indian grouping, 2 decimals, no ₹). */
export const amt = (v: string) => Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 2026-12-08 → "08/12/2026" (Zoho) */
export const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
/** 2026-12-08 → "8-Dec-26" (Tally) */
export const tallyDay = (d: string) => {
  const m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(d.slice(5, 7)) - 1];
  return `${Number(d.slice(8, 10))}-${m}-${d.slice(2, 4)}`;
};
export const qty = (q: string) => Number(q).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
export const plantLines = (p: InvoiceProps["plant"]) => [p.address, [p.city, p.state, p.pincode].filter(Boolean).join(" ")].filter((x): x is string => !!x && !!x.trim());
