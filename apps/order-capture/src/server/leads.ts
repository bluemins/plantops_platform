// WhatsApp leads in Sales (owner, 2026-12-09; docs/WHATSAPP_LEADS_PHASE_PLAN.md; mock-up
// https://claude.ai/artifact/GYB1fP9daJL3a4QzEiwHaz). Rules, checked here on the server through the access table:
//   * the bot sends each chat it couldn't turn into an order (POST /api/bot/v1/leads, its own key); the bot's id makes a
//     retry the same lead; the plant comes from the key, never the request; ORDER_BOT_ORDERS=off doesn't stop leads
//   * owner, Order desk and Marketing staff see and work leads (note, not interested, open again); PlantOps support
//     reads; Make order is New order (owner, Order desk) filled in from the lead, with every New order rule
//   * no rates or amounts anywhere in a lead
//   * status is worked out when the page opens (src/lib/leads.ts), never stored
import { and, asc, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { normalisePhone } from "@plantops/module-kit/phone";
import type { NotificationInput } from "@plantops/types";
import { CONVERT_DAYS, formatLeadRef, LEAD_REASON_TEXT, leadState, linesText, NOT_REASON_TEXT, STAGE_TEXT, STAGES, summarise, summariseChats, type ChatSummary, type LaterLead, type LeadState, type StatusEvent, type Summary } from "@/lib/leads";
import { formatRef } from "@/lib/ref";
import { can, requireAccess } from "./access";
import { audit } from "./audit";
import { botAudit, BotError, limit, type BotKey } from "./bot";
import { customerOfPhone, extraPhoneOwners, type CustomerRow } from "./drop/shops";
import { schema, withTenant, type OcTx } from "./db";
import { badRequest, conflict, notFound } from "./http";
import type { RateView } from "./rates";
import type { ChatStage, LeadLine, LeadNotReason, LeadReason } from "./schema";
import type { OcUser } from "./session";

const { whatsappLeads, leadEvents, orders, customers } = schema;
const IST = "Asia/Kolkata";

// ---------- the bot sends a lead ----------
const REASONS = ["new_number", "switched_off", "product_not_offered", "over_limit", "sales_unreachable", "ordering_off", "other", "unfinished"] as const;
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
    /** an unfinished chat may have an empty basket (said hi only) */
    lines: z
      .array(z.object({ code: z.string().min(1).max(40), label: z.string().min(1).max(80), quantity: z.number().int().min(1).max(100_000) }).strict())
      .max(20),
    reason: z.enum(REASONS),
    /** unfinished chats only (and required for them): how far the chat got */
    stage: z.enum(STAGES as [ChatStage, ...ChatStage[]]).optional(),
    /** the WhatsApp account name (Twilio ProfileName, U9) */
    profile_name: optText(100),
    /** a lead: when they said YES; an unfinished chat: their last message */
    chatted_at: z.iso.datetime({ offset: true }).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.reason === "unfinished" && !v.stage) ctx.addIssue({ code: "custom", path: ["stage"], message: "required for an unfinished chat" });
    if (v.reason !== "unfinished" && v.stage) ctx.addIssue({ code: "custom", path: ["stage"], message: "only for an unfinished chat" });
    if (v.reason !== "unfinished" && v.lines.length === 0) ctx.addIssue({ code: "custom", path: ["lines"], message: "at least one line" });
  });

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
    let [again] = await tx.select().from(whatsappLeads).where(and(eq(whatsappLeads.tenantId, key.tenant_id), eq(whatsappLeads.leadKey, input.lead_key)));
    // U3: one unfinished-chat card per phone per India day; later ones that day stay only in the bot's Sheet
    if (!again && input.reason === "unfinished") {
      [again] = await tx
        .select()
        .from(whatsappLeads)
        .where(and(eq(whatsappLeads.tenantId, key.tenant_id), eq(whatsappLeads.phone, phone), eq(whatsappLeads.reason, "unfinished"), sql`(${whatsappLeads.chattedAt} at time zone 'Asia/Kolkata')::date = (${at.toISOString()}::timestamptz at time zone 'Asia/Kolkata')::date`))
        .limit(1);
    }
    if (again) {
      await botAudit(tx, key, "bot.lead_repeat", again.id, { ref: formatLeadRef(again.refNo) });
      return { answer: { created: false, lead: { ref: formatLeadRef(again.refNo) } } satisfies BotLeadAnswer, notification: null };
    }
    const [{ next }] = (await tx.select({ next: sql<number>`coalesce(max(${whatsappLeads.refNo}), 0)::int + 1` }).from(whatsappLeads).where(eq(whatsappLeads.tenantId, key.tenant_id))) as [{ next: number }];
    const [lead] = await tx
      .insert(whatsappLeads)
      .values({ tenantId: key.tenant_id, refNo: next, keyId: key.id, leadKey: input.lead_key, phone, name: input.name, address: input.address, lines, reason: input.reason, stage: input.reason === "unfinished" ? input.stage! : null, profileName: input.profile_name, chattedAt: at })
      .returning();
    const ref = formatLeadRef(next);
    await botAudit(tx, key, "bot.lead", lead!.id, { ref, reason: input.reason, lines: lines.length, ...(input.stage ? { stage: input.stage } : {}) });
    const known = await customerOfPhone(tx, key.tenant_id, phone);
    const name = input.name ?? known?.customer.name ?? input.profile_name ?? null;
    const place = input.address ?? known?.customer.place ?? null;
    // U5: an unfinished chat rings the bell only once they picked products or got further; "Hi" only = just counted
    const notification =
      input.reason === "unfinished"
        ? input.stage === "hi"
          ? null
          : chatNotification(lead!.id, ref, name, place, lines, input.stage!)
        : leadNotification(lead!.id, ref, name, place, lines, input.reason);
    return { answer: { created: true, lead: { ref } } satisfies BotLeadAnswer, notification };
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

/** "Unfinished WhatsApp chat: Pradeep Stores (Bargarh)" / "L-0012: at the summary, didn't say YES. 6 × 1L box. …" Bell only. */
export function chatNotification(id: string, ref: string, name: string | null, place: string | null, lines: LeadLine[], stage: ChatStage): NotificationInput {
  const who = name ? `${name}${place ? ` (${place})` : ""}` : place ? `New number (${place})` : "New number";
  const stage1 = STAGE_TEXT[stage].charAt(0).toLowerCase() + STAGE_TEXT[stage].slice(1);
  return {
    kind: "order_capture.lead",
    title: clip(`Unfinished WhatsApp chat: ${who}`, 80),
    body: clip(`${ref}: stopped, ${stage1}.${lines.length ? ` ${linesText(lines)}.` : ""} Please call them.`, 300),
    link: `/leads/${id}`,
    dedupe_key: `lead:${id}`,
    level: "bell",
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
  /** an unfinished chat: how far it got */
  stage: ChatStage | null;
  stage_text: string | null;
  /** the WhatsApp account name (U9) */
  profile_name: string | null;
  /** what to call them: the typed name, else the Sales customer's, else the WhatsApp name, else "New number" */
  who: string;
  /** `who` is the WhatsApp account name */
  wa_name: boolean;
  chatted_at: string;
  /** "9 Dec · 21:14" */
  when: string;
  /** waiting for more than a day */
  old: boolean;
  /** the Sales customer of this phone now (main or extra phone) */
  customer: { id: string; name: string; place: string; active: boolean } | null;
  state: { status: LeadState["status"]; order: { id: string; ref: string; how: "made" | "matched"; at: string | null } | null; lead: { id: string; ref: string } | null; not_reason: string | null; not_code: LeadNotReason | null };
}

/** Each phone's Sales customer (main phone, else an active extra phone), in two queries for any number of phones. */
async function customersOfPhones(tx: OcTx, tenantId: string, phones: string[]): Promise<Map<string, CustomerRow>> {
  const out = new Map<string, CustomerRow>();
  if (!phones.length) return out;
  const extras = await extraPhoneOwners(tx, tenantId);
  const owners = [...new Set(phones.map((p) => extras.get(p)).filter((x): x is string => Boolean(x)))];
  const rows = await tx
    .select()
    .from(customers)
    .where(and(eq(customers.tenantId, tenantId), owners.length ? or(inArray(customers.phone, phones), inArray(customers.id, owners)) : inArray(customers.phone, phones)));
  const byPhone = new Map(rows.map((c) => [c.phone, c]));
  const byId = new Map(rows.map((c) => [c.id, c]));
  for (const p of phones) {
    const c = byPhone.get(p) ?? (extras.get(p) ? byId.get(extras.get(p)!) : undefined);
    if (c) out.set(p, c);
  }
  return out;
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

  const custOf = await customersOfPhones(tx, tenantId, [...new Set(rows.map((r) => r.phone))]);
  const custIds = [...new Set([...custOf.values()].map((c) => c.id))];
  const since = new Date(Math.min(...rows.map((r) => r.chattedAt.getTime())));
  const ords = custIds.length
    ? await tx
        .select({ id: orders.id, refNo: orders.refNo, at: orders.createdAt, status: orders.status, customerId: orders.customerId })
        .from(orders)
        .where(and(eq(orders.tenantId, tenantId), inArray(orders.customerId, custIds), gte(orders.createdAt, since)))
    : [];
  // unfinished chats: real leads the same phone sent afterwards ("came back")
  const chatPhones = [...new Set(rows.filter((r) => r.reason === "unfinished").map((r) => r.phone))];
  const later = chatPhones.length
    ? await tx
        .select({ id: whatsappLeads.id, refNo: whatsappLeads.refNo, phone: whatsappLeads.phone, at: whatsappLeads.chattedAt })
        .from(whatsappLeads)
        .where(and(eq(whatsappLeads.tenantId, tenantId), inArray(whatsappLeads.phone, chatPhones), ne(whatsappLeads.reason, "unfinished"), gte(whatsappLeads.chattedAt, since)))
    : [];

  return rows.map((r) => {
    const mine = evs.filter((e) => e.leadId === r.id);
    const events: StatusEvent[] = mine.map((e) => ({ kind: e.kind, at: e.at, order: e.orderId ? { id: e.orderId, ref: formatRef(e.refNo!), cancelled: e.status === "cancelled" } : null }));
    const c = custOf.get(r.phone) ?? null;
    const laterLeads: LaterLead[] = r.reason === "unfinished" ? later.filter((l) => l.phone === r.phone).map((l) => ({ id: l.id, ref: formatLeadRef(l.refNo), at: l.at })) : [];
    const st = leadState(
      r.chattedAt,
      events,
      ords.filter((o) => c && o.customerId === c.id).map((o) => ({ id: o.id, ref: formatRef(o.refNo), at: o.at, cancelled: o.status === "cancelled" })),
      laterLeads,
    );
    const who = r.name ?? c?.name ?? r.profileName ?? "New number";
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
      stage: r.stage,
      stage_text: r.stage ? STAGE_TEXT[r.stage] : null,
      profile_name: r.profileName,
      who,
      wa_name: !r.name && !c && Boolean(r.profileName),
      chatted_at: r.chattedAt.toISOString(),
      when: whenText(r.chattedAt),
      old: st.status === "waiting" && now.getTime() - r.chattedAt.getTime() > 24 * 3_600_000,
      customer: c ? { id: c.id, name: c.name, place: c.place, active: c.active } : null,
      state: {
        status: st.status,
        order: st.order ? { id: st.order.id, ref: st.order.ref, how: st.order.how, at: st.order.at?.toISOString() ?? null } : null,
        lead: st.lead ?? null,
        not_reason: st.status === "not_interested" && lastNot?.reason ? NOT_REASON_TEXT[lastNot.reason] : null,
        not_code: st.status === "not_interested" && lastNot?.reason ? lastNot.reason : null,
      },
    };
  });
}

/** Waiting / Became order / Not interested count real leads only; Unfinished chats = chats still waiting (U4); All = both. */
export type LeadFilter = "waiting" | "unfinished" | "order" | "not_interested" | "all";
export const LEAD_FILTERS: LeadFilter[] = ["waiting", "unfinished", "order", "not_interested", "all"];
const LIST_MAX = 300;

/** The month's start in India (for the summary card). */
const monthStart = (now: Date) => {
  const ym = new Intl.DateTimeFormat("en-CA", { timeZone: IST, year: "numeric", month: "2-digit" }).format(now);
  return new Date(`${ym}-01T00:00:00+05:30`);
};

export interface LeadsTab {
  /** real leads only (U4: unfinished chats never count in the "became orders" %) */
  summary: Summary & { month: string };
  /** this month's unfinished chats */
  chats: ChatSummary;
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
    const inMonth = cards.filter((c) => new Date(c.chatted_at).getTime() >= from);
    const month = inMonth.filter((c) => c.reason !== "unfinished");
    const chats = summariseChats(inMonth.filter((c) => c.stage).map((c) => ({ stage: c.stage!, status: c.state.status })));
    const summary = summarise(month.map((c) => ({ chattedAt: new Date(c.chatted_at), state: { status: c.state.status, order: c.state.order ? { ...c.state.order, at: c.state.order.at ? new Date(c.state.order.at) : null } : null } })));
    const counts = { waiting: 0, unfinished: 0, order: 0, not_interested: 0, all: cards.length } as Record<LeadFilter, number>;
    for (const c of cards) {
      if (c.reason === "unfinished") {
        if (c.state.status === "waiting") counts.unfinished++;
      } else if (c.state.status !== "came_back") counts[c.state.status]++;
    }
    const keep = (c: LeadCard) =>
      filter === "all" ? true : filter === "unfinished" ? c.reason === "unfinished" && c.state.status === "waiting" : c.reason !== "unfinished" && c.state.status === filter;
    return {
      summary: { ...summary, month: new Intl.DateTimeFormat("en-IN", { timeZone: IST, month: "long" }).format(now) },
      chats,
      counts,
      cards: cards.filter(keep),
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

// ---------- the customer list: Never ordered (L8 + U8, owner 2026-12-09) ----------
// Every phone that sent a lead or an unfinished chat and is no Sales customer, kept for good whatever its state, shown
// in Sales → Customers without becoming a customer: a number that is a switched-on customer lets the bot take its next
// chat as a direct order, and test chats / wrong numbers would fill the list, the counts and the reports. Make order
// makes the customer, like any new customer on New order. "Wrong number / test" ones only with Show switched-off.
export type NeverTone = "lead" | "chat" | "hi" | "no";
export interface ListLead {
  /** the phone's newest lead or chat (its page) */
  id: string;
  ref: string;
  phone: string;
  /** the name they typed, else their WhatsApp name, else "New number" */
  name: string;
  wa_name: boolean;
  /** what they typed up to the first comma */
  place: string | null;
  /** "Lead · waiting", "Chat · picked products", "Lead · not interested (Price too high)" */
  tag: string;
  tone: NeverTone;
  /** the newest basket they had; "" when they never picked anything */
  boxes: string;
  /** when they last chatted */
  when: string;
  /** a waiting one older than a day */
  old: boolean;
}
export interface CustomerListLeads {
  /** one row per phone, newest contact first */
  leads: ListLead[];
  /** "Wrong number / test" phones left out (shown with Show switched-off) */
  hidden: number;
  /** customer id → their newest waiting lead (a switched-off customer, a size not offered, …) */
  byCustomer: Record<string, { id: string; ref: string }>;
}

/** The first letter of a lead's name for the letter strip (A–Z, else "#"). */
export const leadLetter = (name: string) => {
  const c = name.trim().charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
};

const NEVER_MAX = 5000;

function neverTag(c: LeadCard): { tag: string; tone: NeverTone } {
  const kind = c.reason === "unfinished" ? "Chat" : "Lead";
  if (c.state.status === "not_interested") return { tag: `${kind} · not interested${c.state.not_reason ? ` (${c.state.not_reason.toLowerCase()})` : ""}`, tone: "no" };
  if (c.reason === "unfinished") return { tag: `Chat · ${STAGE_TEXT[c.stage!].charAt(0).toLowerCase()}${STAGE_TEXT[c.stage!].slice(1)}`, tone: c.stage === "hi" ? "hi" : "chat" };
  return { tag: c.state.status === "waiting" ? "Lead · waiting" : `Lead · ${c.state.status === "came_back" ? "came back" : "no order yet"}`, tone: "lead" };
}

/**
 * Never ordered for the customer list; null for people who don't see leads (Accounts, Delivery staff, …). The search
 * finds the name, place or phone digits; the letter is the name's first letter.
 */
export async function customerListLeads(user: OcUser, opts: { q?: string; letter?: string; showOff?: boolean } = {}, now = new Date()): Promise<CustomerListLeads | null> {
  if (!can(user, "leads_view")) return null;
  const cards = await withTenant(user.tenantId, async (tx) => {
    const rows = await tx.select().from(whatsappLeads).where(eq(whatsappLeads.tenantId, user.tenantId)).orderBy(desc(whatsappLeads.chattedAt), desc(whatsappLeads.refNo)).limit(NEVER_MAX);
    return withStates(tx, user.tenantId, rows, now);
  });
  const byCustomer: CustomerListLeads["byCustomer"] = {};
  const perPhone = new Map<string, LeadCard[]>();
  for (const c of cards) {
    if (c.customer) {
      if (c.reason !== "unfinished" && c.state.status === "waiting") byCustomer[c.customer.id] ??= { id: c.id, ref: c.ref };
      continue;
    }
    perPhone.set(c.phone, [...(perPhone.get(c.phone) ?? []), c]);
  }
  let hidden = 0;
  const leads: ListLead[] = [];
  for (const [phone, mine] of perPhone) {
    const newest = mine[0]!;
    if (newest.state.not_code === "wrong_number" && !opts.showOff) {
      hidden++;
      continue;
    }
    const typed = mine.find((c) => c.name)?.name ?? null;
    const wa = typed ? null : (mine.find((c) => c.profile_name)?.profile_name ?? null);
    const address = mine.find((c) => c.address)?.address ?? null;
    leads.push({
      id: newest.id,
      ref: newest.ref,
      phone,
      name: typed ?? wa ?? "New number",
      wa_name: Boolean(wa),
      place: address ? address.split(",")[0]!.trim() || null : null,
      ...neverTag(newest),
      boxes: mine.find((c) => c.lines.length)?.boxes ?? "",
      when: newest.when,
      old: newest.state.status === "waiting" && now.getTime() - new Date(newest.chatted_at).getTime() > 24 * 3_600_000,
    });
  }
  const q = (opts.q ?? "").trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const shown = leads.filter(
    (l) =>
      (!opts.letter || leadLetter(l.name) === opts.letter) &&
      (!q || l.name.toLowerCase().includes(q) || (l.place ?? "").toLowerCase().includes(q) || (digits.length >= 3 && l.phone.includes(digits.slice(-10)))),
  );
  return { leads: shown, hidden, byCustomer };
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
    const history: LeadHistory[] = [
      row.reason === "unfinished"
        ? { at: whenText(row.chattedAt), text: `Chat stopped on WhatsApp (${STAGE_TEXT[row.stage!].toLowerCase()})${row.lines.length ? `: ${linesText(row.lines)}` : ""}` }
        : { at: whenText(row.chattedAt), text: `Asked on WhatsApp: ${linesText(row.lines)}` },
    ];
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
    if (card!.state.order?.how === "matched") history.push({ at: "", text: `${card!.state.order.ref} saved for this phone within ${CONVERT_DAYS} days: counted as this ${row.reason === "unfinished" ? "chat" : "lead"}'s order` });
    if (card!.state.lead) history.push({ at: "", text: `The same phone sent the WhatsApp lead ${card!.state.lead.ref} within ${CONVERT_DAYS} days: came back by itself` });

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
  if (input.kind === "not_interested" && status !== "waiting") throw conflict(status === "order" ? `This lead already became ${page.card.state.order!.ref}` : status === "came_back" ? `They came back by themselves: ${page.card.state.lead!.ref}` : "Already marked not interested");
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
      name: row.name ?? row.profileName,
      place,
      lines,
      skipped,
      note: `WhatsApp ${row.reason === "unfinished" ? "chat" : "lead"} ${formatLeadRef(row.refNo)}.${row.address ? ` Deliver to: ${row.address}` : ""}`.slice(0, 300),
    };
  });
}
