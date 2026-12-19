// "Find a bill" (owner, 2026-12-05; docs/FIND_BILL_PHASE_PLAN.md): any sales or purchase bill by a number, and each bill's
// whole story (status line + dated steps) from what is already saved. Reads only; no table of its own.
import { billEdits, changesText } from "./bill-edit";
import { sql } from "drizzle-orm";
import { purchaseSteps, salesSteps, storyStatus, type StoryPayment } from "@/lib/bill-story";
import { billStatus, paise, rupees, type BillStatus, type LedgerBill } from "@/lib/ledger";
import { money } from "@/lib/money";
import { PROMISE_LABEL, promiseStates } from "@/lib/promises";
import { formatRef } from "@/lib/ref";
import { can, requireAccess } from "./access";
import { withTenant } from "./db";
import { PAYMENT_PART } from "./jar-sql";
import { istToday, type BillDetail } from "./ledger";
import { allPromises } from "./promises";
import type { PurchaseBillDetail } from "./purchases";
import type { OcUser } from "./session";

export const FIND_MIN = 2;
export const FIND_LIMIT = 30;

export interface FoundBill {
  kind: "sales" | "purchase";
  id: string;
  number: string;
  /** what the typed text matched, when it isn't the bill's own number */
  matched: { label: string; value: string } | null;
  exact: boolean;
  party: string;
  bill_date: string;
  total: string;
  due: string;
  status: BillStatus;
  status_text: string;
  status_tone: ReturnType<typeof storyStatus>["tone"];
}

const MATCH_LABEL: Record<string, string> = {
  inv: "GST invoice",
  order_inv: "Zoho invoice no. on the order",
  reference: "Reference",
  vendor_inv: "Vendor's invoice",
  po: "PO",
};

/** Bills whose number (or GST invoice / vendor's invoice / reference no.) holds the typed text. Exact matches first. */
export async function findBills(user: OcUser, raw: string): Promise<{ q: string; bills: FoundBill[]; more: boolean }> {
  requireAccess(user, "find_bill");
  const q = raw.trim().slice(0, 60);
  if (q.length < FIND_MIN) return { q, bills: [], more: false };
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const low = q.toLowerCase();
  const today = istToday();
  return withTenant(user.tenantId, async (tx) => {
    type Row = { id: string; number: string; field: string; value: string; party: string; bill_date: string; due_date: string | null; total: string; paid: string; due: string; cancelled: boolean; wo: boolean };
    const sales = can(user, "ledger_view")
      ? (
          await tx.execute<Row>(sql`
            with m as (
              select b.id, f.field, f.value
                from order_capture.bills b
                left join order_capture.orders o on o.tenant_id = b.tenant_id and o.id = b.order_id
                cross join lateral (values ('number', b.number), ('inv', b.zoho_gst_invoice_no), ('order_inv', o.invoice_no), ('reference', b.reference_no)) f(field, value)
               where b.tenant_id = ${user.tenantId} and f.value ilike ${like}),
            one as (select distinct on (id) id, field, value from m order by id, (lower(value) = ${low}) desc, (field = 'number') desc)
            select b.id, b.number, one.field, one.value, coalesce(cu.name, zc.name, b.customer_name) as party, b.bill_date::text, b.due_date::text, b.total::text,
                   coalesce((select sum(a.amount) from order_capture.payment_allocations a where a.tenant_id = b.tenant_id and a.bill_id = b.id), 0)::numeric(18, 2)::text as paid,
                   (b.total - coalesce((select sum(a.amount) from order_capture.payment_allocations a where a.tenant_id = b.tenant_id and a.bill_id = b.id), 0)
                            - coalesce((select sum(x.amount) from order_capture.bill_adjustments x where x.tenant_id = b.tenant_id and x.bill_id = b.id), 0))::numeric(18, 2)::text as due,
                   b.cancelled_at is not null as cancelled,
                   exists (select 1 from order_capture.bill_adjustments x where x.tenant_id = b.tenant_id and x.bill_id = b.id and x.kind = 'write_off') as wo
              from one join order_capture.bills b on b.tenant_id = ${user.tenantId} and b.id = one.id
              left join order_capture.zoho_contacts zc on zc.tenant_id = b.tenant_id and zc.id = b.zoho_contact_id
              left join order_capture.customers cu on cu.tenant_id = b.tenant_id and cu.id = coalesce(b.customer_id, zc.customer_id)
             order by (lower(one.value) = ${low}) desc, b.bill_date desc, b.number desc
             limit ${FIND_LIMIT + 1}`)
        ).rows
      : [];
    const purchases = can(user, "purchases_view")
      ? (
          await tx.execute<Row>(sql`
            with m as (
              select b.id, f.field, f.value
                from order_capture.purchase_bills b
                cross join lateral (values ('number', b.number), ('vendor_inv', b.vendor_invoice_no), ('po', b.po_number)) f(field, value)
               where b.tenant_id = ${user.tenantId} and f.value ilike ${like}),
            one as (select distinct on (id) id, field, value from m order by id, (lower(value) = ${low}) desc, (field = 'number') desc)
            select b.id, b.number, one.field, one.value, coalesce(v.name, b.vendor_name) as party, b.bill_date::text, b.due_date::text, b.total::text,
                   coalesce((select sum(a.amount) from order_capture.vendor_payment_allocations a where a.tenant_id = b.tenant_id and a.bill_id = b.id), 0)::numeric(18, 2)::text as paid,
                   (b.total - coalesce((select sum(a.amount) from order_capture.vendor_payment_allocations a where a.tenant_id = b.tenant_id and a.bill_id = b.id), 0))::numeric(18, 2)::text as due,
                   b.cancelled_at is not null as cancelled, false as wo
              from one join order_capture.purchase_bills b on b.tenant_id = ${user.tenantId} and b.id = one.id
              left join order_capture.vendors v on v.tenant_id = b.tenant_id and v.id = b.vendor_id
             order by (lower(one.value) = ${low}) desc, b.bill_date desc, b.number desc
             limit ${FIND_LIMIT + 1}`)
        ).rows
      : [];
    const view = (kind: FoundBill["kind"]) => (r: Row): FoundBill => {
      const due = r.cancelled ? 0n : paise(r.due);
      const L: LedgerBill = { id: r.id, number: r.number, bill_date: r.bill_date, due_date: r.due_date, total: paise(r.total), cancelled: r.cancelled, order_id: null };
      const status = billStatus(L, due, today, r.wo);
      const s = storyStatus({ status, due_date: r.due_date, paid: r.paid, today });
      return {
        kind,
        id: r.id,
        number: r.number,
        matched: r.field === "number" ? null : { label: MATCH_LABEL[r.field] ?? r.field, value: r.value },
        exact: r.value.toLowerCase() === low,
        party: r.party,
        bill_date: r.bill_date,
        total: r.total,
        due: rupees(due > 0n ? due : 0n),
        status,
        status_text: s.text,
        status_tone: s.tone,
      };
    };
    const all = [...sales.map(view("sales")), ...purchases.map(view("purchase"))].sort(
      (a, b) => Number(b.exact) - Number(a.exact) || b.bill_date.localeCompare(a.bill_date) || a.number.localeCompare(b.number),
    );
    return { q, bills: all.slice(0, FIND_LIMIT), more: all.length > FIND_LIMIT };
  });
}

/** Where "Find" goes: the one bill when exactly one matches exactly (or only one matches at all); else the list. */
export function findTarget(found: { bills: FoundBill[] }): string | null {
  const exact = found.bills.filter((b) => b.exact);
  const one = exact.length === 1 ? exact[0] : exact.length === 0 && found.bills.length === 1 ? found.bills[0] : undefined;
  return one ? billHref(one) : null;
}
export const billHref = (b: { kind: FoundBill["kind"]; id: string }) => (b.kind === "sales" ? `/bills/${b.id}` : `/purchases/bills/${b.id}`);

/** a timestamp column as ISO text (UTC), which every JavaScript Date reads */
const ISO = (col: string) => sql.raw(`to_char(${col} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`);
const iso = (d: Date | string | null) => (d === null ? null : typeof d === "string" ? new Date(d).toISOString() : d.toISOString());

/** A sales bill's status line and steps, from its page's data plus the times and names the page doesn't load. */
export async function salesBillStory(user: OcUser, b: BillDetail) {
  const today = istToday();
  const facts = await withTenant(user.tenantId, async (tx) => {
    const [extra] = (
      await tx.execute<{ created_at: string; sent_at: string | null; sent_by: string | null; needs_gst: boolean }>(sql`
        select ${ISO('created_at')} as created_at, ${ISO('sent_to_zoho_at')} as sent_at, sent_to_zoho_by_name as sent_by, needs_gst
          from order_capture.bills where tenant_id = ${user.tenantId} and id = ${b.id}`)
    ).rows;
    const order = b.order
      ? (
          await tx.execute<{ id: string; ref_no: number; entered_at: string; entered_by: string; delivered_at: string | null; delivered_by: string | null; batch_no: string | null; version: number }>(sql`
            select id, ref_no, ${ISO('created_at')} as entered_at, entered_by_name as entered_by, ${ISO('delivered_at')} as delivered_at, delivered_by_name as delivered_by, batch_no, version
              from order_capture.orders where tenant_id = ${user.tenantId} and id = ${b.order.id}`)
        ).rows[0]
      : undefined;
    const lines = order
      ? (
          await tx.execute<{ quantity: number; unit: string; product_name: string; free: boolean }>(sql`
            select quantity, unit, product_name, free from order_capture.order_lines
             where tenant_id = ${user.tenantId} and order_id = ${order.id} and version = ${order.version} order by line_no`)
        ).rows
      : [];
    const pays = (
      await tx.execute<{ number: string; date: string; amount: string; mode: string; by: string; source: string; cancel_reason: string | null; created_at: string }>(sql`
        select p.number, a.allocated_on::text as date, a.amount::text, p.mode, a.created_by_name as by, p.source, p.cancel_reason, ${ISO('a.created_at')} as created_at
          from order_capture.payment_allocations a
          join order_capture.payments p on p.tenant_id = a.tenant_id and p.id = a.payment_id
         where a.tenant_id = ${user.tenantId} and a.bill_id = ${b.id}`)
    ).rows;
    const adjs = (
      await tx.execute<{ kind: string; amount: string; reason: string; date: string; by: string }>(sql`
        select kind, amount::text, reason, adjusted_on::text as date, created_by_name as by
          from order_capture.bill_adjustments where tenant_id = ${user.tenantId} and bill_id = ${b.id}`)
    ).rows;
    const inv = b.gst_invoice_no
      ? (
          await tx.execute<{ at: string; by: string | null }>(sql`
            select ${ISO('at')} as at, details ->> 'by' as by from order_capture.audit_log
             where tenant_id = ${user.tenantId} and action = 'bill.gst_invoice' and target = ${b.id} and details ->> 'to' = ${b.gst_invoice_no}
             order by at desc limit 1`)
        ).rows[0]
      : undefined;
    return { extra: extra!, order, lines, pays, adjs, inv };
  });
  const more = facts.lines.length > 3 ? ` +${facts.lines.length - 3} more` : "";
  const products = facts.lines.slice(0, 3).map((l) => `${l.quantity} ${l.unit} ${l.product_name}${l.free ? " (free)" : ""}`).join(", ") + more;
  const payments: StoryPayment[] = facts.pays.map((p) => ({
    number: p.number,
    date: p.date,
    amount: p.amount,
    mode: p.mode,
    by: p.by,
    from_zoho: p.source === "zoho",
    cancel_reason: p.cancel_reason,
    created_at: iso(p.created_at)!,
  }));
  const paid = facts.pays.reduce((a, p) => a + paise(p.amount), 0n);
  const status = storyStatus({ status: b.status, due_date: b.due_date, paid: rupees(paid), today });
  const steps = salesSteps({
    today,
    can_read_order: can(user, "read"),
    bill: {
      number: b.number,
      source: b.source,
      opening_balance: b.opening_balance,
      bill_date: b.bill_date,
      due_date: b.due_date,
      total: b.total,
      created_at: iso(facts.extra.created_at)!,
      created_by: b.created_by,
      gst: facts.extra.needs_gst,
    },
    order: facts.order
      ? {
          id: facts.order.id,
          ref: formatRef(facts.order.ref_no),
          entered_at: iso(facts.order.entered_at)!,
          entered_by: facts.order.entered_by,
          products,
          delivered_at: iso(facts.order.delivered_at),
          delivered_by: facts.order.delivered_by,
          batch_no: facts.order.batch_no,
        }
      : null,
    gst:
      facts.extra.needs_gst || b.gst_invoice_no
        ? { sent_at: iso(facts.extra.sent_at), sent_by: facts.extra.sent_by, invoice_no: b.gst_invoice_no, invoice_at: iso(facts.inv?.at ?? null), invoice_by: facts.inv?.by ?? null }
        : null,
    payments,
    adjustments: facts.adjs,
    edits: (await billEdits(user, b.id)).map((e) => ({ at: e.at, by: e.by, text: changesText(e.changes), reason: e.reason })),
    cancelled: b.cancelled,
    status: b.status,
    due: b.due,
  });
  const settled = facts.adjs.reduce((a, x) => a + paise(x.amount), 0n);
  return { status, steps, paid: rupees(paid), settled: rupees(settled), promise: await billPromise(user, b, today) };
}

/** The customer's promise to pay (Accounts desk), while this bill is still owed: "Promised 8 Dec, ₹3,260 (noted by …)". */
async function billPromise(user: OcUser, b: BillDetail, today: string): Promise<string | null> {
  if (!b.party || b.cancelled || b.due === "0.00" || !can(user, "accounts_desk")) return null;
  const party = b.party;
  const key = `${party.kind === "customer" ? "c" : "z"}:${party.id}`;
  const promises = (await allPromises(user.tenantId)).filter((p) => p.customer_key === key);
  if (!promises.length) return null;
  const pays = await withTenant(user.tenantId, (tx) =>
    tx.execute<{ payment_date: string; amount: string }>(sql`
      select p.payment_date::text, ${PAYMENT_PART("p", "sales")}::numeric(18, 2)::text as amount from order_capture.payments p
        left join order_capture.zoho_contacts zc on zc.tenant_id = p.tenant_id and zc.id = p.zoho_contact_id
       where p.tenant_id = ${user.tenantId} and p.cancelled_at is null and ${PAYMENT_PART("p", "sales")} > 0
         and ${party.kind === "customer" ? sql`coalesce(p.customer_id, zc.customer_id) = ${party.id}` : sql`p.zoho_contact_id = ${party.id}`}`),
  );
  const current = promiseStates(promises, pays.rows.map((r) => ({ customer_key: key, payment_date: r.payment_date, amount: paise(r.amount) })), today).current;
  if (!current) return null;
  const on = new Date(`${current.promised_on}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${PROMISE_LABEL[current.state]}: ${on}${current.amount !== null ? `, ${money(current.amount)}` : ""} (noted by ${current.by})`;
}

/** A purchase bill's status line and steps. */
export async function purchaseBillStory(user: OcUser, b: PurchaseBillDetail) {
  const today = istToday();
  const facts = await withTenant(user.tenantId, async (tx) => {
    const [extra] = (
      await tx.execute<{ created_at: string }>(sql`select ${ISO('created_at')} as created_at from order_capture.purchase_bills where tenant_id = ${user.tenantId} and id = ${b.id}`)
    ).rows;
    const pays = (
      await tx.execute<{ number: string; date: string; amount: string; mode: string; by: string; source: string; cancel_reason: string | null; created_at: string }>(sql`
        select p.number, a.allocated_on::text as date, a.amount::text, p.mode, a.created_by_name as by, p.source, p.cancel_reason, ${ISO('a.created_at')} as created_at
          from order_capture.vendor_payment_allocations a
          join order_capture.vendor_payments p on p.tenant_id = a.tenant_id and p.id = a.payment_id
         where a.tenant_id = ${user.tenantId} and a.bill_id = ${b.id}`)
    ).rows;
    return { extra: extra!, pays };
  });
  const payments: StoryPayment[] = facts.pays.map((p) => ({ ...p, from_zoho: p.source === "zoho", created_at: iso(p.created_at)! }));
  const paid = facts.pays.reduce((a, p) => a + paise(p.amount), 0n);
  const status = storyStatus({ status: b.status, due_date: b.due_date, paid: rupees(paid), today, vendor: true });
  const steps = purchaseSteps({
    today,
    bill: { number: b.number, source: b.source, bill_date: b.bill_date, due_date: b.due_date, total: b.total, created_at: iso(facts.extra.created_at)!, created_by: b.created_by, gst: b.gst_bill },
    copies: b.copies.map((c) => ({ content_type: c.content_type, by: c.by, at: c.at })),
    payments,
    cancelled: b.cancelled,
    status: b.status,
    due: b.due,
  });
  return { status, steps, paid: rupees(paid) };
}
