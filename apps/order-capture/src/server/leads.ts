// WhatsApp leads in Sales (owner, 2026-12-09; docs/WHATSAPP_LEADS_PHASE_PLAN.md; mock-up
// https://claude.ai/artifact/GYB1fP9daJL3a4QzEiwHaz). Rules, checked here on the server through the access table:
//   * the bot sends each chat it couldn't turn into an order (POST /api/bot/v1/leads, its own key); the bot's id makes a
//     retry the same lead; the plant comes from the key, never the request; ORDER_BOT_ORDERS=off doesn't stop leads
//   * owner, Order desk and Marketing staff see and work leads (note, not interested, open again); PlantOps support
//     reads; Make order is New order (owner, Order desk) filled in from the lead, with every New order rule
//   * no rates or amounts anywhere in a lead
//   * status is worked out when the page opens (src/lib/leads.ts), never stored
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { normalisePhone } from "@plantops/module-kit/phone";
import type { NotificationInput } from "@plantops/types";
import { CONVERT_DAYS, formatLeadRef, LEAD_REASON_TEXT, leadState, linesText, NOT_REASON_TEXT, summarise, type LeadState, type StatusEvent, type Summary } from "@/lib/leads";
import { formatRef } from "@/lib/ref";
import { can, requireAccess } from "./access";
import { audit } from "./audit";
import { botAudit, BotError, limit, type BotKey } from "./bot";
import { customerOfPhone } from "./drop/shops";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, conflict, notFound } from "./http";
import type { RateView } from "./rates";
import type { LeadLine, LeadNotReason, LeadReason } from "./schema";
import type { OcUser } from "./session";

const { whatsappLeads, leadEvents, orders } = schema;
const IST = "Asia/Kolkata";

// ---------- the bot sends a lead ----------
const REASONS = ["new_number", "switched_off", "product_not_offered", "over_limit", "sales_unreachable", "ordering_off", "other"] as const;
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
const optText = (max: number) =>
  z
    .string()
    .max(max * 2)
    .nullable()
    .optional()
    .transform((s) => (s ? oneLine(s).slice(0, max) || null : null));

export const LeadInput = z
  .object({
    /** the bot's own id for this lead (its Sheet order id "ORD-20261209-0003"); the same id again = the same lead */
    lead_key: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/, "expected 6-64 letters, digits, - or _"),
    phone: z.string().max(20),
    name: optText(100),
    address: optText(200),
    lines: z
      .array(z.object({ code: z.string().min(1).max(40), label: z.string().min(1).max(80), quantity: z.number().int().min(1).max(100_000) }).strict())
      .min(1)
      .max(20),
    reason: z.enum(REASONS),
    chatted_at: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

export interface BotLeadAnswer {
  created: boolean;
  lead: { ref: string };
}

/** Save a lead the bot sends. A repeated lead_key returns the same lead (`created: false`) and tells nobody again. */
export async function botLead(key: BotKey, input: z.infer<typeof LeadInput>, now = new Date()) {
  limit(`bot-lead:${key.id}`, 30);
  const phone = normalisePhone(input.phone);
  if (!phone) throw new BotError(400, "bad_phone", "Expected a 10-digit Indian mobile number");
  limit(`bot-lead:${key.id}:${phone}`, 5);
  const chattedAt = input.chatted_at ? new Date(input.chatted_at) : now;
  // a time from the future (a wrong clock) is taken as now; one older than a week is refused (a stuck retry)
  if (now.getTime() - chattedAt.getTime() > 7 * 24 * 3_600_000) throw new BotError(400, "bad_request", "chatted_at: older than 7 days");
  const at = chattedAt > now ? now : chattedAt;
  const lines: LeadLine[] = input.lines.map((l) => ({ code: l.code, label: oneLine(l.label), quantity: l.quantity }));

  return withTenant(key.tenant_id, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.lead'), hashtext(${key.tenant_id}))`);
    const [again] = await tx.select().from(whatsappLeads).where(and(eq(whatsappLeads.tenantId, key.tenant_id), eq(whatsappLeads.leadKey, input.lead_key)));
    if (again) {
      await botAudit(tx, key, "bot.lead_repeat", again.id, { ref: formatLeadRef(again.refNo) });
      return { answer: { created: false, lead: { ref: formatLeadRef(again.refNo) } } satisfies BotLeadAnswer, notification: null };
    }
    const [{ next }] = (await tx.select({ next: sql<number>`coalesce(max(${whatsappLeads.refNo}), 0)::int + 1` }).from(whatsappLeads).where(eq(whatsappLeads.tenantId, key.tenant_id))) as [{ next: number }];
    const [lead] = await tx
      .insert(whatsappLeads)
      .values({ tenantId: key.tenant_id, refNo: next, keyId: key.id, leadKey: input.lead_key, phone, name: input.name, address: input.address, lines, reason: input.reason, chattedAt: at })
      .returning();
    const ref = formatLeadRef(next);
    await botAudit(tx, key, "bot.lead", lead!.id, { ref, reason: input.reason, lines: lines.length });
    const known = await customerOfPhone(tx, key.tenant_id, phone);
    return { answer: { created: true, lead: { ref } } satisfies BotLeadAnswer, notification: leadNotification(lead!.id, ref, input.name ?? known?.customer.name ?? null, input.address ?? known?.customer.place ?? null, lines, input.reason) };
  });
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** "WhatsApp lead: Manish (Bijepur)" / "4 × 1L Box (12 pcs). Customer switched off." No phone number, no amount. */
export function leadNotification(id: string, ref: string, name: string | null, place: string | null, lines: LeadLine[], reason: LeadReason): NotificationInput {
  const who = name ? `${name}${place ? ` (${place})` : ""}` : place ? `New number (${place})` : "New number";
  return {
    kind: "order_capture.lead",
    title: clip(`WhatsApp lead: ${who}`, 80),
    body: clip(`${ref}: ${linesText(lines)}. ${LEAD_REASON_TEXT[reason]}. Please call them.`, 300),
    link: `/leads/${id}`,
    dedupe_key: `lead:${id}`,
    level: "push",
  };
}

// ---------- reading ----------
type LeadRow = typeof whatsappLeads.$inferSelect;
export interface LeadCard {
  id: string;
  ref: string;
  phone: string;
  name: string | null;
  address: string | null;
  lines: LeadLine[];
  boxes: string;
  reason: LeadReason;
  reason_text: string;
  chatted_at: string;
  /** "9 Dec · 21:14" */
  when: string;
  /** waiting for more than a day */
  old: boolean;
  /** the Sales customer of this phone now (main or extra phone) */
  customer: { id: string; name: string; place: string; active: boolean } | null;
  state: { status: LeadState["status"]; order: { id: string; ref: string; how: "made" | "matched"; at: string | null } | null; not_reason: string | null };
}

const whenText = (d: Date) => {
  const day = new Intl.DateTimeFormat("en-IN", { timeZone: IST, day: "numeric", month: "short" }).format(d);
  const hm = new Intl.DateTimeFormat("en-IN", { timeZone: IST, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${day} · ${hm}`;
};

/** Each lead's status: its events, and the orders of its phone's customer. */
async function withStates(tx: OcTx, tenantId: string, rows: LeadRow[], now: Date): Promise<LeadCard[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const evs = await tx
    .select({ leadId: leadEvents.leadId, kind: leadEvents.kind, at: leadEvents.createdAt, reason: leadEvents.reason, orderId: leadEvents.orderId, refNo: orders.refNo, status: orders.status })
    .from(leadEvents)
    .leftJoin(orders, and(eq(orders.tenantId, leadEvents.tenantId), eq(orders.id, leadEvents.orderId)))
    .where(and(eq(leadEvents.tenantId, tenantId), inArray(leadEvents.leadId, ids)))
    .orderBy(asc(leadEvents.createdAt), asc(leadEvents.id));

  const custOf = new Map<string, Awaited<ReturnType<typeof customerOfPhone>>>();
  for (const p of new Set(rows.map((r) => r.phone))) custOf.set(p, await customerOfPhone(tx, tenantId, p));
  const custIds = [...new Set([...custOf.values()].filter(Boolean).map((c) => c!.customer.id))];
  const since = new Date(Math.min(...rows.map((r) => r.chattedAt.getTime())));
  const ords = custIds.length
    ? await tx
        .select({ id: orders.id, refNo: orders.refNo, at: orders.createdAt, status: orders.status, customerId: orders.customerId })
        .from(orders)
        .where(and(eq(orders.tenantId, tenantId), inArray(orders.customerId, custIds), gte(orders.createdAt, since)))
    : [];

  return rows.map((r) => {
    const mine = evs.filter((e) => e.leadId === r.id);
    const events: StatusEvent[] = mine.map((e) => ({ kind: e.kind, at: e.at, order: e.orderId ? { id: e.orderId, ref: formatRef(e.refNo!), cancelled: e.status === "cancelled" } : null }));
    const c = custOf.get(r.phone)?.customer ?? null;
    const st = leadState(
      r.chattedAt,
      events,
      ords.filter((o) => c && o.customerId === c.id).map((o) => ({ id: o.id, ref: formatRef(o.refNo), at: o.at, cancelled: o.status === "cancelled" })),
    );
    const lastNot = mine.filter((e) => e.kind === "not_interested").at(-1);
    return {
      id: r.id,
      ref: formatLeadRef(r.refNo),
      phone: r.phone,
      name: r.name,
      address: r.address,
      lines: r.lines,
      boxes: linesText(r.lines),
      reason: r.reason,
      reason_text: LEAD_REASON_TEXT[r.reason],
      chatted_at: r.chattedAt.toISOString(),
      when: whenText(r.chattedAt),
      old: st.status === "waiting" && now.getTime() - r.chattedAt.getTime() > 24 * 3_600_000,
      customer: c ? { id: c.id, name: c.name, place: c.place, active: c.active } : null,
      state: {
        status: st.status,
        order: st.order ? { id: st.order.id, ref: st.order.ref, how: st.order.how, at: st.order.at?.toISOString() ?? null } : null,
        not_reason: st.status === "not_interested" && lastNot?.reason ? NOT_REASON_TEXT[lastNot.reason] : null,
      },
    };
  });
}

export type LeadFilter = "waiting" | "order" | "not_interested" | "all";
export const LEAD_FILTERS: LeadFilter[] = ["waiting", "order", "not_interested", "all"];
const LIST_MAX = 300;

/** The month's start in India (for the summary card). */
const monthStart = (now: Date) => {
  const ym = new Intl.DateTimeFormat("en-CA", { timeZone: IST, year: "numeric", month: "2-digit" }).format(now);
  return new Date(`${ym}-01T00:00:00+05:30`);
};

export interface LeadsTab {
  summary: Summary & { month: string };
  counts: Record<LeadFilter, number>;
  cards: LeadCard[];
}

/** The Leads tab: this month's summary, the newest leads (300 at most) and the ones the filter keeps, newest first. */
export async function leadsTab(user: OcUser, filter: LeadFilter = "waiting", now = new Date()): Promise<LeadsTab> {
  requireAccess(user, "leads_view");
  return withTenant(user.tenantId, async (tx) => {
    const rows = await tx.select().from(whatsappLeads).where(eq(whatsappLeads.tenantId, user.tenantId)).orderBy(desc(whatsappLeads.chattedAt), desc(whatsappLeads.refNo)).limit(LIST_MAX);
    const cards = await withStates(tx, user.tenantId, rows, now);
    const from = monthStart(now).getTime();
    const month = cards.filter((c) => new Date(c.chatted_at).getTime() >= from);
    const summary = summarise(month.map((c) => ({ chattedAt: new Date(c.chatted_at), state: { status: c.state.status, order: c.state.order ? { ...c.state.order, at: c.state.order.at ? new Date(c.state.order.at) : null } : null } })));
    const counts = { waiting: 0, order: 0, not_interested: 0, all: cards.length } as Record<LeadFilter, number>;
    for (const c of cards) counts[c.state.status]++;
    return {
      summary: { ...summary, month: new Intl.DateTimeFormat("en-IN", { timeZone: IST, month: "long" }).format(now) },
      counts,
      cards: filter === "all" ? cards : cards.filter((c) => c.state.status === filter),
    };
  });
}

/** Waiting leads (for the Orders page line); 0 for people who can't see leads. */
export async function waitingLeads(user: OcUser, now = new Date()): Promise<number> {
  try {
    return (await leadsTab(user, "waiting", now)).counts.waiting;
  } catch {
    return 0;
  }
}

// ---------- the customer list (L8, owner 2026-12-09) ----------
// A waiting lead is shown in Sales → Customers without becoming a customer: a number that is a switched-on customer
// lets the bot take its next chat as a direct order, and test chats / wrong numbers would fill the list, the counts
// and the reports. Make order makes the customer, like any new customer on New order.
export interface ListLead {
  id: string;
  ref: string;
  phone: string;
  /** the name they typed, else "New number" */
  name: string;
  /** what they typed up to the first comma */
  place: string | null;
  boxes: string;
  when: string;
  /** waiting for more than a day */
  old: boolean;
}
export interface CustomerListLeads {
  /** waiting leads of numbers that are no Sales customer: one per phone, the newest, newest first */
  leads: ListLead[];
  /** customer id → their newest waiting lead (a switched-off customer, a size not offered, …) */
  byCustomer: Record<string, { id: string; ref: string }>;
}

/** The first letter of a lead's name for the letter strip (A–Z, else "#"). */
export const leadLetter = (name: string) => {
  const c = name.trim().charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
};

/**
 * Waiting leads for the customer list; null for people who don't see leads (Accounts, Delivery staff, …). The search
 * finds the typed name, place or phone digits; the letter is the name's first letter.
 */
export async function customerListLeads(user: OcUser, opts: { q?: string; letter?: string } = {}, now = new Date()): Promise<CustomerListLeads | null> {
  if (!can(user, "leads_view")) return null;
  const tab = await leadsTab(user, "waiting", now);
  const seen = new Set<string>();
  const leads: ListLead[] = [];
  const byCustomer: CustomerListLeads["byCustomer"] = {};
  for (const c of tab.cards) {
    if (c.customer) {
      byCustomer[c.customer.id] ??= { id: c.id, ref: c.ref };
      continue;
    }
    if (seen.has(c.phone)) continue;
    seen.add(c.phone);
    leads.push({ id: c.id, ref: c.ref, phone: c.phone, name: c.name ?? "New number", place: c.address ? c.address.split(",")[0]!.trim() || null : null, boxes: c.boxes, when: c.when, old: c.old });
  }
  const q = (opts.q ?? "").trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const shown = leads.filter(
    (l) =>
      (!opts.letter || leadLetter(l.name) === opts.letter) &&
      (!q || l.name.toLowerCase().includes(q) || (l.place ?? "").toLowerCase().includes(q) || (digits.length >= 3 && l.phone.includes(digits.slice(-10)))),
  );
  return { leads: shown, byCustomer };
}

export interface LeadHistory {
  at: string;
  text: string;
}
export interface LeadPage {
  card: LeadCard;
  history: LeadHistory[];
  /** a switched-off customer: when and by whom (from Recent changes) */
  switched_off: string | null;
}

/** One lead with its history. */
export async function leadPage(user: OcUser, id: string, now = new Date()): Promise<LeadPage> {
  requireAccess(user, "leads_view");
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("No such lead");
  return withTenant(user.tenantId, async (tx) => {
    const [row] = await tx.select().from(whatsappLeads).where(and(eq(whatsappLeads.tenantId, user.tenantId), eq(whatsappLeads.id, id)));
    if (!row) throw notFound("No such lead");
    const [card] = await withStates(tx, user.tenantId, [row], now);
    const evs = await tx
      .select({ kind: leadEvents.kind, at: leadEvents.createdAt, by: leadEvents.byName, reason: leadEvents.reason, text: leadEvents.text, refNo: orders.refNo })
      .from(leadEvents)
      .leftJoin(orders, and(eq(orders.tenantId, leadEvents.tenantId), eq(orders.id, leadEvents.orderId)))
      .where(and(eq(leadEvents.tenantId, user.tenantId), eq(leadEvents.leadId, id)))
      .orderBy(asc(leadEvents.createdAt), asc(leadEvents.id));
    const history: LeadHistory[] = [{ at: whenText(row.chattedAt), text: `Asked on WhatsApp: ${linesText(row.lines)}` }];
    for (const e of evs) {
      const text =
        e.kind === "note"
          ? `Note by ${e.by}: ${e.text}`
          : e.kind === "order"
            ? `${formatRef(e.refNo!)} made from this lead by ${e.by}`
            : e.kind === "not_interested"
              ? `Not interested (${NOT_REASON_TEXT[e.reason!]}${e.text ? `: ${e.text}` : ""}) by ${e.by}`
              : `Opened again by ${e.by}${e.text ? `: ${e.text}` : ""}`;
      history.push({ at: whenText(e.at), text });
    }
    if (card!.state.order?.how === "matched") history.push({ at: "", text: `${card!.state.order.ref} saved for this phone within ${CONVERT_DAYS} days: counted as this lead's order` });

    let switchedOff: string | null = null;
    if (card!.customer && !card!.customer.active) {
      const { rows: offs } = await tx.execute<{ at: Date; by: string | null }>(sql`
        select at, details->>'by' as by from order_capture.audit_log
         where tenant_id = ${user.tenantId} and target = ${card!.customer.id} and action = 'customer.update'
           and details->'changes'->'active'->>'to' = 'false'
         order by at desc limit 1`);
      const off = offs[0];
      switchedOff = off ? `switched off in Sales on ${new Intl.DateTimeFormat("en-IN", { timeZone: IST, day: "numeric", month: "short" }).format(new Date(off.at))}${off.by ? ` by ${off.by}` : ""}` : "switched off in Sales";
    }
    return { card: card!, history, switched_off: switchedOff };
  });
}

// ---------- staff actions ----------
export const LeadEventInput = z
  .object({
    kind: z.enum(["note", "not_interested", "reopen"]),
    reason: z.enum(["price", "area", "wrong_number", "elsewhere", "other"]).optional(),
    text: z
      .string()
      .max(600)
      .optional()
      .transform((s) => (s ? oneLine(s) || undefined : undefined)),
  })
  .strict();

/** A note, Not interested (with a reason; Other needs a few words) or Open again. */
export async function addLeadEvent(user: OcUser, id: string, input: z.infer<typeof LeadEventInput>, now = new Date()) {
  requireAccess(user, "leads_work");
  if (input.text && input.text.length > 300) throw badRequest("At most 300 characters");
  if (input.kind === "note" && !input.text) throw badRequest("Type the note");
  if (input.kind === "not_interested" && !input.reason) throw badRequest("Pick why they are not interested");
  if (input.kind === "not_interested" && input.reason === "other" && !input.text) throw badRequest("Say in a few words why (Other)");
  const page = await leadPage(user, id, now);
  const status = page.card.state.status;
  if (input.kind === "not_interested" && status !== "waiting") throw conflict(status === "order" ? `This lead already became ${page.card.state.order!.ref}` : "Already marked not interested");
  if (input.kind === "reopen" && status !== "not_interested") throw conflict("Only a lead marked not interested can be opened again");
  await withTenant(user.tenantId, async (tx) => {
    await tx.insert(leadEvents).values({
      tenantId: user.tenantId,
      leadId: id,
      kind: input.kind,
      reason: input.kind === "not_interested" ? (input.reason as LeadNotReason) : null,
      text: input.text ?? null,
      byUser: user.userId,
      byName: user.name,
    });
    await audit(tx, user, `lead.${input.kind}`, id, { ref: page.card.ref, ...(input.reason ? { reason: input.reason } : {}), ...(input.text ? { text: input.text } : {}) });
  });
  return leadPage(user, id, now);
}

// ---------- Make order: New order filled in from the lead ----------
export interface LeadPrefill {
  id: string;
  ref: string;
  when: string;
  phone: string;
  name: string | null;
  place: string | null;
  lines: { sku_id: string; quantity: number }[];
  /** sizes the plant doesn't sell (any more): "2 × 5L can" */
  skipped: string[];
  note: string;
}

/** What New order starts with for `?lead=`; null = no such lead. Products matched by their PlantOps code. */
export async function leadPrefill(user: OcUser, id: string, products: RateView[], codes: Map<string, string>): Promise<LeadPrefill | null> {
  requireAccess(user, "enter");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withTenant(user.tenantId, async (tx) => {
    const [row] = await tx.select().from(whatsappLeads).where(and(eq(whatsappLeads.tenantId, user.tenantId), eq(whatsappLeads.id, id)));
    if (!row) return null;
    const lines: LeadPrefill["lines"] = [];
    const skipped: string[] = [];
    for (const l of row.lines) {
      const sku = codes.get(l.code);
      const p = sku ? products.find((x) => x.sku_id === sku) : undefined;
      if (p && !lines.some((x) => x.sku_id === p.sku_id)) lines.push({ sku_id: p.sku_id, quantity: l.quantity });
      else skipped.push(`${l.quantity} × ${l.label}`);
    }
    // the place box: what they typed up to the first comma (the rest goes in the note as the landmark)
    const place = row.address ? row.address.split(",")[0]!.trim().slice(0, 80) || null : null;
    return {
      id: row.id,
      ref: formatLeadRef(row.refNo),
      when: whenText(row.chattedAt),
      phone: row.phone,
      name: row.name,
      place,
      lines,
      skipped,
      note: `WhatsApp lead ${formatLeadRef(row.refNo)}.${row.address ? ` Deliver to: ${row.address}` : ""}`.slice(0, 300),
    };
  });
}
