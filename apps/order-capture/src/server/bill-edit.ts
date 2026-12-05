// Edit bill details, with a reason (owner, 2026-12-05; mock-up https://claude.ai/artifact/3Yq81xhj5dQktDMYyhumAQ;
// migration 0032). Owners and Accounts change a saved bill's DETAILS only: salesperson, vehicle, reference no., terms /
// due date, notes, private note. Never its money: to change that, cancel the bill and make it again. Each save keeps
// the old values in bill_edits (append-only) and an audit row; owners get a bell (sent by the API route after the answer).
// "Many bills at once" sets the salesperson on bills that have none (the 100 November bills), one reason for the batch.
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { BILL_TERMS, dueFromTerms, OPENING_SQL, TERMS_LABEL, type BillTerms } from "@/lib/ledger";
import { can, requireAccess } from "./access";
import { audit } from "./audit";
import { salespeople } from "./bill-make";
import { withTenant, type OcTx } from "./db";
import { badRequest, conflict, notFound } from "./http";
import type { OcUser } from "./session";

export const EDIT_FIELDS = ["salesperson", "vehicle", "reference_no", "terms", "due_date", "notes", "private_note"] as const;
export type EditField = (typeof EDIT_FIELDS)[number];
export const FIELD_LABEL: Record<EditField, string> = {
  salesperson: "Salesperson",
  vehicle: "Vehicle",
  reference_no: "Reference no.",
  terms: "Terms",
  due_date: "Due date",
  notes: "Notes",
  private_note: "Private note",
};
export type Changes = Partial<Record<EditField, { from: string | null; to: string | null }>>;

/** Bills whose details can be edited: PlantOps and Zoho bills (not 20 L opening dues / month bills), not cancelled. */
const EDITABLE_SOURCES = ["plantops", "zoho"];
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date: YYYY-MM-DD");
const Reason = z.string().trim().min(3, "Reason: at least 3 characters").max(300, "Reason: at most 300 characters");
const blank = (v: string | undefined) => (v === undefined ? undefined : v.trim() || null);

export const BillEditInput = z.object({
  /** how many edits the page showed: a newer edit by someone else → 409 */
  edits_seen: z.number().int().min(0),
  salesperson_id: z.uuid().optional(),
  vehicle: z.string().max(30, "Vehicle: at most 30 characters").optional(),
  reference_no: z.string().max(50, "Reference no.: at most 50 characters").optional(),
  terms: z.enum(BILL_TERMS as [BillTerms, ...BillTerms[]]).optional(),
  due_date: Day.optional(),
  notes: z.string().max(2000, "Notes: at most 2000 characters").optional(),
  private_note: z.string().max(500, "Private note: at most 500 characters").optional(),
  reason: Reason,
});

type BillRow = {
  id: string; number: string; source: string; customer_name: string; bill_date: string; cancelled: boolean; ob: boolean;
  salesperson: string | null; salesperson_id: string | null; vehicle: string | null; reference_no: string | null;
  terms: BillTerms | null; due_date: string | null; notes: string | null; private_note: string | null; zoho_sent: boolean;
};

async function lockBill(tx: OcTx, tenantId: string, id: string): Promise<BillRow | undefined> {
  return (
    await tx.execute<BillRow>(sql`
      select id, number, source, customer_name, bill_date::text, cancelled_at is not null as cancelled, ${sql.raw(OPENING_SQL("bills"))} as ob,
             salesperson, salesperson_id, vehicle, reference_no, terms, due_date::text, notes, private_note,
             (sent_to_zoho_at is not null or zoho_gst_invoice_no is not null) as zoho_sent
        from order_capture.bills where tenant_id = ${tenantId} and id = ${id} for update`)
  ).rows[0];
}

function editable(b: BillRow): string | null {
  if (b.cancelled) return "it is cancelled";
  if (!EDITABLE_SOURCES.includes(b.source) || b.ob) return "an opening balance or 20 L bill has no details to edit";
  return null;
}

async function save(tx: OcTx, user: OcUser, b: BillRow, changes: Changes, set: Record<string, unknown>, reason: string, batchId: string | null) {
  await tx.execute(sql`
    update order_capture.bills set
      salesperson = ${"salesperson" in set ? (set.salesperson as string | null) : b.salesperson},
      salesperson_id = ${"salesperson_id" in set ? (set.salesperson_id as string | null) : b.salesperson_id},
      vehicle = ${"vehicle" in set ? (set.vehicle as string | null) : b.vehicle},
      reference_no = ${"reference_no" in set ? (set.reference_no as string | null) : b.reference_no},
      terms = ${"terms" in set ? (set.terms as string | null) : b.terms},
      due_date = ${"due_date" in set ? (set.due_date as string | null) : b.due_date}::date,
      notes = ${"notes" in set ? (set.notes as string | null) : b.notes},
      private_note = ${"private_note" in set ? (set.private_note as string | null) : b.private_note}
     where tenant_id = ${user.tenantId} and id = ${b.id}`);
  await tx.execute(sql`
    insert into order_capture.bill_edits (tenant_id, bill_id, batch_id, changes, reason, created_by, created_by_name)
    values (${user.tenantId}, ${b.id}, ${batchId}, ${JSON.stringify(changes)}::jsonb, ${reason}, ${user.userId}, ${user.name})`);
  await audit(tx, user, "bill.edit", b.id, { number: b.number, customer: b.customer_name, changes, reason, ...(batchId ? { batch: batchId } : {}) });
}

/** Owner and Accounts: change one bill's details. Only what differs is saved; nothing changed = 400. */
export async function editBill(user: OcUser, id: string, raw: z.input<typeof BillEditInput>) {
  requireAccess(user, "bill_edit");
  const input = BillEditInput.parse(raw);
  const people = input.salesperson_id ? await salespeople(user.tenantId) : [];
  return withTenant(user.tenantId, async (tx) => {
    const b = await lockBill(tx, user.tenantId, id);
    if (!b) throw notFound("Bill not found");
    const why = editable(b);
    if (why) throw conflict(`${b.number} can't be edited: ${why}.`);
    const [{ n, by }] = (
      await tx.execute<{ n: number; by: string | null }>(sql`
        select count(*)::int as n, (array_agg(created_by_name order by created_at desc))[1] as by
          from order_capture.bill_edits where tenant_id = ${user.tenantId} and bill_id = ${id}`)
    ).rows as [{ n: number; by: string | null }];
    if (n !== input.edits_seen) throw conflict(`${b.number} was just changed by ${by ?? "someone"}. Reload the page and try again.`);

    const changes: Changes = {};
    const set: Record<string, unknown> = {};
    if (input.salesperson_id && input.salesperson_id !== b.salesperson_id) {
      const p = people.find((x) => x.id === input.salesperson_id);
      if (!p) throw badRequest("That salesperson isn't one of the plant's Sales people. Pick again.");
      if (p.name !== b.salesperson || b.salesperson_id !== p.id) {
        changes.salesperson = { from: b.salesperson, to: p.name };
        set.salesperson = p.name;
        set.salesperson_id = p.id;
      }
    }
    const textField = (k: "vehicle" | "reference_no" | "notes" | "private_note", v: string | null | undefined) => {
      if (v === undefined || v === b[k]) return;
      changes[k] = { from: b[k], to: v };
      set[k] = v;
    };
    textField("vehicle", blank(input.vehicle));
    textField("reference_no", blank(input.reference_no));
    textField("notes", blank(input.notes));
    textField("private_note", blank(input.private_note));

    const terms = input.terms ?? b.terms;
    if (input.terms && input.terms !== b.terms) {
      changes.terms = { from: b.terms ? TERMS_LABEL[b.terms] : null, to: TERMS_LABEL[input.terms] };
      set.terms = input.terms;
    }
    // a typed due date wins; new terms alone move the due date with them
    const due = input.due_date ?? (input.terms && input.terms !== b.terms ? dueFromTerms(b.bill_date, terms!) : undefined);
    if (due !== undefined && due !== b.due_date) {
      if (due < b.bill_date) throw badRequest("The due date can't be before the bill date.");
      changes.due_date = { from: b.due_date, to: due };
      set.due_date = due;
    }

    if (!Object.keys(changes).length) throw badRequest("Nothing changed.");
    await save(tx, user, b, changes, set, input.reason, null);
    return { id: b.id, number: b.number, customer: b.customer_name, changes, reason: input.reason, zoho_sent: b.zoho_sent };
  });
}

export const SetSalespersonInput = z.object({
  bills: z
    .array(z.object({ id: z.uuid(), salesperson_id: z.uuid() }))
    .min(1, "Tick at least one bill.")
    .max(500, "At most 500 bills in one save."),
  reason: Reason,
});

/**
 * Owner and Accounts: set the salesperson on many bills that have none, one reason for all. Each bill gets its own
 * history row (sharing a batch id) and audit row; a bill that got a salesperson meanwhile, or can't be edited, is skipped.
 */
export async function setSalespersonMany(user: OcUser, raw: z.input<typeof SetSalespersonInput>) {
  requireAccess(user, "bill_edit");
  const input = SetSalespersonInput.parse(raw);
  const people = await salespeople(user.tenantId);
  if (!people.length) throw badRequest("The plant's people list couldn't be read just now. Try again in a minute.");
  const byId = new Map(people.map((p) => [p.id, p]));
  for (const x of input.bills) if (!byId.has(x.salesperson_id)) throw badRequest("A salesperson isn't one of the plant's Sales people. Reload and pick again.");
  const batch = randomUUID();
  return withTenant(user.tenantId, async (tx) => {
    const done: string[] = [];
    const skipped: { number: string; why: string }[] = [];
    for (const x of new Map(input.bills.map((y) => [y.id, y])).values()) {
      const b = await lockBill(tx, user.tenantId, x.id);
      if (!b) {
        skipped.push({ number: "?", why: "not found" });
        continue;
      }
      const why = editable(b) ?? (b.salesperson?.trim() ? `already has ${b.salesperson}` : null);
      if (why) {
        skipped.push({ number: b.number, why });
        continue;
      }
      const p = byId.get(x.salesperson_id)!;
      await save(tx, user, b, { salesperson: { from: null, to: p.name } }, { salesperson: p.name, salesperson_id: p.id }, input.reason, batch);
      done.push(b.number);
    }
    return { batch, done, skipped, reason: input.reason };
  });
}

/** A bill's edits, oldest first (its page timeline). Private-note values only for people who may see the private note. */
export async function billEdits(user: OcUser, billId: string) {
  requireAccess(user, "account_view");
  const rows = await withTenant(user.tenantId, (tx) =>
    tx.execute<{ id: string; at: string; by: string; reason: string; changes: Changes; batch_id: string | null }>(sql`
      select id, to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at, created_by_name as by, reason, changes, batch_id
        from order_capture.bill_edits where tenant_id = ${user.tenantId} and bill_id = ${billId} order by created_at, id`),
  );
  const seePrivate = can(user, "bill_make");
  return rows.rows.map((r) => ({
    ...r,
    changes: Object.fromEntries(
      Object.entries(r.changes).map(([k, v]) => [k, k === "private_note" && !seePrivate ? { from: null, to: null } : v]),
    ) as Changes,
  }));
}

/** "Salesperson: (none) → bindu; Terms: Due on receipt → Net 15" (private note values hidden when null both sides). */
export function changesText(c: Changes): string {
  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return EDIT_FIELDS.filter((k) => c[k])
    .map((k) => {
      const v = c[k]!;
      if (k === "private_note" && v.from === null && v.to === null) return "Private note changed";
      const show = (x: string | null) => (x === null || x === "" ? "(none)" : k === "due_date" ? day(x) : x.length > 60 ? `${x.slice(0, 57)}…` : x);
      return `${FIELD_LABEL[k]}: ${show(v.from)} → ${show(v.to)}`;
    })
    .join("; ");
}

export interface NoSalespersonBill {
  id: string;
  number: string;
  bill_date: string;
  name: string;
  total: string;
  /** the suggested person: the customer's other bills, else who took the order */
  suggestion: { id: string; name: string; why: "customer" | "order" } | null;
}

/** Bills without a salesperson (not cancelled, not opening / 20 L), newest first, with a suggestion each. */
export async function noSalespersonBills(user: OcUser, limit = 200): Promise<{ count: number; bills: NoSalespersonBill[]; more: boolean }> {
  requireAccess(user, "ledger_view");
  const people = can(user, "bill_edit") || user.isSupport ? await salespeople(user.tenantId) : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  const byName = new Map(people.map((p) => [p.name.trim().toLowerCase(), p]));
  return withTenant(user.tenantId, async (tx) => {
    const where = sql`b.tenant_id = ${user.tenantId} and b.cancelled_at is null and b.source in ('plantops', 'zoho')
      and not ${sql.raw(OPENING_SQL("b"))} and nullif(trim(b.salesperson), '') is null`;
    const [{ n }] = (await tx.execute<{ n: number }>(sql`select count(*)::int as n from order_capture.bills b where ${where}`)).rows as [{ n: number }];
    const rows = (
      await tx.execute<{ id: string; number: string; bill_date: string; total: string; name: string; cust: string | null; entered_by: string | null }>(sql`
        select b.id, b.number, b.bill_date::text, b.total::text, coalesce(cu.name, zc.name, b.customer_name) as name,
               coalesce(b.customer_id, zc.customer_id) as cust, o.entered_by
          from order_capture.bills b
          left join order_capture.zoho_contacts zc on zc.tenant_id = b.tenant_id and zc.id = b.zoho_contact_id
          left join order_capture.customers cu on cu.tenant_id = b.tenant_id and cu.id = coalesce(b.customer_id, zc.customer_id)
          left join order_capture.orders o on o.tenant_id = b.tenant_id and o.id = b.order_id
         where ${where}
         order by b.bill_date desc, b.number desc
         limit ${limit + 1}`)
    ).rows;
    const custs = [...new Set(rows.map((r) => r.cust).filter((c): c is string => !!c))];
    const last = new Map<string, { id: string; name: string }>();
    if (people.length && custs.length) {
      const named = await tx.execute<{ cust: string; salesperson_id: string | null; salesperson: string }>(sql`
        select distinct on (cust) coalesce(b.customer_id, zc.customer_id) as cust, b.salesperson_id, b.salesperson
          from order_capture.bills b
          left join order_capture.zoho_contacts zc on zc.tenant_id = b.tenant_id and zc.id = b.zoho_contact_id
         where b.tenant_id = ${user.tenantId} and b.cancelled_at is null and nullif(trim(b.salesperson), '') is not null
           and coalesce(b.customer_id, zc.customer_id) in (${sql.join(custs.map((c) => sql`${c}::uuid`), sql`, `)})
         order by cust, b.bill_date desc, b.created_at desc`);
      for (const r of named.rows) {
        const p = (r.salesperson_id && byId.get(r.salesperson_id)) || byName.get(r.salesperson.trim().toLowerCase());
        if (p) last.set(r.cust, p);
      }
    }
    const bills = rows.slice(0, limit).map((r): NoSalespersonBill => {
      const fromCustomer = r.cust ? last.get(r.cust) : undefined;
      const taker = r.entered_by ? byId.get(r.entered_by) : undefined;
      return {
        id: r.id,
        number: r.number,
        bill_date: r.bill_date,
        name: r.name,
        total: r.total,
        suggestion: fromCustomer ? { ...fromCustomer, why: "customer" } : taker ? { ...taker, why: "order" } : null,
      };
    });
    return { count: n, bills, more: rows.length > limit };
  });
}

/** What the Edit details form starts from: the bill's current details, the people to pick, how many edits it has. */
export async function billEditForm(user: OcUser, billId: string) {
  requireAccess(user, "bill_edit");
  const people = await salespeople(user.tenantId);
  return withTenant(user.tenantId, async (tx) => {
    const b = (
      await tx.execute<BillRow & { edits: number }>(sql`
        select b.id, b.number, b.source, b.customer_name, b.bill_date::text, b.cancelled_at is not null as cancelled, ${sql.raw(OPENING_SQL("b"))} as ob,
               b.salesperson, b.salesperson_id, b.vehicle, b.reference_no, b.terms, b.due_date::text, b.notes, b.private_note,
               (b.sent_to_zoho_at is not null or b.zoho_gst_invoice_no is not null) as zoho_sent,
               (select count(*)::int from order_capture.bill_edits e where e.tenant_id = b.tenant_id and e.bill_id = b.id) as edits
          from order_capture.bills b where b.tenant_id = ${user.tenantId} and b.id = ${billId}`)
    ).rows[0];
    if (!b || editable(b)) return null;
    const vehicles = (
      await tx.execute<{ vehicle: string }>(sql`
        select vehicle from order_capture.bills where tenant_id = ${user.tenantId} and vehicle is not null group by vehicle order by max(created_at) desc limit 30`)
    ).rows.map((r) => r.vehicle);
    return { bill: b, people, vehicles };
  });
}
export type BillEditForm = NonNullable<Awaited<ReturnType<typeof billEditForm>>>;
