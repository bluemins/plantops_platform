// GSTR-1 for the CA (GI4; owner 2026-12-08, docs/GST_INVOICE_PHASE_PLAN.md section 7). Pure rules, no database:
// one month's PlantOps tax invoices → the GSTR-1 tables (B2B 4A, B2CL 5, B2CS 7, HSN 12 split B2B / B2C, documents 13),
// the checks shown before downloading, the portal / offline-tool JSON and the offline tool's Excel sheets.
// - B2B: the customer has a GSTIN; invoice-wise, one item per rate.
// - B2CL: no GSTIN, another state, invoice value over ₹1 lakh (from Aug 2024); invoice-wise.
// - B2CS: every other invoice without a GSTIN; one row per supply type + place of supply + rate.
// - HSN: one row per HSN + rate + unit, B2B and B2C apart (since May 2025).
// - Cancelled invoices are left out of every table but counted in "Documents issued".
// GSTN publishes no official JSON schema: the layout follows the offline tool; the CA imports it there first.
import { GST_STATES, gstinProblem } from "@plantops/types";
import { invoiceRows, type InvoiceLineIn } from "./invoice";
import { paise, rupees } from "./ledger";

/** B2C invoices to another state above this (₹1 lakh, in paise) go invoice-wise into B2CL. */
export const B2CL_LIMIT = 1_00_000_00n;

export interface Gstr1Invoice {
  bill_id: string;
  bill_no: string;
  no: string;
  seq: number | null;
  series_id: string | null;
  /** YYYY-MM-DD */
  date: string;
  value: string;
  customer: string;
  gstin: string | null;
  /** two-digit state code */
  place: string | null;
  inclusive: boolean;
  cancelled: boolean;
  lines: InvoiceLineIn[];
}

export interface Gstr1Item { rt: number; txval: bigint; iamt: bigint; camt: bigint; samt: bigint }
export interface B2bRow { ctin: string; name: string; no: string; date: string; value: string; place: string; items: Gstr1Item[]; bill_id: string }
export interface B2clRow { no: string; date: string; value: string; place: string; items: Gstr1Item[]; bill_id: string }
export interface B2csRow { intra: boolean; place: string; rt: number; txval: bigint; iamt: bigint; camt: bigint; samt: bigint }
export interface HsnRow { hsn: string; desc: string; uqc: string; qty: number; rt: number; txval: bigint; iamt: bigint; camt: bigint; samt: bigint }
export interface DocRow { from: string; to: string; total: number; cancelled: number }
export interface Gstr1Check { kind: "gstin" | "hsn" | "place" | "gap"; text: string; bill_id?: string }

/** The unit as GST's UQC list has it (shown on the page so the CA can see it). */
export const UQC: Record<string, string> = { BOX: "BOX-BOX", BTL: "BTL-BOTTLES", PCS: "PCS-PIECES", LTR: "LTR-LITRES", NOS: "NOS-NUMBERS" };
export function uqcOf(unit: string | null): keyof typeof UQC {
  const u = (unit ?? "").trim().toLowerCase();
  if (/^box(es)?$/.test(u)) return "BOX";
  if (/^bottles?$|^btl$/.test(u)) return "BTL";
  if (/^(pcs|pc|piece|pieces)$/.test(u)) return "PCS";
  if (/^(l|ltr|litre|litres|liter|liters)$/.test(u)) return "LTR";
  return "NOS";
}

/** Zoho writes HSN 2201 as "002201"; GST wants 4, 6 or 8 digits and no chapter starts with 00. */
export function cleanHsn(h: string | null): string {
  const s = (h ?? "").replace(/\s+/g, "");
  return /^00\d{4,8}$/.test(s) ? s.slice(2) : s;
}
export const hsnOk = (h: string) => /^(\d{4}|\d{6}|\d{8})$/.test(h);

const stateLabel = (code: string) => `${code}-${GST_STATES[code] ?? ""}`;
const rateOf = (pct: string) => Number(pct);
/** the GST offline tool's text rules: no special characters, at most 30 */
const plainText = (s: string, n = 30) => s.replace(/[^A-Za-z0-9 .,()/-]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

function itemsOf(inv: Gstr1Invoice, intra: boolean) {
  const t = invoiceRows(inv.lines, { inclusive: inv.inclusive, intra });
  const byRate = new Map<number, Gstr1Item>();
  t.rows.forEach((r) => {
    const rt = rateOf(r.pct);
    const it = byRate.get(rt) ?? { rt, txval: 0n, iamt: 0n, camt: 0n, samt: 0n };
    it.txval += paise(r.taxable);
    it.iamt += paise(r.igst);
    it.camt += paise(r.cgst);
    it.samt += paise(r.sgst);
    byRate.set(rt, it);
  });
  return { rows: t.rows, items: [...byRate.values()].sort((a, b) => a.rt - b.rt) };
}

/** One month's GSTR-1 from the plant's state code and its tax invoices (cancelled ones included, for table 13). */
export function buildGstr1(plantState: string | null, invoices: Gstr1Invoice[]) {
  const b2b: B2bRow[] = [];
  const b2cl: B2clRow[] = [];
  const b2cs = new Map<string, B2csRow>();
  const hsn = { b2b: new Map<string, HsnRow>(), b2c: new Map<string, HsnRow>() };
  const checks: Gstr1Check[] = [];
  const totals = { taxable: 0n, cgst: 0n, sgst: 0n, igst: 0n, value: 0n };

  for (const inv of invoices) {
    if (inv.cancelled) continue;
    const place = inv.place ?? (inv.gstin ? inv.gstin.slice(0, 2) : plantState) ?? "";
    if (!inv.place) checks.push({ kind: "place", text: `${inv.no}: no place of supply on the bill`, bill_id: inv.bill_id });
    const intra = !!plantState && place === plantState;
    const { rows, items } = itemsOf(inv, intra);
    totals.value += paise(inv.value);
    for (const it of items) {
      totals.taxable += it.txval;
      totals.cgst += it.camt;
      totals.sgst += it.samt;
      totals.igst += it.iamt;
    }
    const gstin = inv.gstin?.trim() || null;
    if (gstin) {
      const p = gstinProblem(gstin);
      if (p) checks.push({ kind: "gstin", text: `${inv.no} (${inv.customer}): GSTIN ${gstin}: ${p.replace(/^GSTIN: /, "")}`, bill_id: inv.bill_id });
      b2b.push({ ctin: gstin, name: inv.customer, no: inv.no, date: inv.date, value: inv.value, place, items, bill_id: inv.bill_id });
    } else if (!intra && paise(inv.value) > B2CL_LIMIT) {
      b2cl.push({ no: inv.no, date: inv.date, value: inv.value, place, items, bill_id: inv.bill_id });
    } else {
      for (const it of items) {
        const k = `${intra}|${place}|${it.rt}`;
        const r = b2cs.get(k) ?? { intra, place, rt: it.rt, txval: 0n, iamt: 0n, camt: 0n, samt: 0n };
        r.txval += it.txval;
        r.iamt += it.iamt;
        r.camt += it.camt;
        r.samt += it.samt;
        b2cs.set(k, r);
      }
    }
    const into = gstin ? hsn.b2b : hsn.b2c;
    rows.forEach((r, i) => {
      const code = cleanHsn(r.hsn);
      if (!hsnOk(code)) checks.push({ kind: "hsn", text: `${inv.no}: ${r.item} has ${code ? `HSN "${code}" (needs 4, 6 or 8 digits)` : "no HSN"}`, bill_id: inv.bill_id });
      const uqc = uqcOf(inv.lines[i]?.unit ?? null);
      const rt = rateOf(r.pct);
      const k = `${code}|${rt}|${uqc}`;
      const h = into.get(k) ?? { hsn: code, desc: plainText(r.item), uqc, qty: 0, rt, txval: 0n, iamt: 0n, camt: 0n, samt: 0n };
      h.qty += Number(r.quantity);
      h.txval += paise(r.taxable);
      h.iamt += paise(r.igst);
      h.camt += paise(r.cgst);
      h.samt += paise(r.sgst);
      into.set(k, h);
    });
  }

  // table 13 and gaps, per number series
  const docs: DocRow[] = [];
  const bySeries = new Map<string, Gstr1Invoice[]>();
  for (const inv of invoices) {
    const k = inv.series_id ?? "";
    bySeries.set(k, [...(bySeries.get(k) ?? []), inv]);
  }
  for (const list of bySeries.values()) {
    const sorted = [...list].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    docs.push({ from: sorted[0]!.no, to: sorted[sorted.length - 1]!.no, total: sorted.length, cancelled: sorted.filter((x) => x.cancelled).length });
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1]!.seq;
      const b = sorted[i]!.seq;
      if (a != null && b != null && b - a > 1) checks.push({ kind: "gap", text: `No invoice between ${sorted[i - 1]!.no} and ${sorted[i]!.no} (${b - a - 1} number${b - a - 1 === 1 ? "" : "s"} unused)` });
    }
  }

  const byNo = (a: { no: string }, b: { no: string }) => a.no.localeCompare(b.no, "en", { numeric: true });
  const hsnList = (m: Map<string, HsnRow>) => [...m.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rt - b.rt);
  return {
    b2b: b2b.sort(byNo),
    b2cl: b2cl.sort(byNo),
    b2cs: [...b2cs.values()].sort((a, b) => a.place.localeCompare(b.place) || a.rt - b.rt),
    hsn_b2b: hsnList(hsn.b2b),
    hsn_b2c: hsnList(hsn.b2c),
    docs,
    checks,
    totals,
    count: invoices.filter((x) => !x.cancelled).length,
    cancelled: invoices.filter((x) => x.cancelled).length,
  };
}
export type Gstr1 = ReturnType<typeof buildGstr1>;

const num = (p: bigint) => Number(rupees(p));
const sumItems = (items: Gstr1Item[], f: (i: Gstr1Item) => bigint) => items.reduce((a, i) => a + f(i), 0n);
/** dd-mm-yyyy (portal JSON) */
const dmy = (d: string) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** dd-Mmm-yyyy (offline tool Excel) */
const dMy = (d: string) => `${d.slice(8, 10)}-${MONTHS[Number(d.slice(5, 7)) - 1]}-${d.slice(0, 4)}`;

/** The return as the GST portal / offline tool reads it. `month` = YYYY-MM. */
export function gstr1Json(gstin: string, month: string, g: Gstr1) {
  const itm = (i: Gstr1Item, inter: boolean) => ({
    num: Math.round(i.rt * 100) + 1,
    itm_det: inter ? { txval: num(i.txval), rt: i.rt, iamt: num(i.iamt), csamt: 0 } : { txval: num(i.txval), rt: i.rt, camt: num(i.camt), samt: num(i.samt), csamt: 0 },
  });
  const ctins = new Map<string, B2bRow[]>();
  for (const r of g.b2b) ctins.set(r.ctin, [...(ctins.get(r.ctin) ?? []), r]);
  const places = new Map<string, B2clRow[]>();
  for (const r of g.b2cl) places.set(r.place, [...(places.get(r.place) ?? []), r]);
  const hsnJson = (rows: HsnRow[]) =>
    rows.map((h, i) => ({ num: i + 1, hsn_sc: h.hsn, desc: h.desc, uqc: h.uqc, qty: Number(h.qty.toFixed(2)), rt: h.rt, txval: num(h.txval), iamt: num(h.iamt), camt: num(h.camt), samt: num(h.samt), csamt: 0 }));
  const out: Record<string, unknown> = { gstin, fp: `${month.slice(5, 7)}${month.slice(0, 4)}`, version: "GST3.2.4", hash: "hash" };
  if (g.b2b.length)
    out.b2b = [...ctins].map(([ctin, list]) => ({
      ctin,
      inv: list.map((r) => {
        const inter = sumItems(r.items, (i) => i.iamt) > 0n;
        return { inum: r.no, idt: dmy(r.date), val: Number(r.value), pos: r.place, rchrg: "N", inv_typ: "R", itms: r.items.map((i) => itm(i, inter)) };
      }),
    }));
  if (g.b2cl.length) out.b2cl = [...places].map(([pos, list]) => ({ pos, inv: list.map((r) => ({ inum: r.no, idt: dmy(r.date), val: Number(r.value), itms: r.items.map((i) => itm(i, true)) })) }));
  if (g.b2cs.length)
    out.b2cs = g.b2cs.map((r) => ({ sply_ty: r.intra ? "INTRA" : "INTER", pos: r.place, typ: "OE", txval: num(r.txval), rt: r.rt, ...(r.intra ? { camt: num(r.camt), samt: num(r.samt) } : { iamt: num(r.iamt) }), csamt: 0 }));
  const hsn: Record<string, unknown> = {};
  if (g.hsn_b2b.length) hsn.hsn_b2b = hsnJson(g.hsn_b2b);
  if (g.hsn_b2c.length) hsn.hsn_b2c = hsnJson(g.hsn_b2c);
  if (Object.keys(hsn).length) out.hsn = hsn;
  if (g.docs.length)
    out.doc_issue = { doc_det: [{ doc_num: 1, doc_typ: "Invoices for outward supply", docs: g.docs.map((d, i) => ({ num: i + 1, from: d.from, to: d.to, totnum: d.total, cancel: d.cancelled, net_issue: d.total - d.cancelled })) }] };
  return out;
}

type Cell = string | number;
/** The offline tool's workbook: sheet name → rows (summary title, then the headings on row 4, then the data). */
export function gstr1Sheets(g: Gstr1): { name: string; rows: Cell[][] }[] {
  const sheet = (name: string, title: string, head: string[], data: Cell[][]) => ({ name, rows: [[title], [], [], head, ...data] });
  const hsnRows = (rows: HsnRow[]) =>
    rows.map((h) => [h.hsn, h.desc, UQC[h.uqc]!, Number(h.qty.toFixed(2)), num(h.txval + h.iamt + h.camt + h.samt), h.rt, num(h.txval), num(h.iamt), num(h.camt), num(h.samt), 0]);
  const HSN_HEAD = ["HSN", "Description", "UQC", "Total Quantity", "Total Value", "Rate", "Taxable Value", "Integrated Tax Amount", "Central Tax Amount", "State/UT Tax Amount", "Cess Amount"];
  return [
    sheet("b2b, sez, de", "Summary For B2B, SEZ, DE (4A, 4B, 6B, 6C)",
      ["GSTIN/UIN of Recipient", "Receiver Name", "Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Reverse Charge", "Applicable % of Tax Rate", "Invoice Type", "E-Commerce GSTIN", "Rate", "Taxable Value", "Cess Amount"],
      g.b2b.flatMap((r) => r.items.map((i) => [r.ctin, r.name, r.no, dMy(r.date), Number(r.value), stateLabel(r.place), "N", "", "Regular B2B", "", i.rt, num(i.txval), 0]))),
    sheet("b2cl", "Summary For B2CL(5)",
      ["Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount", "E-Commerce GSTIN"],
      g.b2cl.flatMap((r) => r.items.map((i) => [r.no, dMy(r.date), Number(r.value), stateLabel(r.place), "", i.rt, num(i.txval), 0, ""]))),
    sheet("b2cs", "Summary For B2CS(7)",
      ["Type", "Place Of Supply", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount", "E-Commerce GSTIN"],
      g.b2cs.map((r) => ["OE", stateLabel(r.place), "", r.rt, num(r.txval), 0, ""])),
    sheet("cdnr", "Summary For CDNR(9B)",
      ["GSTIN/UIN of Recipient", "Receiver Name", "Note Number", "Note Date", "Note Type", "Place Of Supply", "Reverse Charge", "Note Supply Type", "Note Value", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount"], []),
    sheet("cdnur", "Summary For CDNUR(9B)",
      ["UR Type", "Note Number", "Note Date", "Note Type", "Place Of Supply", "Note Value", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount"], []),
    sheet("hsn(b2b)", "Summary For HSN(12) - B2B", HSN_HEAD, hsnRows(g.hsn_b2b)),
    sheet("hsn(b2c)", "Summary For HSN(12) - B2C", HSN_HEAD, hsnRows(g.hsn_b2c)),
    sheet("docs", "Summary of documents issued during the tax period (13)",
      ["Nature of Document", "Sr. No. From", "Sr. No. To", "Total Number", "Cancelled"],
      g.docs.map((d) => ["Invoices for outward supply", d.from, d.to, d.total, d.cancelled])),
  ];
}

/** "2026-12" → "December 2026" */
export const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
/** GSTR-1 is due on the 11th of the next month. */
export function dueDay(m: string) {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  const ny = mo === 12 ? y + 1 : y;
  const nm = mo === 12 ? 1 : mo + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-11`;
}
