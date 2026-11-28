// Books F3 (docs/FINANCIALS_PHASE_PLAN.md "F2 + F3 in detail"; migration 0031): the plant's bank accounts (last 4 digits
// only) and the balance the owner types from each statement: the opening one on the day before the books start, then
// each month end (F3-b). A correction is a new row for the same day with a reason; the latest row wins. Statement copies
// like bill copies. No statement lines are stored (F8, asked first). Owner only (D3); PlantOps support reads (logged).
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { fileSha256, newStorageKey, sniffType } from "@plantops/module-kit/storage";
import { paise, rupees } from "@/lib/ledger";
import { requireAccess } from "./access";
import { audit } from "./audit";
import { booksStart } from "./books";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, conflict, HttpError, notFound } from "./http";
import { istToday } from "./ledger";
import type { OcUser } from "./session";
import { fileStorage, lockStorage, storageLimitBytes, storageUsedBytes } from "./storage";

const { bankAccounts, bankBalanceFiles, bankBalances, supportViews } = schema;
export const BANK_KINDS = ["current", "savings", "overdraft", "cash_credit"] as const;
export const BANK_KIND_LABEL: Record<(typeof BANK_KINDS)[number], string> = { current: "Current account", savings: "Savings account", overdraft: "Overdraft", cash_credit: "Cash credit" };
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const Balance = z.string().trim().regex(/^-?\d{1,11}(\.\d{1,2})?$/, "a balance in rupees, e.g. 296700 or -140000 (minus when you owe the bank)");
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const monthEnd = (d: string) => {
  const [y, m] = d.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
export const isMonthEnd = (d: string) => monthEnd(d) === d;

/** Month ends from the books' start up to the last one already over. */
export function monthEndsSince(start: string, today: string): string[] {
  const out: string[] = [];
  let d = monthEnd(start);
  while (d < today) {
    out.push(d);
    d = monthEnd(addDays(d, 1));
  }
  return out;
}

const logSupport = async (tx: OcTx, user: OcUser, path: string) => {
  if (user.isSupport) await tx.insert(supportViews).values({ tenantId: user.tenantId, superAdminId: user.userId, superAdminName: user.name, path });
};

/** The latest balance per account and day (a correction replaces the earlier row for that day). */
async function latestBalances(tx: OcTx, t: string) {
  const r = await tx.execute<{ id: string; account_id: string; on_date: string; balance: string; reason: string | null; by: string; corrected: boolean }>(sql`
    select distinct on (account_id, on_date) id, account_id, on_date::text, balance::text, reason, created_by_name as by,
           count(*) over (partition by account_id, on_date) > 1 as corrected
      from order_capture.bank_balances where tenant_id = ${t}
     order by account_id, on_date, created_at desc`);
  return r.rows;
}

/** Every account with its balances (oldest first), statement copies, and the month ends not typed yet. */
export async function bankPage(user: OcUser, today = istToday()) {
  requireAccess(user, "books_view");
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    await logSupport(tx, user, "/books/bank");
    const start = await booksStart(tx, t);
    const accounts = await tx.select().from(bankAccounts).where(eq(bankAccounts.tenantId, t)).orderBy(asc(bankAccounts.createdAt));
    const balances = await latestBalances(tx, t);
    const files = await tx.select({ id: bankBalanceFiles.id, balanceId: bankBalanceFiles.balanceId, fileName: bankBalanceFiles.fileName, contentType: bankBalanceFiles.contentType }).from(bankBalanceFiles).where(eq(bankBalanceFiles.tenantId, t));
    const ends = start ? monthEndsSince(start, today) : [];
    const opening = start ? addDays(start, -1) : null;
    return {
      start,
      opening,
      accounts: accounts.map((a) => {
        const mine = balances.filter((b) => b.account_id === a.id).sort((x, y) => x.on_date.localeCompare(y.on_date));
        const typed = new Set(mine.map((b) => b.on_date));
        return {
          id: a.id,
          name: a.name,
          last4: a.last4,
          kind: a.kind,
          active: a.active,
          balances: mine.map((b, i) => ({
            id: b.id,
            on_date: b.on_date,
            balance: b.balance,
            change: i > 0 ? rupees(paise(b.balance) - paise(mine[i - 1]!.balance)) : null,
            corrected: b.corrected ? { reason: b.reason, by: b.by } : null,
            files: files.filter((f) => f.balanceId === b.id).map((f) => ({ id: f.id, file_name: f.fileName, content_type: f.contentType })),
          })),
          missing: a.active ? [...(opening && !typed.has(opening) ? [opening] : []), ...ends.filter((e) => !typed.has(e))] : [],
        };
      }),
    };
  });
}

/** Active accounts for "Paid from" on other / repeat expenses (F3-c). */
export async function bankAccountChoices(tx: OcTx, t: string) {
  return tx.select({ id: bankAccounts.id, name: bankAccounts.name, last4: bankAccounts.last4 }).from(bankAccounts).where(and(eq(bankAccounts.tenantId, t), eq(bankAccounts.active, true))).orderBy(asc(bankAccounts.createdAt));
}

export const AccountInput = z.object({
  name: z.string().trim().min(1).max(60),
  last4: z.string().trim().regex(/^\d{4}$/, "the last 4 digits").optional().nullable().or(z.literal("")),
  kind: z.enum(BANK_KINDS),
  /** the balance on the day before the books start (from the statement) */
  opening_balance: Balance.optional().nullable(),
});
export const AccountEdit = z.object({ name: z.string().trim().min(1).max(60).optional(), kind: z.enum(BANK_KINDS).optional(), active: z.boolean().optional() });

export async function addBankAccount(user: OcUser, input: z.infer<typeof AccountInput>) {
  requireAccess(user, "books_edit");
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    const start = await booksStart(tx, t);
    if (!start) throw badRequest("Set the books start date first (Books → Start date)");
    const [dup] = await tx.select({ id: bankAccounts.id }).from(bankAccounts).where(and(eq(bankAccounts.tenantId, t), sql`lower(trim(${bankAccounts.name})) = lower(trim(${input.name}))`));
    if (dup) throw conflict(`An account called "${input.name}" is already on the list`);
    const [a] = await tx.insert(bankAccounts).values({ tenantId: t, name: input.name, last4: input.last4 || null, kind: input.kind, createdBy: user.userId, createdByName: user.name }).returning();
    if (input.opening_balance) await tx.insert(bankBalances).values({ tenantId: t, accountId: a!.id, onDate: addDays(start, -1), balance: input.opening_balance, createdBy: user.userId, createdByName: user.name });
    await audit(tx, user, "books.bank_add", a!.id, { name: a!.name, kind: BANK_KIND_LABEL[a!.kind], ...(input.opening_balance ? { opening: input.opening_balance, on: addDays(start, -1) } : {}) });
    return { id: a!.id };
  });
}

export async function editBankAccount(user: OcUser, id: string, input: z.infer<typeof AccountEdit>) {
  requireAccess(user, "books_edit");
  return withTenant(user.tenantId, async (tx) => {
    const [old] = await tx.select().from(bankAccounts).where(and(eq(bankAccounts.tenantId, user.tenantId), eq(bankAccounts.id, id)));
    if (!old) throw notFound("Bank account not found");
    const [a] = await tx
      .update(bankAccounts)
      .set({ ...(input.name ? { name: input.name } : {}), ...(input.kind ? { kind: input.kind } : {}), ...(input.active !== undefined ? { active: input.active } : {}), updatedAt: new Date() })
      .where(and(eq(bankAccounts.tenantId, user.tenantId), eq(bankAccounts.id, id)))
      .returning();
    await audit(tx, user, "books.bank_edit", id, { name: a!.name, ...(old.name !== a!.name ? { was: old.name } : {}), active: a!.active });
    return { id };
  });
}

export const BalanceInput = z.object({
  on_date: z.string().regex(YMD),
  balance: Balance,
  /** needed when that day already has a balance (a correction) */
  reason: z.string().trim().min(3, "Please give a reason (at least 3 letters)").max(300).optional().nullable(),
});

/** Owner: a balance from the statement, on a month end (or the day before the books start). A second one corrects it. */
export async function setBankBalance(user: OcUser, accountId: string, input: z.infer<typeof BalanceInput>, today = istToday()) {
  requireAccess(user, "books_edit");
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    const start = await booksStart(tx, t);
    if (!start) throw badRequest("Set the books start date first (Books → Start date)");
    const [a] = await tx.select().from(bankAccounts).where(and(eq(bankAccounts.tenantId, t), eq(bankAccounts.id, accountId)));
    if (!a) throw notFound("Bank account not found");
    const opening = addDays(start, -1);
    if (input.on_date !== opening && !isMonthEnd(input.on_date)) throw badRequest("A balance goes on a month end (or the day before your books start)");
    if (input.on_date < opening) throw badRequest(`Your books start on ${start}; the earliest balance is on ${opening}`);
    if (input.on_date >= today && input.on_date !== opening) throw badRequest("Type a month's balance after the month has ended");
    const [had] = await tx.select({ balance: bankBalances.balance }).from(bankBalances).where(and(eq(bankBalances.tenantId, t), eq(bankBalances.accountId, accountId), eq(bankBalances.onDate, input.on_date))).orderBy(sql`${bankBalances.createdAt} desc`).limit(1);
    if (had && !input.reason) throw badRequest(`${input.on_date} already has ${rupees(paise(had.balance))}. Give a reason to correct it.`);
    if (had && paise(had.balance) === paise(input.balance)) return { id: null, unchanged: true };
    const [b] = await tx.insert(bankBalances).values({ tenantId: t, accountId, onDate: input.on_date, balance: input.balance, reason: had ? input.reason! : null, createdBy: user.userId, createdByName: user.name }).returning({ id: bankBalances.id });
    await audit(tx, user, had ? "books.bank_balance_fix" : "books.bank_balance", b!.id, { account: a.name, date: input.on_date, balance: input.balance, ...(had ? { was: had.balance, reason: input.reason } : {}) });
    return { id: b!.id, unchanged: false };
  });
}

export const MAX_COPY_BYTES = 10 * 1024 * 1024;

export async function addBankStatementCopy(user: OcUser, balanceId: string, data: Buffer, fileName?: string | null) {
  requireAccess(user, "books_edit");
  if (!data.length) throw badRequest("The file is empty");
  const type = sniffType(data);
  if (!type) throw new HttpError(415, "Only a PDF or a photo (JPG, PNG, WebP) can be added");
  if (data.length > MAX_COPY_BYTES) throw new HttpError(413, "A file can be at most 10 MB");
  const limit = await storageLimitBytes(user.tenantId);
  return withTenant(user.tenantId, async (tx) => {
    const [b] = await tx.select({ onDate: bankBalances.onDate }).from(bankBalances).where(and(eq(bankBalances.tenantId, user.tenantId), eq(bankBalances.id, balanceId)));
    if (!b) throw notFound("Balance not found");
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.bank_files'), hashtext(${balanceId}))`);
    const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(bankBalanceFiles).where(and(eq(bankBalanceFiles.tenantId, user.tenantId), eq(bankBalanceFiles.balanceId, balanceId)));
    if (n >= 20) throw conflict("That balance already has 20 files");
    if (limit !== null) {
      await lockStorage(tx, user.tenantId);
      if ((await storageUsedBytes(tx, user.tenantId)) + data.length > limit) throw new HttpError(413, "Storage full for your plan – ask PlantOps to extend it");
    }
    const key = newStorageKey(user.tenantId);
    const name = (fileName ?? "").replace(/[\u0000-\u001f\u007f/\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 200) || null;
    await fileStorage().put(key, data, type);
    const [row] = await tx
      .insert(bankBalanceFiles)
      .values({ tenantId: user.tenantId, balanceId, storageKey: key, fileName: name, contentType: type, sizeBytes: data.length, sha256: fileSha256(data), createdBy: user.userId, createdByName: user.name })
      .returning();
    await audit(tx, user, "books.bank_copy", balanceId, { date: b.onDate, type: type === "application/pdf" ? "PDF" : "photo" });
    return { id: row!.id, size: row!.sizeBytes, content_type: type };
  });
}

export async function readBankStatementCopy(user: OcUser, fileId: string) {
  requireAccess(user, "books_view");
  const row = await withTenant(user.tenantId, async (tx) => {
    const [f] = await tx.select({ storageKey: bankBalanceFiles.storageKey, contentType: bankBalanceFiles.contentType, fileName: bankBalanceFiles.fileName }).from(bankBalanceFiles).where(and(eq(bankBalanceFiles.tenantId, user.tenantId), eq(bankBalanceFiles.id, fileId)));
    if (!f) return null;
    await logSupport(tx, user, `/books/bank-files/${fileId}`);
    return f;
  });
  if (!row) throw notFound("File not found");
  return { contentType: row.contentType, fileName: row.fileName, data: await fileStorage().get(row.storageKey) };
}
