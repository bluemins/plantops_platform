// The 20 L tile (owner, 2026-12-19; docs/JAR_ACCOUNT_PHASE_PLAN.md): 20 L customers, what they owe, their money. Kept
// apart from Sales, which counts boxes only. No bills are made here: a 20 L due is the opening due brought in from the
// other app, or a month's dues (Month update). A customer who also buys boxes is one customer with two accounts.
//
// Inside the database a 20 L due is a row of `bills` (source 'opening' / 'jar_month') and 20 L money a row of `payments`
// with account 'jar', so the money rules (src/lib/ledger.ts) are the same as everywhere. On screen it is never a "bill".
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { ModuleSummary } from "@plantops/types";
import { allocatePayment, billDue, ledgerTotals, paise, paymentUnused, rupees, statement, writtenOffIds, type LedgerAccount } from "@/lib/ledger";
import { can, requireAccess } from "./access";
import { audit } from "./audit";
import { linesWithStatus } from "./collections";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, conflict, notFound } from "./http";
import { HAS_BOXES, JAR_BILL } from "./jar-sql";
import { hasJar, istToday, partyFacts, partyScope, reverseAllocations } from "./ledger";
import type { OcUser } from "./session";

const { jarCustomers, jarImports, paymentAllocations, payments } = schema;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const sum = (xs: bigint[]) => xs.reduce((a, b) => a + b, 0n);

/** Each 20 L customer's 20 L dues, 20 L money not used yet, last payment. */
const JAR_ROWS = (t: string) => sql`
  with paid as (select bill_id, sum(amount) s from order_capture.payment_allocations where tenant_id = ${t} group by bill_id),
       adj as (select bill_id, sum(amount) s from order_capture.bill_adjustments where tenant_id = ${t} group by bill_id),
       due as (select b.customer_id as cust, sum(greatest(b.total - coalesce(p.s, 0) - coalesce(a.s, 0), 0)) as due
                 from order_capture.bills b left join paid p on p.bill_id = b.id left join adj a on a.bill_id = b.id
                where b.tenant_id = ${t} and b.cancelled_at is null and ${JAR_BILL("b")} group by 1),
       ahead as (select p.customer_id as cust, sum(p.amount - coalesce((select sum(x.amount) from order_capture.payment_allocations x where x.tenant_id = ${t} and x.payment_id = p.id), 0)) as s
                   from order_capture.payments p where p.tenant_id = ${t} and p.account = 'jar' and p.cancelled_at is null group by 1),
       -- money that went to 20 L: payments on this account, and older ones that paid a 20 L due
       lastpay as (select p.customer_id as cust, max(p.payment_date)::text as d from order_capture.payments p
                    where p.tenant_id = ${t} and p.cancelled_at is null
                      and (p.account = 'jar' or exists (select 1 from order_capture.payment_allocations x join order_capture.bills b on b.tenant_id = x.tenant_id and b.id = x.bill_id and ${JAR_BILL("b")}
                                                         where x.tenant_id = ${t} and x.payment_id = p.id)) group by 1)`;

/** Every 20 L customer with what they owe for 20 L now, what is collected but not posted, and whether they also buy boxes. */
export async function jarList(user: OcUser, q = "") {
  requireAccess(user, "jar_view");
  const text = q.trim().slice(0, 100);
  const digits = text.replace(/\D/g, "");
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    const rows = await tx.execute<{
      customer_id: string; name: string; phone: string; place: string; active: boolean; ref: string; group_name: string | null; pref: string | null;
      opening_due: string; due: string; advance: string; last_paid: string | null; boxes: boolean;
    }>(sql`${JAR_ROWS(t)}
      select j.customer_id, c.name, c.phone, c.place, c.active, string_agg(j.source_ref, ', ' order by j.created_at) as ref, min(j.group_name) as group_name, min(j.payment_pref) as pref,
             sum(j.opening_due)::numeric(18, 2)::text as opening_due, coalesce(max(d.due), 0)::numeric(18, 2)::text as due,
             greatest(coalesce(max(h.s), 0), 0)::numeric(18, 2)::text as advance, max(lp.d) as last_paid, ${HAS_BOXES("c")} as boxes
        from order_capture.jar_customers j
        join order_capture.customers c on c.tenant_id = j.tenant_id and c.id = j.customer_id
        left join due d on d.cust = j.customer_id
        left join ahead h on h.cust = j.customer_id
        left join lastpay lp on lp.cust = j.customer_id
       where j.tenant_id = ${t}
         and (${text} = '' or c.name ilike ${"%" + text + "%"} or c.place ilike ${"%" + text + "%"} or j.source_ref ilike ${"%" + text + "%"} or (${digits.length >= 4} and c.phone like ${"%" + digits + "%"}))
       group by j.customer_id, c.id, c.tenant_id, c.name, c.phone, c.place, c.active
       order by coalesce(max(d.due), 0) desc, c.name`);
    const w = new Map<string, bigint>();
    for (const l of await linesWithStatus(tx, t)) if (l.status === "waiting" && l.account === "jar") w.set(l.customer.id, (w.get(l.customer.id) ?? 0n) + paise(l.amount));
    const list = rows.rows.map((r) => ({ ...r, waiting: rupees(w.get(r.customer_id) ?? 0n) }));
    return {
      customers: list,
      // the plant's total is the owner's and Accounts' (who collect it); Marketing staff see each customer's due only
      totals: can(user, "jar_payments")
        ? {
            count: list.length,
            owing: list.filter((r) => paise(r.due) > 0n).length,
            due: rupees(sum(list.map((r) => paise(r.due)))),
            advance: rupees(sum(list.map((r) => paise(r.advance)))),
            waiting: rupees(sum(list.map((r) => paise(r.waiting)))),
          }
        : null,
      imports: (await tx.select().from(jarImports).where(and(eq(jarImports.tenantId, t), eq(jarImports.kind, "opening")))).map((i) => ({ file: i.fileName, by: i.importedByName, at: i.createdAt.toISOString(), total: i.totalDue, counts: i.counts })),
    };
  });
}
export type JarRowView = Awaited<ReturnType<typeof jarList>>["customers"][number];

/** A 20 L due in words, never "bill": "Opening due", "Nov 2026 dues". */
export function dueName(b: { source: string; number: string; billDate: string }) {
  if (b.source === "opening") return "Opening due";
  const m = /-(\d{4})-(\d{2})(?:-\d+)?$/.exec(b.number);
  const month = m ? `${m[1]}-${m[2]}` : b.billDate.slice(0, 7);
  return `${new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" })} dues`;
}

/** One customer's 20 L account: dues, payments, statement; and what they owe for boxes, for the link to Sales. */
export async function jarAccount(user: OcUser, customerId: string, range: { from?: string; to?: string } = {}) {
  requireAccess(user, "jar_view");
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    const scope = await partyScope(tx, t, { kind: "customer", id: customerId });
    const c = scope.customer!;
    const refs = await tx.select().from(jarCustomers).where(and(eq(jarCustomers.tenantId, t), eq(jarCustomers.customerId, customerId)));
    if (!refs.length) throw notFound("Not a 20 L customer");
    const { rows, L } = await partyFacts(tx, t, customerId, scope.contactIds, "jar");
    const boxes = await boxesOf(tx, t, customerId, scope.contactIds);
    const wo = writtenOffIds(L.adjustments);
    const name = new Map(rows.bills.map((b) => [b.id, dueName(b)]));
    const dues = rows.bills
      .map((b) => {
        const l = L.bills.find((x) => x.id === b.id)!;
        const due = billDue(l, L.allocations, L.adjustments);
        return {
          id: b.id,
          name: name.get(b.id)!,
          number: b.number,
          date: b.billDate,
          total: b.total,
          due: rupees(due > 0n ? due : 0n),
          status: l.cancelled ? ("undone" as const) : due > 0n ? (due < l.total ? ("part_paid" as const) : ("due" as const)) : wo.has(b.id) ? ("written_off" as const) : ("paid" as const),
          note: b.notes,
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
    const pays = rows.payments
      .map((p) => {
        const l = L.payments.find((x) => x.id === p.id)!;
        const unused = p.account === "jar" ? paymentUnused(l, L.allocations) : 0n;
        return {
          id: p.id,
          number: p.number,
          date: p.paymentDate,
          mode: p.mode,
          reference: p.reference,
          amount: p.amount,
          unused: rupees(unused > 0n ? unused : 0n),
          cancelled: !!p.cancelledAt,
          cancel_reason: p.cancelReason,
          /** an older payment of which only a part was for 20 L: cancel it on the boxes account */
          shared: p.account !== "jar",
          for: [...new Set(L.allocations.filter((a) => a.payment_id === p.id).map((a) => name.get(a.bill_id)!))],
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number, "en", { numeric: true }));
    const totals = ledgerTotals(L.bills, L.payments, L.allocations, L.adjustments);
    const words = { ...L, bills: L.bills.map((b) => ({ ...b, number: name.get(b.id)! })) };
    const st = statement(words.bills, L.payments, L.adjustments, { from: range.from && YMD.test(range.from) ? range.from : undefined, to: range.to && YMD.test(range.to) ? range.to : undefined });
    const waiting = (await linesWithStatus(tx, t, sql`l.customer_id = ${customerId}::uuid`)).filter((l) => l.status === "waiting" && l.account === "jar");
    return {
      customer: { id: c.id, name: c.name, phone: c.phone, place: c.place, active: c.active },
      refs: refs.map((r) => ({ ref: r.sourceRef, name: r.sourceName, group: r.groupName, pref: r.paymentPref })),
      totals: { due: rupees(totals.due), advance: rupees(totals.advance), waiting: rupees(sum(waiting.map((l) => paise(l.amount)))) },
      dues,
      open: dues.filter((d) => d.status === "due" || d.status === "part_paid").sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number)),
      payments: pays,
      /** they also have a boxes account: what they owe there (null = no boxes) */
      boxes_due: boxes,
      statement: {
        opening: rupees(st.opening),
        closing: rupees(st.closing),
        rows: st.rows.map((r) => ({ date: r.date, kind: r.kind, name: r.number, debit: rupees(r.debit), credit: rupees(r.credit), balance: rupees(r.balance) })),
      },
    };
  });
}

/** What the customer owes for boxes, or null when they never bought any. */
async function boxesOf(tx: OcTx, t: string, customerId: string, contactIds: string[]) {
  const has = (await tx.execute<{ b: boolean }>(sql`select ${HAS_BOXES("c")} as b from order_capture.customers c where c.tenant_id = ${t} and c.id = ${customerId}::uuid`)).rows[0]?.b;
  if (!has) return null;
  const { L } = await partyFacts(tx, t, customerId, contactIds, "sales");
  return rupees(ledgerTotals(L.bills, L.payments, L.allocations, L.adjustments).due);
}

/** For the customer's page in Sales: their 20 L due, or null when they aren't a 20 L customer. */
export async function jarDueOf(user: OcUser, customerId: string) {
  requireAccess(user, "jar_view");
  return withTenant(user.tenantId, async (tx) => {
    if (!(await hasJar(tx, user.tenantId, customerId))) return null;
    const { L } = await partyFacts(tx, user.tenantId, customerId, [], "jar");
    return rupees(ledgerTotals(L.bills, L.payments, L.allocations, L.adjustments).due);
  });
}

/** Everything 20 L customers owe, for the Business Overview's separate line; null = the plant has no 20 L customers. */
export async function jarOwed(tenantId: string): Promise<bigint | null> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.execute<{ n: number; due: string }>(sql`${JAR_ROWS(tenantId)}
      select (select count(*)::int from order_capture.jar_customers where tenant_id = ${tenantId}) as n, coalesce(sum(due), 0)::numeric(18, 2)::text as due from due`);
    return r.rows[0]?.n ? paise(r.rows[0].due) : null;
  });
}

/** The launcher tile: counts only. No badges at all = the plant has no 20 L customers, and the launcher hides the tile. */
export async function jarTile(tenantId: string): Promise<ModuleSummary> {
  return withTenant(tenantId, async (tx) => {
    const r = (
      await tx.execute<{ n: number; owing: number }>(sql`${JAR_ROWS(tenantId)}
        select (select count(distinct customer_id)::int from order_capture.jar_customers where tenant_id = ${tenantId}) as n, count(*) filter (where due > 0)::int as owing from due`)
    ).rows[0]!;
    if (!r.n) return { badges: [] };
    const badges: ModuleSummary["badges"] = [{ text: `${r.n} customer${r.n === 1 ? "" : "s"}`, tone: "info" }];
    badges.push(r.owing ? { text: `${r.owing} ${r.owing === 1 ? "owes" : "owe"}`, tone: "warn" } : { text: "Nobody owes", tone: "ok" });
    const waiting = (await linesWithStatus(tx, tenantId)).filter((l) => l.status === "waiting" && l.account === "jar").length;
    if (waiting) badges.push({ text: `${waiting} to post`, tone: "warn" });
    return { badges };
  });
}

// ---------- customers with both accounts (owner's check) ----------

/** Customers who buy boxes and 20 L: both dues and every payment with the account it is on. */
export async function jarCheck(user: OcUser) {
  requireAccess(user, "jar_check");
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    const both = await tx.execute<{ id: string; name: string; place: string; phone: string }>(sql`
      select c.id, c.name, c.place, c.phone from order_capture.customers c
       where c.tenant_id = ${t} and exists (select 1 from order_capture.jar_customers j where j.tenant_id = ${t} and j.customer_id = c.id) and ${HAS_BOXES("c")}
       order by lower(c.name)`);
    const out = [];
    for (const c of both.rows) {
      const scope = await partyScope(tx, t, { kind: "customer", id: c.id });
      const share = async (a: LedgerAccount) => {
        const { rows, L } = await partyFacts(tx, t, c.id, scope.contactIds, a);
        const x = ledgerTotals(L.bills, L.payments, L.allocations, L.adjustments);
        return { rows, due: rupees(x.due), advance: rupees(x.advance) };
      };
      const [boxes, jar] = [await share("sales"), await share("jar")];
      const jarPart = new Map(jar.rows.payments.map((p) => [p.id, p.amount]));
      const all = new Map([...jar.rows.payments, ...boxes.rows.payments].map((p) => [p.id, p]));
      out.push({
        ...c,
        boxes: { due: boxes.due, advance: boxes.advance },
        jar: { due: jar.due, advance: jar.advance },
        payments: [...all.values()]
          .filter((p) => !p.cancelledAt)
          .map((p) => {
            const onBoxes = boxes.rows.payments.find((x) => x.id === p.id)?.amount ?? null;
            const onJar = jarPart.get(p.id) ?? null;
            return {
              id: p.id,
              number: p.number,
              date: p.paymentDate,
              mode: p.mode,
              account: p.account,
              amount: rupees(paise(onBoxes ?? "0") + paise(onJar ?? "0")),
              on_boxes: onBoxes !== null,
              /** an older payment that paid both kinds: how much went to each */
              split: onBoxes && onJar ? { boxes: onBoxes, jar: onJar } : null,
              can_move: p.source === "plantops",
            };
          })
          .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number, "en", { numeric: true })),
      });
    }
    return out;
  });
}

export const MoveInput = z.object({ to: z.enum(["sales", "jar"]), reason: z.string().trim().min(3, "Please give a reason (at least 3 letters)").max(300) });

/**
 * Owner: the whole payment was for the other account. What it paid is undone and it pays the other account's dues, oldest
 * first; the rest stays there as advance. The amount, date and number never change.
 */
export async function movePayment(user: OcUser, id: string, input: z.infer<typeof MoveInput>) {
  requireAccess(user, "payment_move");
  return withTenant(user.tenantId, async (tx) => {
    const t = user.tenantId;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.payment'), hashtext(${t}))`);
    const [p] = await tx.select().from(payments).where(and(eq(payments.tenantId, t), eq(payments.id, id))).for("update");
    if (!p) throw notFound("Payment not found");
    if (p.cancelledAt) throw conflict(`Payment ${p.number} is cancelled.`);
    if (p.source !== "plantops" || !p.customerId) throw badRequest("A payment brought in from Zoho can't be moved.");
    if (input.to === "jar" && !(await hasJar(tx, t, p.customerId))) throw badRequest(`${p.customerName} isn't a 20 L customer.`);
    const scope = await partyScope(tx, t, { kind: "customer", id: p.customerId });
    if (p.account === input.to) {
      // an older payment that paid both: "to boxes" takes back what it paid on 20 L
      const jar = (await partyFacts(tx, t, p.customerId, scope.contactIds, "jar")).rows.payments.some((x) => x.id === id);
      if (p.account === "jar" || !jar) throw conflict(`Payment ${p.number} is already there. Reload the page.`);
    }
    await reverseAllocations(tx, user, { paymentId: id });
    if (p.account !== input.to) await tx.update(payments).set({ account: input.to }).where(and(eq(payments.tenantId, t), eq(payments.id, id)));
    const { rows, L } = await partyFacts(tx, t, p.customerId, scope.contactIds, input.to);
    const open = L.bills.map((b) => ({ id: b.id, number: b.number, bill_date: b.bill_date, due: billDue(b, L.allocations, L.adjustments) })).filter((b) => b.due > 0n);
    const { allocations, unused } = allocatePayment(paise(p.amount), open);
    if (allocations.length)
      await tx.insert(paymentAllocations).values(allocations.map((a) => ({ tenantId: t, paymentId: id, billId: a.bill_id, amount: rupees(a.amount), allocatedOn: istToday(), createdBy: user.userId, createdByName: user.name })));
    const paid = allocations.map((a) => rows.bills.find((b) => b.id === a.bill_id)!).map((b) => (input.to === "jar" ? dueName(b) : b.number));
    await audit(tx, user, "payment.move", id, { number: p.number, customer: p.customerName, amount: p.amount, to: input.to, reason: input.reason, paid, advance: rupees(unused) });
    return { number: p.number, customer: p.customerName, to: input.to, paid, advance: rupees(unused) };
  });
}

// ---------- CSV (owner) ----------

export async function jarCsvRows(user: OcUser) {
  requireAccess(user, "ledger_export");
  const { customers } = await jarList(user);
  return [
    ["Ref", "Name", "Mobile", "Place", "Group", "Payment preference", "Owes for 20 L", "Paid ahead", "Collected, not posted", "Last paid", "Also buys boxes"],
    ...customers.map((c) => [c.ref, c.name, c.phone, c.place, c.group_name ?? "", c.pref ?? "", c.due, c.advance, c.waiting, c.last_paid ?? "", c.boxes ? "yes" : ""]),
  ];
}
