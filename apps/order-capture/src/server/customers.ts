// The plant's customers (docs/ORDER_CAPTURE_PHASE_PLAN.md "Customers"): name, phone, place - nothing else. Rules,
// checked here on the server through the access table:
//   * owner and Order desk add, edit name / place and switch customers off / on; PlantOps support only reads
//   * the phone (normalised Indian mobile) is the customer's identity: one customer per phone per plant (the
//     database's unique index is the final guard); only the owner may change it, with a reason (customer-details.ts, D3)
//   * customers are switched off, never deleted; old orders keep their own copy of name / phone / place
//   * every change goes into the audit log ("Recent changes")
import { and, asc, eq, ilike, inArray, like, or, sql } from "drizzle-orm";
import { z } from "zod";
import { normalisePhone } from "@plantops/module-kit/phone";
import { LETTERS, type Letter } from "@/lib/letters";
import { clean, NAME_MAX, NAME_MIN, PHONE_TYPED_MAX, PLACE_MAX, PLACE_MIN } from "@/lib/upload";
import { can, requireAccess } from "./access";
import { latestLocations } from "./customer-details";
import { listBalances, writtenOffBy } from "./ledger";
import { ONLY_JAR } from "./jar-sql";
import { audit } from "./audit";
import { latestConsents, recordConsent } from "./consent";
import { customerOfPhone, extraPhoneOwner } from "./drop/shops";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, notFound } from "./http";
import type { OcUser } from "./session";

const { customers } = schema;

export interface CustomerView {
  id: string;
  name: string;
  phone: string;
  place: string;
  active: boolean;
  /** WhatsApp reorder reminders: the newest answer (null = never asked) */
  reminders: "granted" | "declined" | "withdrawn" | null;
}
const view = (c: typeof customers.$inferSelect, reminders: CustomerView["reminders"] = null): CustomerView => ({
  id: c.id,
  name: c.name,
  phone: c.phone,
  place: c.place,
  active: c.active,
  reminders,
});
/** The views with each customer's newest reminder answer. */
async function views(tx: OcTx, tenantId: string, rows: (typeof customers.$inferSelect)[]) {
  const consents = await latestConsents(tx, tenantId, rows.map((c) => c.id));
  return rows.map((c) => view(c, consents.get(c.id)?.status ?? null));
}

// ---------- inputs ----------
export const Name = z.string().transform(clean).pipe(z.string().min(NAME_MIN, "Please enter the customer's name (at least 2 letters)").max(NAME_MAX, `A name has at most ${NAME_MAX} characters`));
export const Place = z.string().transform(clean).pipe(z.string().min(PLACE_MIN, "Please enter the place (at least 2 letters)").max(PLACE_MAX, `A place has at most ${PLACE_MAX} characters`));
export const CustomerInput = z.object({ name: Name, phone: z.string().trim().max(PHONE_TYPED_MAX, "Please enter a 10-digit mobile number"), place: Place }).strict();
/** The phone is not here on purpose: it can't be changed. A request that sends one is refused (strict). */
export const CustomerPatch = z
  .object({
    name: Name.optional(),
    place: Place.optional(),
    active: z.boolean().optional(),
    /** staff ticked / unticked "Agreed to WhatsApp reminders" after reading the question out on the phone */
    reminders: z.boolean().optional(),
    phone: z.never({ error: "The phone can't be changed: a different number is a new customer" }).optional(),
  })
  .strict();

/**
 * The customer with this (normalised) phone in this plant, switched on or off: its main phone (the mobile), else one of
 * its Drop extra phones (owner, 2026-11-08: an extra phone is the same shop for the bot, Calls, a new order and the
 * customer list).
 */
export async function findByPhone(tx: OcTx, tenantId: string, phone: string) {
  return (await customerOfPhone(tx, tenantId, phone))?.customer ?? null;
}

// ---------- reading ----------
/**
 * The list screen: switched-on customers by name (and switched-off ones when asked), searched by name, place or
 * phone digits; at most `limit`. `off` = how many are switched off, for the "Show switched-off" tick.
 */
/** A name's letter on the customer list's strip (`LETTERS`): its first A–Z letter, else "#". */
const firstLetter = sql<string>`case when upper(left(btrim(${customers.name}), 1)) between 'A' and 'Z' then upper(left(btrim(${customers.name}), 1)) else '#' end`;

/** The customer's pin now is a 'set' (Shop map SM1): the newest location row, unless it is a clear. */
const pinNow = sql`(select l.kind from order_capture.customer_locations l
  where l.tenant_id = ${customers.tenantId} and l.customer_id = ${customers.id} order by l.created_at desc limit 1)`;

export async function listCustomers(user: OcUser, opts: { q?: string; showOff?: boolean; limit?: number; letter?: Letter; onlyIds?: string[]; loc?: "yes" | "no"; withJar?: boolean } = {}) {
  requireAccess(user, "view_customers");
  const q = (opts.q ?? "").trim();
  const digits = normalisePhone(q) ?? q.replace(/\D/g, "");
  return withTenant(user.tenantId, async (tx) => {
    // 20 L customers who never bought boxes have their own tile (owner, 2026-12-19): not on this list (New order still finds them: withJar)
    const mine = opts.withJar ? eq(customers.tenantId, user.tenantId) : and(eq(customers.tenantId, user.tenantId), sql`not ${ONLY_JAR("customers")}`)!;
    const where = [mine];
    if (!opts.showOff) where.push(eq(customers.active, true));
    // the brand filter: only these customers (none = an empty list)
    if (opts.onlyIds) where.push(opts.onlyIds.length ? inArray(customers.id, opts.onlyIds) : sql`false`);
    // the letters that have a customer (search and switched-off respected, the picked letter not), for greying the rest
    // the location filter (Shop map SM1): who sees shop locations only
    const pins = can(user, "location_view");
    if (pins && opts.loc) where.push(opts.loc === "yes" ? sql`${pinNow} = 'set'` : sql`${pinNow} is distinct from 'set'`);
    const lettersWhere = [...where];
    if (opts.letter) where.push(sql`${firstLetter} = ${opts.letter}`);
    if (q) {
      const text = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      const match = or(ilike(customers.name, text), ilike(customers.place, text), ...(digits.length >= 3 ? [like(customers.phone, `%${digits}%`)] : []))!;
      where.push(match);
      lettersWhere.push(match);
    }
    const letterRows = await tx.selectDistinct({ l: firstLetter }).from(customers).where(and(...lettersWhere));
    const letters = LETTERS.filter((l) => letterRows.some((r) => r.l === l));
    const limit = opts.limit ?? 200;
    const rows = await tx.select().from(customers).where(and(...where)).orderBy(asc(sql`lower(${customers.name})`), asc(customers.place)).limit(limit + 1);
    const [counts] = await tx
      .select({ total: sql<number>`count(*)::int`, off: sql<number>`count(*) filter (where not ${customers.active})::int` })
      .from(customers)
      .where(mine);
    const shown = rows.slice(0, limit);
    // what each customer owes: owner only (and support, read-only); never sent to anyone else
    const balances = can(user, "ledger_totals") ? await listBalances(tx, user.tenantId, shown.map((c) => c.id)) : null;
    // what was written off (owner, 2026-11-20): the same people as the balances
    const writtenOff = balances ? Object.fromEntries(Object.entries(await writtenOffBy(tx, user.tenantId, shown.map((c) => c.id))).map(([id, w]) => [id, w.amount])) : null;
    // "📍 16 of 976 customers have a shop location" + each shown row's pin date (switched-off customers not counted)
    let locations: { pinned: number; active: number; at: Record<string, string> } | null = null;
    if (pins) {
      const [n] = await tx
        .select({ active: sql<number>`count(*)::int`, pinned: sql<number>`count(*) filter (where ${pinNow} = 'set')::int` })
        .from(customers)
        .where(and(mine, eq(customers.active, true)));
      const now = await latestLocations(tx, user.tenantId, shown.map((c) => c.id));
      locations = { pinned: n?.pinned ?? 0, active: n?.active ?? 0, at: Object.fromEntries([...now].map(([id, l]) => [id, l.at])) };
    }
    // a search may be for a 20 L customer: say so instead of "no customer matches"
    const text = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const jar =
      q && !opts.withJar && can(user, "jar_view")
        ? ((await tx.execute<{ n: number }>(sql`select count(*)::int as n from order_capture.customers c where c.tenant_id = ${user.tenantId} and ${ONLY_JAR("c")}
            and (c.name ilike ${text} or c.place ilike ${text} or (${digits.length >= 3} and c.phone like ${`%${digits}%`}))`)).rows[0]?.n ?? 0)
        : 0;
    return { jarFound: jar, customers: await views(tx, user.tenantId, shown), more: rows.length > limit, total: counts?.total ?? 0, off: counts?.off ?? 0, balances, writtenOff, letters, locations };
  });
}

// ---------- changes (owner and Order desk) ----------
/**
 * Add a customer. A phone that is already in the list never makes a second customer: the existing one comes back
 * (`created: false`) so the screen can show it (and switch it back on).
 */
export async function createCustomer(user: OcUser, input: z.infer<typeof CustomerInput>): Promise<{ created: boolean; customer: CustomerView }> {
  requireAccess(user, "customers");
  const phone = normalisePhone(input.phone);
  if (!phone) throw badRequest("Please enter a 10-digit mobile number");
  return withTenant(user.tenantId, async (tx) => {
    const { created, customer } = await insertCustomer(tx, user, { name: input.name, phoneTyped: input.phone, phone, place: input.place });
    return { created, customer: created ? view(customer) : (await views(tx, user.tenantId, [customer]))[0]! };
  });
}

/**
 * The one way a customer is added (the customer list, and Attended on the Calls tab): one customer per phone per plant.
 * A phone already in the list, also one added by someone else at this moment, gives back that customer (`created:
 * false`) instead of a second one. Audited as "customer.add" (Recent changes).
 */
export async function insertCustomer(tx: OcTx, user: OcUser, c: { name: string; phoneTyped: string; phone: string; place: string }, details: Record<string, unknown> = {}) {
  // a shop's Drop extra phone is that shop, never a new customer
  const owner = await extraPhoneOwner(tx, user.tenantId, c.phone);
  if (owner) return { created: false, customer: (await findByPhone(tx, user.tenantId, c.phone))! };
  const [row] = await tx
    .insert(customers)
    .values({ tenantId: user.tenantId, name: c.name, phoneTyped: c.phoneTyped, phone: c.phone, place: c.place, createdBy: user.userId, createdByName: user.name })
    .onConflictDoNothing({ target: [customers.tenantId, customers.phone] })
    .returning();
  if (!row) return { created: false, customer: (await findByPhone(tx, user.tenantId, c.phone))! };
  await audit(tx, user, "customer.add", row.id, { name: row.name, place: row.place, phone: c.phone, ...details });
  return { created: true, customer: row };
}

/**
 * Edit name / place, switch off / on, or tick / untick "Agreed to WhatsApp reminders" (a consent row, source
 * staff_phone). The phone never changes. Nothing changed = nothing written.
 */
export async function updateCustomer(user: OcUser, id: string, patch: z.infer<typeof CustomerPatch>): Promise<CustomerView> {
  requireAccess(user, "customers");
  if (patch.reminders !== undefined) requireAccess(user, "consent");
  return withTenant(user.tenantId, async (tx) => {
    const [c] = await tx.select().from(customers).where(and(eq(customers.tenantId, user.tenantId), eq(customers.id, id)));
    if (!c) throw notFound("Customer not found");
    if (patch.reminders !== undefined) {
      const status = patch.reminders ? "granted" : "withdrawn";
      if (await recordConsent(tx, user.tenantId, id, { status, source: "staff_phone", by: { userId: user.userId, name: user.name } }))
        await audit(tx, user, "customer.reminders", id, { name: c.name, phone: c.phone, reminders: patch.reminders });
    }
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    if (patch.name !== undefined && patch.name !== c.name) changes.name = { from: c.name, to: patch.name };
    if (patch.place !== undefined && patch.place !== c.place) changes.place = { from: c.place, to: patch.place };
    if (patch.active !== undefined && patch.active !== c.active) changes.active = { from: c.active, to: patch.active };
    if (!Object.keys(changes).length) return (await views(tx, user.tenantId, [c]))[0]!;
    const [u] = await tx
      .update(customers)
      .set({ name: patch.name ?? c.name, place: patch.place ?? c.place, active: patch.active ?? c.active, updatedAt: new Date() })
      .where(and(eq(customers.tenantId, user.tenantId), eq(customers.id, id)))
      .returning();
    await audit(tx, user, "customer.update", id, { name: u!.name, phone: u!.phone, changes });
    return (await views(tx, user.tenantId, [u!]))[0]!;
  });
}
