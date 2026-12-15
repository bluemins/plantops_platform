// GST tax invoice rules (GI1, docs/GST_INVOICE_PHASE_PLAN.md): the invoice number's shape, the financial year and the
// amount in words. Pure functions, used by the server (numbering on save) and the printed invoice.
import { paise, rupees } from "./ledger";

export const INVOICE_FORMATS = ["standard", "detailed"] as const;
export type InvoiceFormat = (typeof INVOICE_FORMATS)[number];
export const FORMAT_LABEL: Record<InvoiceFormat, string> = { standard: "Standard", detailed: "Detailed" };

/** GST rule: an invoice number is at most 16 characters. */
export const MAX_INVOICE_NO = 16;

/** The Indian financial year (April–March) of a YYYY-MM-DD date, e.g. 2026-12-08 → "2026-27". */
export function fyOf(day: string): string {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export interface SeriesShape {
  prefix: string;
  digits: number;
  year_in_number: boolean;
}

/** The printed number: prefix + ("26-27/" when the year is in it) + the number padded to `digits`. */
export function formatInvoiceNo(s: SeriesShape, n: number, fy: string): string {
  return `${s.prefix}${s.year_in_number ? `${fy.slice(2)}/` : ""}${String(n).padStart(s.digits, "0")}`;
}

/** Two settings rows give numbers in the same run when prefix, digits and the year choice are the same. */
export const sameShape = (a: SeriesShape, b: SeriesShape) => a.prefix === b.prefix && a.digits === b.digits && a.year_in_number === b.year_in_number;

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function below100(n: number, hyphen: boolean): string {
  if (n < 20) return ONES[n]!;
  const t = TENS[Math.floor(n / 10)]!;
  return n % 10 ? `${t}${hyphen ? "-" : " "}${ONES[n % 10]}` : t;
}

function below1000(n: number, hyphen: boolean): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", r ? below100(r, hyphen) : ""].filter(Boolean).join(" ");
}

/** A whole number in Indian words (crore, lakh, thousand): 2454400 → "Twenty-Four Lakh Fifty-Four Thousand Four Hundred". */
export function numberInWords(n: number, hyphen = true): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${crore >= 1000 ? numberInWords(crore, hyphen) : below1000(crore, hyphen)} Crore`);
  if (lakh) parts.push(`${below100(lakh, hyphen)} Lakh`);
  if (thousand) parts.push(`${below100(thousand, hyphen)} Thousand`);
  if (rest) parts.push(below1000(rest, hyphen));
  return parts.join(" ");
}

/**
 * Rupees in words, as each sample prints them: Standard (Zoho) "Indian Rupee Nine Hundred Forty-Five Only", Detailed
 * (Tally) "INR Twenty Four Thousand Five Hundred Forty Four Only". Paise, when there are any: "… and Fifty Paise Only".
 */
export function rupeesInWords(amount: string, style: InvoiceFormat): string {
  const [r, p = "0"] = amount.replace(/^-/, "").split(".");
  const rupees = Number(r);
  const paise = Number(p.padEnd(2, "0").slice(0, 2));
  const hyphen = style === "standard";
  const head = style === "standard" ? "Indian Rupee" : "INR";
  return `${head} ${numberInWords(rupees, hyphen)}${paise ? ` and ${below100(paise, hyphen)} ${style === "standard" ? "Paise" : "paise"}` : ""} Only`;
}

/** The Tally sample's declaration, offered as the Detailed format's default. */
export const DEFAULT_DECLARATION = "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.";

/** Copies printed at the top right. */
export const INVOICE_COPIES = { original: "ORIGINAL FOR RECIPIENT", duplicate: "DUPLICATE FOR TRANSPORTER", triplicate: "TRIPLICATE FOR SUPPLIER" } as const;
export type InvoiceCopy = keyof typeof INVOICE_COPIES;

// ---------- the printed lines and totals ----------


const roundDiv = (n: bigint, d: bigint) => (2n * n + d) / (2n * d);

export interface InvoiceLineIn {
  item: string;
  description: string | null;
  hsn: string | null;
  quantity: string;
  unit: string | null;
  rate: string;
  /** the line's own discount (₹) */
  discount: string;
  tax_percent: string | null;
  tax_amount: string;
  /** before GST, after the bill's discount share */
  taxable: string | null;
  /** the line after its own discount (incl. GST when the rates include it) */
  total: string;
  free: boolean;
}

export interface InvoiceRow {
  item: string;
  description: string | null;
  hsn: string;
  quantity: string;
  unit: string;
  /** the rate printed: as charged when GST is added on top; without GST when the rates include it */
  rate: string;
  /** the line's own discount in % of the line (Detailed's Disc. % column); null = none */
  discount_pct: string | null;
  pct: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
}

export interface HsnRow {
  hsn: string;
  pct: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  tax: string;
}

const pctText = (p: string | null) => `${Number(p ?? 0)}`;

/**
 * The invoice's lines with CGST / SGST (same state) or IGST split the way Make bill worked them out (billAmounts in
 * src/lib/ledger.ts: inclusive CGST = taxable × rate ÷ 2 rounded, SGST = the rest; on top = half each), plus the HSN
 * summary and the totals by rate ("CGST2.5 (2.5%)").
 */
export function invoiceRows(lines: InvoiceLineIn[], o: { inclusive: boolean; intra: boolean }) {
  const rows: InvoiceRow[] = lines.map((l) => {
    const r = BigInt(Math.round(Number(l.tax_percent ?? 0) * 100)); // 5% = 500
    const taxable = paise(l.taxable ?? l.total);
    const tax = paise(l.tax_amount);
    let cgst = 0n;
    let sgst = 0n;
    let igst = 0n;
    if (!o.intra) igst = tax;
    else {
      cgst = o.inclusive ? roundDiv(taxable * r, 20000n) : tax / 2n;
      sgst = tax - cgst;
    }
    const rate = paise(l.rate);
    const gross = paise(l.total) + paise(l.discount);
    return {
      item: l.item,
      description: l.description,
      hsn: l.hsn ?? "",
      quantity: l.quantity,
      unit: l.unit ?? "",
      rate: rupees(o.inclusive ? roundDiv(rate * 10000n, 10000n + r) : rate),
      discount_pct: !l.free && paise(l.discount) > 0n && gross > 0n ? `${Number(((Number(paise(l.discount)) * 100) / Number(gross)).toFixed(2))}` : null,
      pct: pctText(l.tax_percent),
      taxable: rupees(taxable),
      cgst: rupees(cgst),
      sgst: rupees(sgst),
      igst: rupees(igst),
    };
  });

  const hsn = new Map<string, { hsn: string; pct: string; taxable: bigint; cgst: bigint; sgst: bigint; igst: bigint }>();
  for (const x of rows) {
    const k = `${x.hsn}|${x.pct}`;
    const h = hsn.get(k) ?? { hsn: x.hsn, pct: x.pct, taxable: 0n, cgst: 0n, sgst: 0n, igst: 0n };
    h.taxable += paise(x.taxable);
    h.cgst += paise(x.cgst);
    h.sgst += paise(x.sgst);
    h.igst += paise(x.igst);
    hsn.set(k, h);
  }
  const hsnRows: HsnRow[] = [...hsn.values()].map((h) => ({ hsn: h.hsn, pct: h.pct, taxable: rupees(h.taxable), cgst: rupees(h.cgst), sgst: rupees(h.sgst), igst: rupees(h.igst), tax: rupees(h.cgst + h.sgst + h.igst) }));

  const byRate = new Map<string, { pct: string; cgst: bigint; sgst: bigint; igst: bigint }>();
  for (const x of rows) {
    const t = byRate.get(x.pct) ?? { pct: x.pct, cgst: 0n, sgst: 0n, igst: 0n };
    t.cgst += paise(x.cgst);
    t.sgst += paise(x.sgst);
    t.igst += paise(x.igst);
    byRate.set(x.pct, t);
  }
  const sum = (f: (x: InvoiceRow) => string) => rupees(rows.reduce((a, x) => a + paise(f(x)), 0n));
  return {
    rows,
    hsn: hsnRows,
    /** one line per rate and kind, e.g. { label: "CGST2.5 (2.5%)", amount: "22.50" } */
    taxes: [...byRate.values()].flatMap((t) => {
      const half = `${Number(t.pct) / 2}`;
      return o.intra
        ? [{ label: `CGST${half} (${half}%)`, amount: rupees(t.cgst) }, { label: `SGST${half} (${half}%)`, amount: rupees(t.sgst) }]
        : [{ label: `IGST${t.pct} (${t.pct}%)`, amount: rupees(t.igst) }];
    }),
    taxable: sum((x) => x.taxable),
    cgst: sum((x) => x.cgst),
    sgst: sum((x) => x.sgst),
    igst: sum((x) => x.igst),
  };
}
