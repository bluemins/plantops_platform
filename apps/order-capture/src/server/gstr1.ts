// GSTR-1 for the CA (GI4; owner 2026-12-08, docs/GST_INVOICE_PHASE_PLAN.md section 7): one month's PlantOps tax invoices
// as the GSTR-1 tables, the checks, the Excel and JSON files, and "Mark <month> as filed".
// Owner decisions 2026-12-08: only PlantOps invoices (Zoho's own report covers the Zoho ones); bills without the GST tick
// left out but shown; owner + Accounts download, only the owner marks filed, support reads (logged); marking is final.
import { and, asc, eq, gte, inArray, isNull, lt, notInArray, sql } from "drizzle-orm";
import * as XLSX from "xlsx";
import { buildGstr1, gstr1Json, gstr1Sheets, monthName, type Gstr1Invoice } from "@/lib/gstr1";
import { paise, rupees } from "@/lib/ledger";
import { can, requireAccess } from "./access";
import { audit } from "./audit";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, conflict } from "./http";
import { kit } from "./kit";
import type { OcUser } from "./session";

const { billLines, bills, gstFiledMonths } = schema;
const istMonth = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d).slice(0, 7);
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** "2026-12" checked; empty = this month (India time). */
export function pickMonth(m: string | null | undefined, now = new Date()) {
  return m && MONTH.test(m) ? m : istMonth(now);
}
const nextMonth = (m: string) => {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
};

async function readMonth(tx: OcTx, tenantId: string, month: string) {
  const from = `${month}-01`;
  const to = `${nextMonth(month)}-01`;
  const inMonth = and(eq(bills.tenantId, tenantId), gte(bills.billDate, from), lt(bills.billDate, to));
  const rows = await tx
    .select({
      id: bills.id, number: bills.number, invoiceNo: bills.invoiceNo, seq: bills.invoiceSeq, seriesId: bills.invoiceSeriesId, date: bills.billDate,
      total: bills.total, customer: bills.customerName, billTo: bills.billToName, gstin: bills.gstin, place: bills.placeOfSupply,
      inclusive: bills.taxInclusive, cancelledAt: bills.cancelledAt,
    })
    .from(bills)
    .where(and(inMonth, sql`${bills.invoiceNo} is not null`))
    .orderBy(asc(bills.invoiceSeq));
  const lines = rows.length
    ? await tx.select().from(billLines).where(and(eq(billLines.tenantId, tenantId), inArray(billLines.billId, rows.map((r) => r.id)))).orderBy(asc(billLines.lineNo))
    : [];
  const invoices: Gstr1Invoice[] = rows.map((r) => ({
    bill_id: r.id, bill_no: r.number, no: r.invoiceNo!, seq: r.seq, series_id: r.seriesId, date: r.date, value: r.total,
    customer: r.billTo ?? r.customer, gstin: r.gstin, place: r.place, inclusive: !!r.inclusive, cancelled: !!r.cancelledAt,
    lines: lines.filter((l) => l.billId === r.id).map((l) => ({
      item: l.itemName, description: l.description, hsn: l.hsn, quantity: l.quantity, unit: l.unit, rate: l.rate, discount: l.discount,
      tax_percent: l.taxPercent, tax_amount: l.taxAmount, taxable: l.taxable, total: l.lineTotal, free: l.free,
    })),
  }));
  // the month's bills that are not PlantOps tax invoices (shown, not in the file; owner Q1 / Q2): opening balances aren't sales
  const others = await tx
    .select({ needsGst: bills.needsGst, n: sql<number>`count(*)::int`, value: sql<string>`coalesce(sum(${bills.total}), 0)::text` })
    .from(bills)
    .where(and(inMonth, isNull(bills.invoiceNo), isNull(bills.cancelledAt), notInArray(bills.source, ["opening", "jar_month"])))
    .groupBy(bills.needsGst);
  const [filed] = await tx.select().from(gstFiledMonths).where(and(eq(gstFiledMonths.tenantId, tenantId), eq(gstFiledMonths.month, month)));
  const other = (gst: boolean) => {
    const o = others.find((x) => x.needsGst === gst);
    return { count: o?.n ?? 0, value: rupees(paise(o?.value ?? "0")) };
  };
  return { invoices, zoho: other(true), no_gst: other(false), filed: filed ? { at: filed.createdAt.toISOString(), by: filed.createdByName } : null };
}

/** The month page: the tables, totals, checks, filed state. Owner, Accounts, support (logged). */
export async function gstr1Month(user: OcUser, m: string | null | undefined) {
  requireAccess(user, "gstr1_view");
  const month = pickMonth(m);
  const plant = await kit.branding(user.tenantId);
  const gstin = plant?.gstin ?? null;
  const data = await withTenant(user.tenantId, async (tx) => {
    if (user.isSupport) await tx.insert(schema.supportViews).values({ tenantId: user.tenantId, superAdminId: user.userId, superAdminName: user.name, path: `/bills/gstr1?m=${month}` });
    return readMonth(tx, user.tenantId, month);
  });
  const g = buildGstr1(gstin ? gstin.slice(0, 2) : null, data.invoices);
  return {
    month,
    gstin,
    filed: data.filed,
    can_mark: !data.filed && month < istMonth(new Date()) && can(user, "gstr1_file"),
    zoho: data.zoho,
    no_gst: data.no_gst,
    g,
    invoices: data.invoices.map((i) => ({ bill_id: i.bill_id, no: i.no, cancelled: i.cancelled })),
  };
}
export type Gstr1Month = Awaited<ReturnType<typeof gstr1Month>>;

/** The file for the CA: "xlsx" (the offline tool's workbook) or "json" (portal upload). Audited; support logged. */
export async function gstr1File(user: OcUser, m: string | null | undefined, kind: "xlsx" | "json") {
  const d = await gstr1Month(user, m);
  if (!d.gstin) throw badRequest("Add the plant's GSTIN in Business details first: it goes into the file.");
  const name = `GSTR1_${d.gstin}_${d.month.slice(5, 7)}${d.month.slice(0, 4)}`;
  if (!user.isSupport)
    await withTenant(user.tenantId, (tx) => audit(tx, user, "gst.gstr1_download", user.tenantId, { month: d.month, kind, invoices: d.g.count }));
  if (kind === "json") return { name: `${name}.json`, type: "application/json", body: Buffer.from(JSON.stringify(gstr1Json(d.gstin, d.month, d.g), null, 2)) };
  const wb = XLSX.utils.book_new();
  for (const s of gstr1Sheets(d.g)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows), s.name);
  const body = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return { name: `${name}.xlsx`, type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", body };
}

/** Owner only, final (owner Q4): after the CA has filed. A month not over yet is refused; the confirm word is the month's name. */
export async function markMonthFiled(user: OcUser, input: { month: string; confirm: string }) {
  requireAccess(user, "gstr1_file");
  if (!MONTH.test(input.month)) throw badRequest("Pick a month.");
  if (input.month >= istMonth(new Date())) throw badRequest(`${monthName(input.month)} isn't over yet.`);
  const word = monthName(input.month).split(" ")[0]!;
  if (input.confirm.trim().toLowerCase() !== word.toLowerCase()) throw badRequest(`Type ${word} to confirm.`);
  return withTenant(user.tenantId, async (tx) => {
    const [had] = await tx.select({ id: gstFiledMonths.id }).from(gstFiledMonths).where(and(eq(gstFiledMonths.tenantId, user.tenantId), eq(gstFiledMonths.month, input.month)));
    if (had) throw conflict(`${monthName(input.month)} is already marked filed.`);
    await tx.insert(gstFiledMonths).values({ tenantId: user.tenantId, month: input.month, createdBy: user.userId, createdByName: user.name });
    await audit(tx, user, "gst.filed", user.tenantId, { month: input.month });
    return { month: input.month, filed: true };
  });
}
