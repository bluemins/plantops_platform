// Books, step F1 (docs/FINANCIALS_PHASE_PLAN.md "F1 in detail"; migration 0030): the books' start date, other expenses
// paid from the bank / UPI / card (never cash: the cash book holds cash), repeat expenses confirmed once a month, sorting
// purchase items and cash-book expense types into cost groups, and bill copies on other expenses. Owner only (D3);
// PlantOps support reads (page views logged). Nothing is deleted: a wrong expense is cancelled with a reason.
import { and, asc, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { fileSha256, newStorageKey, sniffType } from "@plantops/module-kit/storage";
import { paise, rupees } from "@/lib/ledger";
import { guessGroup, isPlGroup, PAID_FROM, PL_GROUP_LABEL, PL_GROUPS, type PlGroup } from "@/lib/pl-groups";
import { requireAccess } from "./access";
import { audit } from "./audit";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, conflict, HttpError, notFound } from "./http";
import { istToday } from "./ledger";
import type { OcUser } from "./session";
import { fileStorage, lockStorage, storageLimitBytes, storageUsedBytes } from "./storage";

const { bankAccounts, booksSettings, expenseCategories, otherExpenseFiles, otherExpenses, purchaseItems, repeatExpenses, supportViews } = schema;

/** F3-c: the bank account picked for "Paid from: Bank" (must be the plant's, switched on); its name is kept as text too. */
async function pickedAccount(tx: OcTx, t: string, id: string | null | undefined, paidFrom: string) {
  if (!id) return null;
  if (paidFrom !== "bank") throw badRequest("A bank account goes with \"Paid from: Bank\"");
  const [a] = await tx.select({ id: bankAccounts.id, name: bankAccounts.name, active: bankAccounts.active }).from(bankAccounts).where(and(eq(bankAccounts.tenantId, t), eq(bankAccounts.id, id)));
  if (!a || !a.active) throw badRequest("That bank account isn't on the list. Pick again.");
  return a;
}

export const oeRef = (n: number) => `OE-${String(n).padStart(4, "0")}`;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const Day = z.string().regex(YMD, "date as YYYY-MM-DD");
const Amount = z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, "amount in rupees, e.g. 500 or 1250.50");
const Reason = z.string().trim().min(3, "Please give a reason (at least 3 letters)").max(300);
const Group = z.enum(PL_GROUPS);
const opt = (max: number) => z.string().trim().max(max).optional().nullable();
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const dayIn = (month: string, day: number) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month.slice(0, 7)}-${String(Math.min(day, last)).padStart(2, "0")}`;
};

const logSupport = async (tx: OcTx, user: OcUser, path: string) => {
  if (user.isSupport) await tx.insert(supportViews).values({ tenantId: user.tenantId, superAdminId: user.userId, superAdminName: user.name, path });
};

// ---------- start date ----------

/** The books' start date in force (latest row), or null when the owner hasn't set it yet. */
export async function booksStart(tx: OcTx, tenantId: string): Promise<string | null> {
  const [r] = await tx.select({ d: booksSettings.startDate }).from(booksSettings).where(eq(booksSettings.tenantId, tenantId)).orderBy(desc(booksSettings.createdAt)).limit(1);
  return r?.d ?? null;
}

export const StartInput = z.object({ start_date: Day });

export async function setBooksStart(user: OcUser, input: z.infer<typeof StartInput>, today = istToday()) {
  requireAccess(user, "books_edit");
  if (input.start_date > today) throw badRequest("The books can't start in the future");
  if (input.start_date < "2020-01-01") throw badRequest("Pick a start date from 2020 on");
  return withTenant(user.tenantId, async (tx) => {
    const was = await booksStart(tx, user.tenantId);
    if (was === input.start_date) return { start_date: was };
    await tx.insert(booksSettings).values({ tenantId: user.tenantId, startDate: input.start_date, createdBy: user.userId, createdByName: user.name });
    await audit(tx, user, "books.start", null, { start_date: input.start_date, ...(was ? { was } : {}) });
    return { start_date: input.start_date };
  });
}

// ---------- sorting costs into groups ----------

export type SortRow = { kind: "item" | "type"; id: string; name: string; group: PlGroup | null; guess: PlGroup | null; uses: number; active: boolean };

/** Every purchase item and cash-book expense type with its group (or the name's guess). Owner; support reads. */
export async function sortList(user: OcUser) {
  requireAccess(user, "books_view");
  return withTenant(user.tenantId, async (tx) => {
    await logSupport(tx, user, "/books/sort");
    const items = await tx.execute<{ id: string; name: string; pl_group: PlGroup | null; active: boolean; uses: number }>(sql`
      select i.id, i.name, i.pl_group, i.active,
             (select count(*)::int from order_capture.purchase_bill_lines l where l.tenant_id = i.tenant_id and l.item_id = i.id) as uses
        from order_capture.purchase_items i where i.tenant_id = ${user.tenantId}`);
    const types = await tx.execute<{ id: string; name: string; pl_group: PlGroup | null; active: boolean; uses: number }>(sql`
      select c.id, c.name, c.pl_group, c.active,
             (select count(*)::int from order_capture.cash_entries e where e.tenant_id = c.tenant_id and e.category_id = c.id and e.cancelled_at is null)
           + (select count(*)::int from order_capture.staff_cash_spends s where s.tenant_id = c.tenant_id and s.category_id = c.id and s.cancelled_at is null) as uses
        from order_capture.expense_categories c where c.tenant_id = ${user.tenantId}`);
    const row = (kind: SortRow["kind"]) => (r: { id: string; name: string; pl_group: PlGroup | null; active: boolean; uses: number }): SortRow => ({
      kind,
      id: r.id,
      name: r.name,
      group: r.pl_group,
      guess: r.pl_group ? null : guessGroup(r.name),
      uses: r.uses,
      active: r.active,
    });
    const order = (a: SortRow, b: SortRow) => Number(!!a.group) - Number(!!b.group) || b.uses - a.uses || a.name.localeCompare(b.name);
    return { items: items.rows.map(row("item")).sort(order), types: types.rows.map(row("type")).sort(order) };
  });
}

export const SortInput = z.object({
  rows: z.array(z.object({ kind: z.enum(["item", "type"]), id: z.uuid(), group: Group.nullable() })).min(1).max(1000),
});

/** Saves the groups the owner chose ("Save all" sends the guesses too); only real changes are written and audited. */
export async function saveSort(user: OcUser, input: z.infer<typeof SortInput>) {
  requireAccess(user, "books_edit");
  return withTenant(user.tenantId, async (tx) => {
    let changed = 0;
    for (const r of input.rows) {
      const table = r.kind === "item" ? purchaseItems : expenseCategories;
      const [old] = await tx.select({ name: table.name, group: table.plGroup }).from(table).where(and(eq(table.tenantId, user.tenantId), eq(table.id, r.id)));
      if (!old) throw notFound(r.kind === "item" ? "Purchase item not found" : "Expense type not found");
      if ((old.group ?? null) === r.group) continue;
      await tx.update(table).set({ plGroup: r.group }).where(and(eq(table.tenantId, user.tenantId), eq(table.id, r.id)));
      await audit(tx, user, "books.sort", r.id, {
        kind: r.kind === "item" ? "purchase item" : "expense type",
        name: old.name,
        group: r.group ? PL_GROUP_LABEL[r.group] : "Not sorted yet",
        ...(old.group ? { was: PL_GROUP_LABEL[old.group] } : {}),
      });
      changed += 1;
    }
    return { changed };
  });
}

// ---------- other expenses ----------

export const ExpenseInput = z.object({
  spent_on: Day,
  pl_group: Group,
  amount: Amount,
  paid_from: z.enum([...PAID_FROM, "cash"]),
  paid_from_name: opt(60),
  /** F3-c: the account picked for "Paid from: Bank" */
  bank_account_id: z.uuid().optional().nullable(),
  paid_to: opt(100),
  note: opt(300),
  /** "Repeat every month": also saves a repeat expense from this one */
  repeat: z.object({ name: z.string().trim().min(1).max(60) }).optional().nullable(),
  /** "Save anyway" after the looks-like warning */
  confirm_duplicate: z.boolean().optional(),
});

export type Lookalike = { what: string; date: string; amount: string };

/** The same amount within 3 days in the cash book, a purchase bill or another other expense (F1-f): warn, never refuse. */
async function lookalike(tx: OcTx, t: string, day: string, amount: string, exceptRepeat: string | null = null): Promise<Lookalike | null> {
  const from = addDays(day, -3);
  const to = addDays(day, 3);
  const r = await tx.execute<{ what: string; date: string; amount: string }>(sql`
    select 'Cash ' || 'C-' || lpad(e.ref_no::text, 4, '0') || coalesce(' (' || c.name || ')', '') as what, e.work_date::text as date, e.amount::text as amount
      from order_capture.cash_entries e left join order_capture.expense_categories c on c.tenant_id = e.tenant_id and c.id = e.category_id
     where e.tenant_id = ${t} and e.kind = 'expense' and e.cancelled_at is null and e.amount = ${amount}::numeric and e.work_date between ${from}::date and ${to}::date
    union all
    select 'Purchase bill ' || b.number || ' (' || b.vendor_name || ')', b.bill_date::text, b.total::text
      from order_capture.purchase_bills b
     where b.tenant_id = ${t} and b.cancelled_at is null and b.total = ${amount}::numeric and b.bill_date between ${from}::date and ${to}::date
    union all
    select 'Other expense OE-' || lpad(o.ref_no::text, 4, '0') || coalesce(' (' || o.paid_to || ')', ''), o.spent_on::text, o.amount::text
      from order_capture.other_expenses o
     where o.tenant_id = ${t} and o.cancelled_at is null and o.amount = ${amount}::numeric and o.spent_on between ${from}::date and ${to}::date
       and (${exceptRepeat}::uuid is null or o.repeat_id is distinct from ${exceptRepeat}::uuid)
     order by 2
     limit 1`);
  return r.rows[0] ?? null;
}

const bookLock = (tx: OcTx, t: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.books'), hashtext(${t}))`);

async function nextRef(tx: OcTx, t: string) {
  const [{ n }] = (await tx.execute<{ n: number }>(sql`select coalesce(max(ref_no), 0)::int + 1 as n from order_capture.other_expenses where tenant_id = ${t}`)).rows as [{ n: number }];
  return n;
}

function checkDay(day: string, start: string | null, today: string) {
  if (!start) throw badRequest("Set the books start date first (Books → Start date)");
  if (day > today) throw badRequest("The date can't be in the future");
  if (day < start) throw badRequest(`Your books start on ${start}; this date is before that`);
}

export type SavedExpense = { id: string; ref: string; amount: string; spent_on: string; group: PlGroup };

/** Owner: an expense paid from the bank / UPI / card. Cash is refused (the cash book). A look-alike asks "Save anyway?" (409). */
export async function addOtherExpense(user: OcUser, input: z.infer<typeof ExpenseInput>, today = istToday()): Promise<SavedExpense> {
  requireAccess(user, "books_edit");
  if (input.paid_from === "cash") throw badRequest("Paid in cash? Enter it in the Cash book instead, so it isn't counted twice.");
  if (paise(input.amount) <= 0n) throw badRequest("The amount must be more than ₹0");
  const paidFrom = input.paid_from;
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    await bookLock(tx, t);
    checkDay(input.spent_on, await booksStart(tx, t), today);
    const account = await pickedAccount(tx, t, input.bank_account_id, paidFrom);
    const paidFromName = account ? account.name : input.paid_from_name || null;
    if (!input.confirm_duplicate) {
      const like = await lookalike(tx, t, input.spent_on, input.amount);
      if (like) throw new HttpError(409, `₹${rupees(paise(input.amount))} on ${input.spent_on} looks like ${like.what} on ${like.date}. Save anyway?`);
    }
    let repeatId: string | null = null;
    if (input.repeat) {
      const [rp] = await tx
        .insert(repeatExpenses)
        .values({
          tenantId: t,
          name: input.repeat.name,
          plGroup: input.pl_group,
          amount: input.amount,
          paidFrom,
          paidFromName,
          bankAccountId: account?.id ?? null,
          paidTo: input.paid_to || null,
          dayOfMonth: Math.min(Number(input.spent_on.slice(8, 10)), 28),
          createdBy: user.userId,
          createdByName: user.name,
        })
        .returning({ id: repeatExpenses.id });
      repeatId = rp!.id;
      await audit(tx, user, "books.repeat_add", repeatId, { name: input.repeat.name, amount: input.amount, day: Math.min(Number(input.spent_on.slice(8, 10)), 28) });
    }
    const n = await nextRef(tx, t);
    const [row] = await tx
      .insert(otherExpenses)
      .values({
        tenantId: t,
        refNo: n,
        spentOn: input.spent_on,
        plGroup: input.pl_group,
        amount: input.amount,
        paidFrom,
        paidFromName,
        bankAccountId: account?.id ?? null,
        paidTo: input.paid_to || null,
        note: input.note || null,
        repeatId,
        repeatMonth: repeatId ? monthStart(input.spent_on) : null,
        createdBy: user.userId,
        createdByName: user.name,
      })
      .returning({ id: otherExpenses.id, amount: otherExpenses.amount });
    await audit(tx, user, "books.expense", row!.id, {
      ref: oeRef(n),
      group: PL_GROUP_LABEL[input.pl_group],
      amount: row!.amount,
      date: input.spent_on,
      ...(input.paid_to ? { paid_to: input.paid_to } : {}),
      ...(input.repeat ? { repeat: input.repeat.name } : {}),
    });
    return { id: row!.id, ref: oeRef(n), amount: row!.amount, spent_on: input.spent_on, group: input.pl_group };
  });
}

export const CancelInput = z.object({ reason: Reason });

export async function cancelOtherExpense(user: OcUser, id: string, input: z.infer<typeof CancelInput>) {
  requireAccess(user, "books_edit");
  return withTenant(user.tenantId, async (tx) => {
    const [e] = await tx.select().from(otherExpenses).where(and(eq(otherExpenses.tenantId, user.tenantId), eq(otherExpenses.id, id)));
    if (!e) throw notFound("Expense not found");
    if (e.cancelledAt) throw conflict(`${oeRef(e.refNo)} was already cancelled`);
    await tx.update(otherExpenses).set({ cancelledAt: new Date(), cancelledBy: user.userId, cancelledByName: user.name, cancelReason: input.reason }).where(and(eq(otherExpenses.tenantId, user.tenantId), eq(otherExpenses.id, id)));
    await audit(tx, user, "books.expense_cancel", id, { ref: oeRef(e.refNo), amount: e.amount, reason: input.reason });
    return { id, ref: oeRef(e.refNo) };
  });
}

export type ExpenseView = {
  id: string;
  ref: string;
  spent_on: string;
  group: PlGroup;
  amount: string;
  paid_from: string;
  paid_from_name: string | null;
  paid_to: string | null;
  note: string | null;
  repeat: string | null;
  copies: { id: string; file_name: string | null; content_type: string }[];
  by: string;
  cancelled: { by: string; reason: string } | null;
};

/** The Books page for one month ("YYYY-MM"): start date, what's due, the month's expenses + totals by group, repeats. */
export async function booksPage(user: OcUser, month: string, today = istToday()) {
  requireAccess(user, "books_view");
  const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : today.slice(0, 7);
  const from = `${m}-01`;
  const [y, mm] = m.split("-").map(Number) as [number, number];
  const to = new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10);
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    await logSupport(tx, user, `/books?m=${m}`);
    const start = await booksStart(tx, t);
    const rows = await tx
      .select({ e: otherExpenses, repeat: repeatExpenses.name })
      .from(otherExpenses)
      .leftJoin(repeatExpenses, and(eq(repeatExpenses.tenantId, otherExpenses.tenantId), eq(repeatExpenses.id, otherExpenses.repeatId)))
      .where(and(eq(otherExpenses.tenantId, t), gte(otherExpenses.spentOn, from), lte(otherExpenses.spentOn, to)))
      .orderBy(asc(otherExpenses.spentOn), asc(otherExpenses.refNo));
    const files = await tx
      .select({ id: otherExpenseFiles.id, expenseId: otherExpenseFiles.expenseId, fileName: otherExpenseFiles.fileName, contentType: otherExpenseFiles.contentType })
      .from(otherExpenseFiles)
      .where(eq(otherExpenseFiles.tenantId, t))
      .orderBy(asc(otherExpenseFiles.createdAt));
    const expenses: ExpenseView[] = rows.map(({ e, repeat }) => ({
      id: e.id,
      ref: oeRef(e.refNo),
      spent_on: e.spentOn,
      group: e.plGroup,
      amount: e.amount,
      paid_from: e.paidFrom,
      paid_from_name: e.paidFromName,
      paid_to: e.paidTo,
      note: e.note,
      repeat,
      copies: files.filter((f) => f.expenseId === e.id).map((f) => ({ id: f.id, file_name: f.fileName, content_type: f.contentType })),
      by: e.createdByName,
      cancelled: e.cancelledAt ? { by: e.cancelledByName ?? "", reason: e.cancelReason ?? "" } : null,
    }));
    const totals = new Map<PlGroup, bigint>();
    for (const e of expenses) if (!e.cancelled) totals.set(e.group, (totals.get(e.group) ?? 0n) + paise(e.amount));
    const repeats = await tx.select().from(repeatExpenses).where(eq(repeatExpenses.tenantId, t)).orderBy(asc(repeatExpenses.dayOfMonth), asc(repeatExpenses.name));
    const confirmed = await tx
      .select({ repeatId: otherExpenses.repeatId, refNo: otherExpenses.refNo })
      .from(otherExpenses)
      .where(and(eq(otherExpenses.tenantId, t), eq(otherExpenses.repeatMonth, from), isNull(otherExpenses.cancelledAt)));
    const due = repeats
      .filter((r) => r.active && (!start || dayIn(m, r.dayOfMonth) >= start) && m <= today.slice(0, 7))
      .map((r) => {
        const c = confirmed.find((x) => x.repeatId === r.id);
        return { id: r.id, name: r.name, group: r.plGroup, amount: r.amount, paid_from: r.paidFrom, paid_from_name: r.paidFromName, paid_to: r.paidTo, day: dayIn(m, r.dayOfMonth), confirmed: c ? oeRef(c.refNo) : null };
      });
    return {
      month: m,
      start,
      expenses,
      totals: [...totals].map(([group, amount]) => ({ group, amount: rupees(amount) })).sort((a, b) => PL_GROUPS.indexOf(a.group) - PL_GROUPS.indexOf(b.group)),
      total: rupees([...totals.values()].reduce((a, b) => a + b, 0n)),
      due,
      repeats: repeats.map((r) => ({ id: r.id, name: r.name, group: r.plGroup, amount: r.amount, paid_from: r.paidFrom, paid_from_name: r.paidFromName, bank_account_id: r.bankAccountId, paid_to: r.paidTo, day: r.dayOfMonth, active: r.active })),
      accounts: await tx.select({ id: bankAccounts.id, name: bankAccounts.name, last4: bankAccounts.last4 }).from(bankAccounts).where(and(eq(bankAccounts.tenantId, t), eq(bankAccounts.active, true))).orderBy(asc(bankAccounts.createdAt)),
    };
  });
}

/** The CSV of every other expense in a period (owner; support reads). */
export async function otherExpensesCsvRows(user: OcUser, from: string, to: string) {
  requireAccess(user, "books_view");
  return withTenant(user.tenantId, async (tx) => {
    await logSupport(tx, user, `/books/csv?from=${from}&to=${to}`);
    const rows = await tx.select().from(otherExpenses).where(and(eq(otherExpenses.tenantId, user.tenantId), gte(otherExpenses.spentOn, from), lte(otherExpenses.spentOn, to))).orderBy(asc(otherExpenses.spentOn), asc(otherExpenses.refNo));
    return rows.map((e) => ({
      Ref: oeRef(e.refNo),
      Date: e.spentOn,
      Group: PL_GROUP_LABEL[e.plGroup],
      Amount: e.amount,
      "Paid from": e.paidFrom,
      Account: e.paidFromName ?? "",
      "Paid to": e.paidTo ?? "",
      Note: e.note ?? "",
      "Entered by": e.createdByName,
      Status: e.cancelledAt ? `Cancelled: ${e.cancelReason ?? ""}` : "",
    }));
  });
}

// ---------- repeat expenses ----------

export const RepeatInput = z.object({
  name: z.string().trim().min(1).max(60),
  pl_group: Group,
  amount: Amount,
  paid_from: z.enum(PAID_FROM),
  paid_from_name: opt(60),
  bank_account_id: z.uuid().optional().nullable(),
  paid_to: opt(100),
  day: z.number().int().min(1).max(28),
});
export const RepeatEdit = RepeatInput.partial().extend({ active: z.boolean().optional() });

export async function addRepeat(user: OcUser, input: z.infer<typeof RepeatInput>) {
  requireAccess(user, "books_edit");
  if (paise(input.amount) <= 0n) throw badRequest("The amount must be more than ₹0");
  return withTenant(user.tenantId, async (tx) => {
    const account = await pickedAccount(tx, user.tenantId, input.bank_account_id, input.paid_from);
    const [r] = await tx
      .insert(repeatExpenses)
      .values({ tenantId: user.tenantId, name: input.name, plGroup: input.pl_group, amount: input.amount, paidFrom: input.paid_from, paidFromName: account ? account.name : input.paid_from_name || null, bankAccountId: account?.id ?? null, paidTo: input.paid_to || null, dayOfMonth: input.day, createdBy: user.userId, createdByName: user.name })
      .returning();
    await audit(tx, user, "books.repeat_add", r!.id, { name: r!.name, amount: r!.amount, day: r!.dayOfMonth });
    return { id: r!.id };
  });
}

export async function editRepeat(user: OcUser, id: string, input: z.infer<typeof RepeatEdit>) {
  requireAccess(user, "books_edit");
  if (input.amount !== undefined && paise(input.amount) <= 0n) throw badRequest("The amount must be more than ₹0");
  return withTenant(user.tenantId, async (tx) => {
    const [old] = await tx.select().from(repeatExpenses).where(and(eq(repeatExpenses.tenantId, user.tenantId), eq(repeatExpenses.id, id)));
    if (!old) throw notFound("Repeat expense not found");
    const account = input.bank_account_id !== undefined ? await pickedAccount(tx, user.tenantId, input.bank_account_id, input.paid_from ?? old.paidFrom) : undefined;
    const [r] = await tx
      .update(repeatExpenses)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.pl_group !== undefined ? { plGroup: input.pl_group } : {}),
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
        ...(input.paid_from !== undefined ? { paidFrom: input.paid_from } : {}),
        ...(input.paid_from_name !== undefined ? { paidFromName: input.paid_from_name || null } : {}),
        ...(account !== undefined ? { bankAccountId: account?.id ?? null, ...(account ? { paidFromName: account.name } : {}) } : {}),
        ...(input.paid_from !== undefined && input.paid_from !== "bank" && input.bank_account_id === undefined ? { bankAccountId: null } : {}),
        ...(input.paid_to !== undefined ? { paidTo: input.paid_to || null } : {}),
        ...(input.day !== undefined ? { dayOfMonth: input.day } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(repeatExpenses.tenantId, user.tenantId), eq(repeatExpenses.id, id)))
      .returning();
    await audit(tx, user, "books.repeat_edit", id, { name: r!.name, amount: r!.amount, day: r!.dayOfMonth, active: r!.active });
    return { id };
  });
}

export const ConfirmInput = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), amount: Amount.optional(), spent_on: Day.optional(), confirm_duplicate: z.boolean().optional() });

/** Owner: saves a repeat expense's entry for one month (once a month; the database refuses a second). */
export async function confirmRepeat(user: OcUser, id: string, input: z.infer<typeof ConfirmInput>, today = istToday()): Promise<SavedExpense> {
  requireAccess(user, "books_edit");
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    await bookLock(tx, t);
    const [r] = await tx.select().from(repeatExpenses).where(and(eq(repeatExpenses.tenantId, t), eq(repeatExpenses.id, id)));
    if (!r) throw notFound("Repeat expense not found");
    if (!r.active) throw conflict(`"${r.name}" is switched off`);
    const day = input.spent_on ?? dayIn(input.month, r.dayOfMonth);
    if (day.slice(0, 7) !== input.month) throw badRequest(`The date must be in ${input.month}`);
    checkDay(day, await booksStart(tx, t), today);
    const amount = input.amount ?? r.amount;
    if (paise(amount) <= 0n) throw badRequest("The amount must be more than ₹0");
    const month = `${input.month}-01`;
    const [done] = await tx.select({ refNo: otherExpenses.refNo }).from(otherExpenses).where(and(eq(otherExpenses.tenantId, t), eq(otherExpenses.repeatId, id), eq(otherExpenses.repeatMonth, month), isNull(otherExpenses.cancelledAt)));
    if (done) throw conflict(`"${r.name}" for ${input.month} is already saved as ${oeRef(done.refNo)}`);
    if (!input.confirm_duplicate) {
      const like = await lookalike(tx, t, day, amount, id);
      if (like) throw new HttpError(409, `₹${rupees(paise(amount))} on ${day} looks like ${like.what} on ${like.date}. Save anyway?`);
    }
    const n = await nextRef(tx, t);
    const [row] = await tx
      .insert(otherExpenses)
      .values({ tenantId: t, refNo: n, spentOn: day, plGroup: r.plGroup, amount, paidFrom: r.paidFrom, paidFromName: r.paidFromName, bankAccountId: r.bankAccountId, paidTo: r.paidTo, note: null, repeatId: id, repeatMonth: month, createdBy: user.userId, createdByName: user.name })
      .returning({ id: otherExpenses.id, amount: otherExpenses.amount });
    await audit(tx, user, "books.expense", row!.id, { ref: oeRef(n), group: PL_GROUP_LABEL[r.plGroup], amount: row!.amount, date: day, ...(r.paidTo ? { paid_to: r.paidTo } : {}), repeat: r.name });
    return { id: row!.id, ref: oeRef(n), amount: row!.amount, spent_on: day, group: r.plGroup };
  });
}

// ---------- bill copies on other expenses (like purchase bill copies, F1-g) ----------

export const MAX_COPY_BYTES = 10 * 1024 * 1024;
export const MAX_COPIES_PER_EXPENSE = 20;

const cleanName = (name: string | null | undefined) => {
  const n = (name ?? "").replace(/[\u0000-\u001f\u007f/\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 200);
  return n || null;
};

export async function addOtherExpenseCopy(user: OcUser, expenseId: string, data: Buffer, fileName?: string | null) {
  requireAccess(user, "books_edit");
  if (!data.length) throw badRequest("The file is empty");
  const type = sniffType(data);
  if (!type) throw new HttpError(415, "Only a PDF or a photo (JPG, PNG, WebP) can be added");
  if (data.length > MAX_COPY_BYTES) throw new HttpError(413, "A file can be at most 10 MB");
  const limit = await storageLimitBytes(user.tenantId);
  return withTenant(user.tenantId, async (tx) => {
    const [e] = await tx.select({ refNo: otherExpenses.refNo, cancelled: otherExpenses.cancelledAt }).from(otherExpenses).where(and(eq(otherExpenses.tenantId, user.tenantId), eq(otherExpenses.id, expenseId)));
    if (!e) throw notFound("Expense not found");
    if (e.cancelled) throw conflict(`${oeRef(e.refNo)} is cancelled; a copy can't be added now`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.expense_files'), hashtext(${expenseId}))`);
    const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(otherExpenseFiles).where(and(eq(otherExpenseFiles.tenantId, user.tenantId), eq(otherExpenseFiles.expenseId, expenseId)));
    if (n >= MAX_COPIES_PER_EXPENSE) throw conflict(`${oeRef(e.refNo)} already has ${MAX_COPIES_PER_EXPENSE} files`);
    if (limit !== null) {
      await lockStorage(tx, user.tenantId);
      if ((await storageUsedBytes(tx, user.tenantId)) + data.length > limit) throw new HttpError(413, "Storage full for your plan – ask PlantOps to extend it");
    }
    const key = newStorageKey(user.tenantId);
    const name = cleanName(fileName);
    await fileStorage().put(key, data, type);
    const [row] = await tx
      .insert(otherExpenseFiles)
      .values({ tenantId: user.tenantId, expenseId, storageKey: key, fileName: name, contentType: type, sizeBytes: data.length, sha256: fileSha256(data), createdBy: user.userId, createdByName: user.name })
      .returning();
    await audit(tx, user, "books.expense_copy", expenseId, { ref: oeRef(e.refNo), file: name, type: type === "application/pdf" ? "PDF" : "photo", size: data.length });
    return { id: row!.id, size: row!.sizeBytes, content_type: type };
  });
}

export async function readOtherExpenseCopy(user: OcUser, fileId: string) {
  requireAccess(user, "books_view");
  const row = await withTenant(user.tenantId, async (tx) => {
    const [f] = await tx
      .select({ storageKey: otherExpenseFiles.storageKey, contentType: otherExpenseFiles.contentType, fileName: otherExpenseFiles.fileName })
      .from(otherExpenseFiles)
      .where(and(eq(otherExpenseFiles.tenantId, user.tenantId), eq(otherExpenseFiles.id, fileId)));
    if (!f) return null;
    await logSupport(tx, user, `/books/files/${fileId}`);
    return f;
  });
  if (!row) throw notFound("File not found");
  return { contentType: row.contentType, fileName: row.fileName, data: await fileStorage().get(row.storageKey) };
}

export { isPlGroup };
