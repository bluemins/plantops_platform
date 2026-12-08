// GST tax invoices made in PlantOps (GI1; owner 2026-12-08, docs/GST_INVOICE_PHASE_PLAN.md, migration 0034).
// - The owner sets the number series (G1); a bill saved with the GST tick gets the next number in the same insert (G2),
//   under the plant's bill save lock, so two phones never get the same number. Until a series is set, GST bills work as
//   before (Bills → GST invoices to make → Zoho).
// - Two formats from the owner's samples (G5): Standard (Zoho INV-001850) and Detailed (Tally style), each with its own
//   settings (bank, declaration, jurisdiction, signature on / off, footer; owner: "configurable template wise").
// - One signature image, uploaded by the owner; the newest is used.
// - An invoice of a month the CA has filed can't be cancelled (a credit note instead, GI3).
// Every settings change is a new row (the newest wins) and an audit line; nothing is deleted.
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { fileSha256, newStorageKey, sniffType } from "@plantops/module-kit/storage";
import { GST_STATES } from "@plantops/types";
import {
  DEFAULT_DECLARATION,
  FORMAT_LABEL,
  formatInvoiceNo,
  fyOf,
  INVOICE_FORMATS,
  MAX_INVOICE_NO,
  sameShape,
  type InvoiceFormat,
  type SeriesShape,
} from "@/lib/invoice";
import { requireAccess } from "./access";
import { audit } from "./audit";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, conflict, HttpError } from "./http";
import { kit } from "./kit";
import type { OcUser } from "./session";
import { fileStorage, lockStorage, storageLimitBytes, storageUsedBytes } from "./storage";

const { billSettings, bills, gstFiledMonths, invoiceFormatSettings, invoiceSeries, invoiceSignatures } = schema;

/** A signature image: PNG, JPEG or WebP, at most 1 MB. */
export const MAX_SIGNATURE_BYTES = 1024 * 1024;

export interface FormatSettings {
  show_bank: boolean;
  bank_holder: string | null;
  bank_name: string | null;
  bank_account: string | null;
  bank_branch_ifsc: string | null;
  declaration: string | null;
  jurisdiction: string | null;
  show_signature: boolean;
  footer: string | null;
}

/** What each format prints before the owner changes anything: as the two samples do. */
export const FORMAT_DEFAULTS: Record<InvoiceFormat, FormatSettings> = {
  standard: { show_bank: false, bank_holder: null, bank_name: null, bank_account: null, bank_branch_ifsc: null, declaration: null, jurisdiction: null, show_signature: true, footer: null },
  detailed: { show_bank: true, bank_holder: null, bank_name: null, bank_account: null, bank_branch_ifsc: null, declaration: DEFAULT_DECLARATION, jurisdiction: null, show_signature: true, footer: "This is a Computer Generated Invoice" },
};

type SeriesRow = typeof invoiceSeries.$inferSelect;
const shapeOf = (r: SeriesRow): SeriesShape => ({ prefix: r.prefix, digits: r.digits, year_in_number: r.yearInNumber });
const istDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);

async function newestSeries(tx: OcTx, tenantId: string): Promise<SeriesRow | null> {
  const [r] = await tx
    .select()
    .from(invoiceSeries)
    .where(and(eq(invoiceSeries.tenantId, tenantId), eq(invoiceSeries.kind, "invoice")))
    .orderBy(desc(invoiceSeries.createdAt))
    .limit(1);
  return r ?? null;
}

/** The highest number already given in this shape (in the financial year `fy` when the year is in the number). Cancelled invoices count: a number is never used twice. */
async function highestUsed(tx: OcTx, tenantId: string, shape: SeriesShape, fy: string): Promise<number> {
  const rows = await tx.execute<{ n: number | null }>(sql`
    select max(b.invoice_seq)::int as n
      from order_capture.bills b
      join order_capture.invoice_series s on s.tenant_id = b.tenant_id and s.id = b.invoice_series_id
     where b.tenant_id = ${tenantId} and b.invoice_no is not null
       and s.prefix = ${shape.prefix} and s.digits = ${shape.digits} and s.year_in_number = ${shape.year_in_number}
       and (${!shape.year_in_number} or b.invoice_fy = ${fy})`);
  return rows.rows[0]?.n ?? 0;
}

/**
 * The next invoice number for a bill dated `billDate`, or null when the plant hasn't set a series yet. Call it inside
 * the bill's save transaction, after the plant's bill lock: the number goes into the same insert.
 */
export async function nextInvoiceNo(tx: OcTx, tenantId: string, billDate: string) {
  const s = await newestSeries(tx, tenantId);
  if (!s) return null;
  const shape = shapeOf(s);
  const fy = fyOf(billDate);
  // the owner's "next number" counts in the year it was set; a year-in-number series starts again at 1 in a later year
  const start = shape.year_in_number && fy !== fyOf(istDay(s.createdAt)) ? 1 : s.nextNo;
  const seq = Math.max(start, (await highestUsed(tx, tenantId, shape, fy)) + 1);
  const no = formatInvoiceNo(shape, seq, fy);
  if (no.length > MAX_INVOICE_NO) throw conflict(`The next invoice number ${no} is longer than 16 characters. Ask the owner to shorten the prefix or digits on Rates → GST invoices.`);
  return { no, seriesId: s.id, seq, fy };
}

// ---------- settings ----------

async function readFormats(tx: OcTx, tenantId: string): Promise<Record<InvoiceFormat, FormatSettings & { changed_by: string | null; changed_at: string | null }>> {
  const rows = await tx
    .select()
    .from(invoiceFormatSettings)
    .where(eq(invoiceFormatSettings.tenantId, tenantId))
    .orderBy(desc(invoiceFormatSettings.createdAt));
  const out = {} as Record<InvoiceFormat, FormatSettings & { changed_by: string | null; changed_at: string | null }>;
  for (const f of INVOICE_FORMATS) {
    const r = rows.find((x) => x.format === f);
    out[f] = r
      ? { show_bank: r.showBank, bank_holder: r.bankHolder, bank_name: r.bankName, bank_account: r.bankAccount, bank_branch_ifsc: r.bankBranchIfsc, declaration: r.declaration, jurisdiction: r.jurisdiction, show_signature: r.showSignature, footer: r.footer, changed_by: r.createdByName, changed_at: r.createdAt.toISOString() }
      : { ...FORMAT_DEFAULTS[f], changed_by: null, changed_at: null };
  }
  return out;
}

async function readSignature(tx: OcTx, tenantId: string) {
  const [r] = await tx.select().from(invoiceSignatures).where(eq(invoiceSignatures.tenantId, tenantId)).orderBy(desc(invoiceSignatures.createdAt)).limit(1);
  return r ?? null;
}

async function readDefaults(tx: OcTx, tenantId: string) {
  const [s] = await tx.select({ format: billSettings.invoiceFormat, name: billSettings.invoiceName }).from(billSettings).where(eq(billSettings.tenantId, tenantId));
  return { format: (s?.format ?? "standard") as InvoiceFormat, name: s?.name ?? null };
}

/** Rates → GST invoices (owner; support reads). */
export async function invoiceSettings(user: OcUser) {
  requireAccess(user, "invoice_settings_view");
  const plant = await kit.branding(user.tenantId);
  return withTenant(user.tenantId, async (tx) => {
    const s = await newestSeries(tx, user.tenantId);
    const today = istDay(new Date());
    const next = await nextInvoiceNo(tx, user.tenantId, today);
    const used = await tx.execute<{ n: number }>(sql`select count(*)::int as n from order_capture.bills where tenant_id = ${user.tenantId} and invoice_no is not null`);
    const sig = await readSignature(tx, user.tenantId);
    const defaults = await readDefaults(tx, user.tenantId);
    return {
      series: s ? { prefix: s.prefix, next_no: s.nextNo, digits: s.digits, year_in_number: s.yearInNumber, changed_by: s.createdByName, changed_at: s.createdAt.toISOString() } : null,
      next_invoice: next?.no ?? null,
      invoices_made: used.rows[0]?.n ?? 0,
      default_format: defaults.format,
      invoice_name: defaults.name,
      plant_name: plant?.name ?? null,
      plant_ready: { gstin: !!plant?.gstin, address: !!plant?.address },
      formats: await readFormats(tx, user.tenantId),
      signature: sig ? { id: sig.id, by: sig.createdByName, at: sig.createdAt.toISOString() } : null,
    };
  });
}
export type InvoiceSettings = Awaited<ReturnType<typeof invoiceSettings>>;

const Prefix = z.string().trim().max(10, "Prefix: at most 10 characters").regex(/^[A-Za-z0-9/-]*$/, "Prefix: letters, digits, - and / only");

export const SeriesInput = z.object({
  prefix: Prefix,
  next_no: z.number().int().min(1, "Next number: 1 or more").max(99_999_999),
  digits: z.number().int().min(1).max(8),
  year_in_number: z.boolean(),
});

/** Owner: the invoice number series. The next number can only go up within a shape (never at or below one used). */
export async function saveInvoiceSeries(user: OcUser, raw: z.input<typeof SeriesInput>) {
  requireAccess(user, "invoice_settings");
  const input = SeriesInput.parse(raw);
  return withTenant(user.tenantId, async (tx) => {
    // the same lock as a bill save: no invoice is numbered while the series changes
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.bill'), hashtext(${user.tenantId}))`);
    const shape: SeriesShape = { prefix: input.prefix, digits: input.digits, year_in_number: input.year_in_number };
    const fy = fyOf(istDay(new Date()));
    const sample = formatInvoiceNo(shape, input.next_no, fy);
    if (sample.length > MAX_INVOICE_NO) throw badRequest(`${sample} is ${sample.length} characters; a GST invoice number may have at most 16.`);
    const used = await highestUsed(tx, user.tenantId, shape, fy);
    if (input.next_no <= used)
      throw badRequest(`${formatInvoiceNo(shape, used, fy)} is already used. The next number must be ${used + 1} or more.`);
    const before = await newestSeries(tx, user.tenantId);
    if (before && sameShape(shapeOf(before), shape) && before.nextNo === input.next_no) return { next_invoice: sample, changed: false };
    await tx.insert(invoiceSeries).values({ tenantId: user.tenantId, kind: "invoice", prefix: shape.prefix, digits: shape.digits, yearInNumber: shape.year_in_number, nextNo: input.next_no, createdBy: user.userId, createdByName: user.name });
    await audit(tx, user, "invoice.series", user.tenantId, {
      before: before ? { prefix: before.prefix, next_no: before.nextNo, digits: before.digits, year_in_number: before.yearInNumber } : null,
      after: { ...shape, next_no: input.next_no },
      next_invoice: sample,
    });
    return { next_invoice: sample, changed: true };
  });
}

const Opt = (max: number, label: string) => z.string().trim().max(max, `${label}: at most ${max} characters`).optional();

export const FormatInput = z.object({
  show_bank: z.boolean(),
  bank_holder: Opt(100, "Account holder"),
  bank_name: Opt(100, "Bank name"),
  bank_account: Opt(40, "Account no."),
  bank_branch_ifsc: Opt(120, "Branch & IFSC"),
  declaration: Opt(500, "Declaration"),
  jurisdiction: Opt(60, "Jurisdiction"),
  show_signature: z.boolean(),
  footer: Opt(300, "Footer"),
});

/** Owner: one format's own settings (owner 2026-12-08: "configurable template wise"). */
export async function saveFormatSettings(user: OcUser, format: InvoiceFormat, raw: z.input<typeof FormatInput>) {
  requireAccess(user, "invoice_settings");
  if (!INVOICE_FORMATS.includes(format)) throw badRequest("Unknown format");
  const input = FormatInput.parse(raw);
  const blank = (v: string | undefined) => (v ? v : null);
  const next: FormatSettings = {
    show_bank: input.show_bank,
    bank_holder: blank(input.bank_holder),
    bank_name: blank(input.bank_name),
    bank_account: blank(input.bank_account),
    bank_branch_ifsc: blank(input.bank_branch_ifsc),
    declaration: blank(input.declaration),
    jurisdiction: blank(input.jurisdiction),
    show_signature: input.show_signature,
    footer: blank(input.footer),
  };
  if (next.show_bank && !next.bank_account) throw badRequest("Type the account no., or untick “Print bank details”.");
  return withTenant(user.tenantId, async (tx) => {
    const { changed_by: _b, changed_at: _a, ...before } = (await readFormats(tx, user.tenantId))[format];
    await tx.insert(invoiceFormatSettings).values({
      tenantId: user.tenantId,
      format,
      showBank: next.show_bank,
      bankHolder: next.bank_holder,
      bankName: next.bank_name,
      bankAccount: next.bank_account,
      bankBranchIfsc: next.bank_branch_ifsc,
      declaration: next.declaration,
      jurisdiction: next.jurisdiction,
      showSignature: next.show_signature,
      footer: next.footer,
      createdBy: user.userId,
      createdByName: user.name,
    });
    await audit(tx, user, "invoice.format", user.tenantId, { format: FORMAT_LABEL[format], before, after: next });
    return next;
  });
}

export const DefaultsInput = z.object({
  default_format: z.enum(INVOICE_FORMATS),
  invoice_name: z.string().trim().max(120, "Business name: at most 120 characters"),
});

/** Owner: the plant's default format and the business name printed on invoices (blank = the plant's name). */
export async function saveInvoiceDefaults(user: OcUser, raw: z.input<typeof DefaultsInput>) {
  requireAccess(user, "invoice_settings");
  const input = DefaultsInput.parse(raw);
  return withTenant(user.tenantId, async (tx) => {
    const before = await readDefaults(tx, user.tenantId);
    const values = { invoiceFormat: input.default_format, invoiceName: input.invoice_name || null };
    await tx
      .insert(billSettings)
      .values({ tenantId: user.tenantId, ...values, updatedBy: user.userId, updatedByName: user.name })
      .onConflictDoUpdate({ target: billSettings.tenantId, set: values });
    await audit(tx, user, "invoice.defaults", user.tenantId, { before, after: { format: input.default_format, name: values.invoiceName } });
    return { default_format: input.default_format, invoice_name: values.invoiceName };
  });
}

/** Owner: upload the signature printed on invoices (PNG, JPEG or WebP, ≤ 1 MB). The newest one is used. */
export async function uploadSignature(user: OcUser, data: Buffer) {
  requireAccess(user, "invoice_settings");
  if (!data.length) throw badRequest("The file is empty");
  const type = sniffType(data);
  if (!type || type === "application/pdf") throw new HttpError(415, "The signature must be a photo or picture (PNG, JPG or WebP)");
  if (data.length > MAX_SIGNATURE_BYTES) throw new HttpError(413, "The signature picture can be at most 1 MB");
  const limit = await storageLimitBytes(user.tenantId);
  return withTenant(user.tenantId, async (tx) => {
    if (limit !== null) {
      await lockStorage(tx, user.tenantId);
      if ((await storageUsedBytes(tx, user.tenantId)) + data.length > limit) throw new HttpError(413, "Storage full for your plan – ask PlantOps to extend it");
    }
    const key = newStorageKey(user.tenantId);
    await fileStorage().put(key, data, type);
    const [row] = await tx
      .insert(invoiceSignatures)
      .values({ tenantId: user.tenantId, storageKey: key, contentType: type, sizeBytes: data.length, sha256: fileSha256(data), createdBy: user.userId, createdByName: user.name })
      .returning();
    await audit(tx, user, "invoice.signature", user.tenantId, { size: data.length, type });
    return { id: row!.id };
  });
}

/** The newest signature as a data: address (printed inside the invoice page, so it needs no route of its own). */
export async function signatureDataUri(tenantId: string): Promise<string | null> {
  const sig = await withTenant(tenantId, (tx) => readSignature(tx, tenantId));
  if (!sig) return null;
  try {
    const bytes = await fileStorage().get(sig.storageKey);
    return `data:${sig.contentType};base64,${Buffer.from(bytes).toString("base64")}`;
  } catch {
    return null;
  }
}

/** The signature picture for the settings page (owner, support). */
export async function readSignatureFile(user: OcUser) {
  requireAccess(user, "invoice_settings_view");
  const sig = await withTenant(user.tenantId, (tx) => readSignature(tx, user.tenantId));
  if (!sig) return null;
  return { contentType: sig.contentType, data: await fileStorage().get(sig.storageKey) };
}

// ---------- cancelling ----------

/** Refuses cancelling a tax invoice of a month marked filed (GSTR-1 already went to the government). */
export async function refuseCancelIfFiled(tx: OcTx, tenantId: string, bill: { invoiceNo: string | null; billDate: string }) {
  if (!bill.invoiceNo) return;
  const month = bill.billDate.slice(0, 7);
  const [f] = await tx.select({ id: gstFiledMonths.id }).from(gstFiledMonths).where(and(eq(gstFiledMonths.tenantId, tenantId), eq(gstFiledMonths.month, month)));
  if (f) throw conflict(`Tax invoice ${bill.invoiceNo} is in ${month}, which is marked as filed with GST. It can't be cancelled now; correct it with a credit note.`);
}

// ---------- printing ----------

/** Everything a printed tax invoice needs besides the bill itself: the plant, the format's settings, the signature. */
export async function invoicePrintExtras(user: OcUser, billId: string, format: InvoiceFormat | null) {
  requireAccess(user, "invoice_print");
  const plant = await kit.branding(user.tenantId);
  const data = await withTenant(user.tenantId, async (tx) => {
    const [b] = await tx
      .select({ invoiceNo: bills.invoiceNo, orderId: bills.orderId, customerId: bills.customerId })
      .from(bills)
      .where(and(eq(bills.tenantId, user.tenantId), eq(bills.id, billId)));
    if (!b?.invoiceNo) return null;
    const defaults = await readDefaults(tx, user.tenantId);
    const f = format ?? defaults.format;
    const formats = await readFormats(tx, user.tenantId);
    const order = b.orderId
      ? (await tx.select({ deliveredAt: schema.orders.deliveredAt, place: schema.orders.customerPlace }).from(schema.orders).where(and(eq(schema.orders.tenantId, user.tenantId), eq(schema.orders.id, b.orderId))))[0]
      : undefined;
    const customer = b.customerId
      ? (await tx.select({ place: schema.customers.place }).from(schema.customers).where(and(eq(schema.customers.tenantId, user.tenantId), eq(schema.customers.id, b.customerId))))[0]
      : undefined;
    if (user.isSupport) await tx.insert(schema.supportViews).values({ tenantId: user.tenantId, superAdminId: user.userId, superAdminName: user.name, path: `/bills/${billId}/invoice` });
    return { format: f, settings: formats[f], name: defaults.name, delivered_on: order?.deliveredAt ? istDay(order.deliveredAt) : null, destination: order?.place ?? customer?.place ?? null };
  });
  if (!data) return null;
  const state = plant?.gstin ? plant.gstin.slice(0, 2) : null;
  return {
    ...data,
    signature: data.settings.show_signature ? await signatureDataUri(user.tenantId) : null,
    plant: {
      name: data.name ?? plant?.name ?? "",
      address: plant?.address ?? null,
      city: plant?.city ?? null,
      state: plant?.state ?? null,
      pincode: plant?.pincode ?? null,
      phone: plant?.phone ?? null,
      gstin: plant?.gstin ?? null,
      state_code: state,
      state_name: state ? (GST_STATES[state] ?? null) : null,
    },
  };
}
export type InvoicePrintExtras = NonNullable<Awaited<ReturnType<typeof invoicePrintExtras>>>;
