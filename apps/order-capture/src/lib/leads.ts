// WhatsApp leads (owner, 2026-12-09; docs/WHATSAPP_LEADS_PHASE_PLAN.md): the rules in one pure place, used by the
// server, the pages and the tests. A lead's status is worked out, never stored:
//   1. an order made from it (Make order) that isn't cancelled → "Became order"
//   2. else an order for that phone's customer saved within 7 days after the chat, not cancelled → "Became order"
//   3. else the newest Not interested / Opened again decides → "Not interested" or "Waiting"
//   Unfinished chats (0036, section 4): a chat that stopped before YES. "Came back" when the same phone saved an order
//   (rule 2, or made from it) or sent a real lead within 7 days; they never count in the leads' "became orders" %.
import type { ChatStage, LeadNotReason, LeadReason } from "@/server/schema";

/** L3 (owner, 2026-12-09): an order within 7 days of the chat counts, even typed by hand. */
export const CONVERT_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export const LEAD_REASON_TEXT: Record<LeadReason, string> = {
  new_number: "New number: not a customer",
  switched_off: "Customer switched off",
  product_not_offered: "Size not offered on WhatsApp",
  over_limit: "Over 200 boxes",
  sales_unreachable: "Sales couldn't be reached",
  ordering_off: "WhatsApp ordering switched off",
  other: "Other",
  unfinished: "Unfinished chat",
};

/** How far an unfinished chat got (mock-up XW4m4E29pubMsjb2pQYuLa). */
export const STAGES: ChatStage[] = ["hi", "products", "details", "summary"];
export const STAGE_TEXT: Record<ChatStage, string> = {
  hi: "Said hi only",
  products: "Picked products",
  details: "Giving name and address",
  summary: "At the summary, didn't say YES",
};
/** Short words for the month line: "5 Said hi only · 4 Picked products · …" */
export const STAGE_SHORT: Record<ChatStage, string> = { hi: "Said hi only", products: "Picked products", details: "Name / address", summary: "At summary" };

export const NOT_REASON_TEXT: Record<LeadNotReason, string> = {
  price: "Price too high",
  area: "Outside our area",
  wrong_number: "Wrong number / test",
  elsewhere: "Ordered elsewhere",
  other: "Other",
};

/** came_back: an unfinished chat whose phone later sent a real lead (within 7 days) */
export type LeadStatus = "waiting" | "order" | "not_interested" | "came_back";
export const STATUS_TEXT: Record<LeadStatus, string> = { waiting: "Waiting", order: "Became order", not_interested: "Not interested", came_back: "Came back" };

export interface StatusEvent {
  kind: "note" | "order" | "not_interested" | "reopen";
  at: Date;
  order?: { id: string; ref: string; cancelled: boolean } | null;
}
export interface CandidateOrder {
  id: string;
  ref: string;
  at: Date;
  cancelled: boolean;
}

export interface LeadState {
  status: LeadStatus;
  /** the order it became, and how: made from the lead, or matched by phone */
  order: { id: string; ref: string; at: Date | null; how: "made" | "matched" } | null;
  /** an unfinished chat only: the real lead the same phone sent within 7 days */
  lead?: { id: string; ref: string } | null;
}
export interface LaterLead {
  id: string;
  ref: string;
  at: Date;
}

/** The status of one lead from its events (oldest first) and its customer's orders (any order). */
export function leadState(chattedAt: Date, events: StatusEvent[], orders: CandidateOrder[], laterLeads: LaterLead[] = []): LeadState {
  const made = events.filter((e) => e.kind === "order" && e.order && !e.order.cancelled).at(-1);
  if (made?.order) return { status: "order", order: { id: made.order.id, ref: made.order.ref, at: made.at, how: "made" } };
  const until = chattedAt.getTime() + CONVERT_DAYS * DAY_MS;
  const matched = orders
    .filter((o) => !o.cancelled && o.at.getTime() >= chattedAt.getTime() && o.at.getTime() <= until)
    .sort((a, b) => a.at.getTime() - b.at.getTime())[0];
  if (matched) return { status: "order", order: { id: matched.id, ref: matched.ref, at: matched.at, how: "matched" } };
  const lead = laterLeads.filter((l) => l.at.getTime() >= chattedAt.getTime() && l.at.getTime() <= until).sort((a, b) => a.at.getTime() - b.at.getTime())[0];
  if (lead) return { status: "came_back", order: null, lead: { id: lead.id, ref: lead.ref } };
  const decision = events.filter((e) => e.kind === "not_interested" || e.kind === "reopen").at(-1);
  return { status: decision?.kind === "not_interested" ? "not_interested" : "waiting", order: null };
}

export interface Summary {
  total: number;
  order: number;
  waiting: number;
  not_interested: number;
  /** whole % of leads that became orders; null without leads */
  percent: number | null;
  /** median hours from chat to order, among leads that became orders */
  median_hours: number | null;
}

export function summarise(leads: { chattedAt: Date; state: LeadState }[]): Summary {
  const count = (s: LeadStatus) => leads.filter((l) => l.state.status === s).length;
  const hours = leads
    .filter((l) => l.state.order?.at)
    .map((l) => Math.max(0, (l.state.order!.at!.getTime() - l.chattedAt.getTime()) / 3_600_000))
    .sort((a, b) => a - b);
  const mid = hours.length ? (hours.length % 2 ? hours[(hours.length - 1) / 2]! : (hours[hours.length / 2 - 1]! + hours[hours.length / 2]!) / 2) : null;
  const order = count("order");
  return {
    total: leads.length,
    order,
    waiting: count("waiting"),
    not_interested: count("not_interested"),
    percent: leads.length ? Math.round((order * 100) / leads.length) : null,
    median_hours: mid === null ? null : Math.round(mid * 10) / 10,
  };
}

export interface ChatSummary {
  total: number;
  by_stage: Record<ChatStage, number>;
  /** ordered or sent a real lead within 7 days */
  came_back: number;
}

/** The month's unfinished chats: how many, how far they got, how many came back by themselves. */
export function summariseChats(chats: { stage: ChatStage; status: LeadStatus }[]): ChatSummary {
  const by_stage = { hi: 0, products: 0, details: 0, summary: 0 } as Record<ChatStage, number>;
  for (const c of chats) by_stage[c.stage]++;
  return { total: chats.length, by_stage, came_back: chats.filter((c) => c.status === "order" || c.status === "came_back").length };
}

/** "within 40 min", "within 4 h", "within 2 days" */
export function quicknessText(hours: number | null): string | null {
  if (hours === null) return null;
  if (hours < 1) return `within ${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `within ${Math.round(hours)} h`;
  return `within ${Math.round(hours / 24)} days`;
}

/** "4 × 1L Box (12 pcs), 2 × 500ml Box (24 pcs)" */
export const linesText = (lines: { label: string; quantity: number }[]) => lines.map((l) => `${l.quantity} × ${l.label}`).join(", ");

export const formatLeadRef = (n: number) => `L-${String(n).padStart(4, "0")}`;
