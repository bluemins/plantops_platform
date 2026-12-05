// "Find a bill" (owner, 2026-12-05; docs/FIND_BILL_PHASE_PLAN.md): a bill's whole story on one screen. Pure rules: the
// status line and the dated steps from what is already saved (orders, bills, payments, audit rows). Nothing stored.
import type { BillStatus } from "./ledger";
import { money } from "./money";

export type StepTone = "done" | "warn" | "bad" | "todo";
export interface StoryStep {
  title: string;
  detail: string;
  tone: StepTone;
  /** a page this step points to (the order, a payment list) */
  href?: string;
}
export type StoryTone = "ok" | "info" | "warn" | "bad" | "muted";
export interface StoryStatus {
  text: string;
  tone: StoryTone;
}

const MODE: Record<string, string> = { cash: "Cash", upi: "UPI", bank: "Bank", cheque: "Cheque", other: "Other" };
const neg = (amount: string) => amount.trim().startsWith("-");
const abs = (amount: string) => amount.trim().replace(/^-/, "");
const isZero = (amount: string) => Number(amount) === 0;

/** "2 Nov" (this year) or "2 Nov 2025" */
export function storyDay(ymd: string, today: string) {
  const d = new Date(`${ymd}T00:00:00Z`);
  const sameYear = ymd.slice(0, 4) === today.slice(0, 4);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" });
}
/** "2 Nov, 11:20" in India time */
export function storyAt(iso: string, today: string) {
  const d = new Date(iso);
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
  const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return `${storyDay(ymd, today)}, ${time}`;
}
/** whole days from a to b (YYYY-MM-DD) */
export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "Part paid · overdue 12 days", "Not paid · due in 3 days", "Paid in full", … */
export function storyStatus(s: { status: BillStatus; due_date: string | null; paid: string; today: string; vendor?: boolean }): StoryStatus {
  if (s.status === "cancelled") return { text: "Cancelled", tone: "muted" };
  if (s.status === "written_off") return { text: "Written off", tone: "muted" };
  if (s.status === "paid") return { text: "Paid in full", tone: "ok" };
  const head = Number(s.paid) > 0 ? "Part paid" : "Not paid";
  if (s.status === "overdue" && s.due_date) return { text: `${head} · overdue ${plural(daysBetween(s.due_date, s.today), "day")}`, tone: "bad" };
  if (!s.due_date) return { text: head, tone: "warn" };
  const left = daysBetween(s.today, s.due_date);
  return { text: left === 0 ? `${head} · due today` : `${head} · due in ${plural(left, "day")}`, tone: left <= 3 ? "warn" : "info" };
}

export interface StoryPayment {
  number: string;
  /** the allocation's date; negative amount = undone (payment cancelled or bill cancelled) */
  date: string;
  amount: string;
  mode: string;
  by: string;
  from_zoho: boolean;
  /** the payment's own cancel reason, when it was cancelled */
  cancel_reason?: string | null;
  created_at: string;
}

function paymentSteps(list: StoryPayment[], today: string, payee: "customer" | "vendor"): StoryStep[] {
  return [...list]
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
    .map((p) => {
      const by = p.from_zoho ? "in Zoho" : `by ${p.by}`;
      if (neg(p.amount))
        return {
          title: `Payment ${p.number} undone · ${money(abs(p.amount))}`,
          detail: [storyDay(p.date, today), by, p.cancel_reason ? `reason: ${p.cancel_reason}` : null].filter(Boolean).join(" · "),
          tone: "bad" as const,
        };
      return {
        title: `${payee === "vendor" ? "Paid" : "Payment"} ${p.number} · ${money(p.amount)}`,
        detail: [storyDay(p.date, today), MODE[p.mode] ?? p.mode, by].join(" · "),
        tone: "done" as const,
      };
    });
}

/** the date the bill became fully paid: the last payment / settlement date */
const lastDate = (dates: string[]) => dates.reduce<string | null>((a, d) => (a === null || d > a ? d : a), null);

export interface SalesStoryFacts {
  today: string;
  /** may the reader see orders (Marketing staff can't): no order link or products otherwise */
  can_read_order: boolean;
  bill: {
    number: string;
    source: string;
    opening_balance: boolean;
    bill_date: string;
    due_date: string | null;
    total: string;
    created_at: string;
    created_by: string;
    gst: boolean;
  };
  order: null | {
    id: string;
    ref: string;
    entered_at: string;
    entered_by: string;
    /** "40 box Bluemins 1L, 2 box … (free)" */
    products: string;
    delivered_at: string | null;
    delivered_by: string | null;
    batch_no: string | null;
  };
  gst: null | { sent_at: string | null; sent_by: string | null; invoice_no: string | null; invoice_at: string | null; invoice_by: string | null };
  payments: StoryPayment[];
  adjustments: { kind: string; amount: string; reason: string; date: string; by: string }[];
  /** details changed after saving (owner 2026-12-05): "Salesperson: (none) → bindu" */
  edits?: { at: string; by: string; text: string; reason: string }[];
  cancelled: null | { at: string; by: string | null; reason: string | null };
  status: BillStatus;
  due: string;
}

export function salesSteps(f: SalesStoryFacts): StoryStep[] {
  const { today, bill } = f;
  const steps: StoryStep[] = [];
  if (f.order) {
    const o = f.order;
    steps.push({
      title: `Order ${o.ref} entered`,
      detail: [storyAt(o.entered_at, today), `by ${o.entered_by}`, f.can_read_order && o.products ? o.products : null].filter(Boolean).join(" · "),
      tone: "done",
      ...(f.can_read_order ? { href: `/o/${o.id}` } : {}),
    });
    if (o.delivered_at)
      steps.push({
        title: "Delivered",
        detail: [storyAt(o.delivered_at, today), o.delivered_by ? `by ${o.delivered_by}` : null, o.batch_no ? `Batch ${o.batch_no}` : null].filter(Boolean).join(" · "),
        tone: "done",
      });
  }
  const total = money(bill.total);
  if (bill.source === "opening") steps.push({ title: `20 L opening due · ${total}`, detail: `${storyDay(bill.bill_date, today)} · brought in by ${bill.created_by}`, tone: "done" });
  else if (bill.source === "jar_month") steps.push({ title: `20 L month bill · ${total}`, detail: `${storyDay(bill.bill_date, today)} · from the 20 L report, by ${bill.created_by}`, tone: "done" });
  else if (bill.source === "zoho")
    steps.push({
      title: `${bill.opening_balance ? "Opening balance" : "Bill"} in Zoho · ${total}`,
      detail: `dated ${storyDay(bill.bill_date, today)} · brought into PlantOps by ${bill.created_by}`,
      tone: "done",
    });
  else steps.push({ title: `Bill made · ${total}`, detail: [storyAt(bill.created_at, today), `by ${bill.created_by}`, bill.gst ? "GST bill" : null].filter(Boolean).join(" · "), tone: "done" });

  if (f.gst && bill.source !== "zoho") {
    const g = f.gst;
    if (g.sent_at) steps.push({ title: "Sent to Zoho for the GST invoice", detail: [storyAt(g.sent_at, today), g.sent_by ? `by ${g.sent_by}` : null].filter(Boolean).join(" · "), tone: "done" });
    if (g.invoice_no)
      steps.push({
        title: `GST invoice ${g.invoice_no} noted`,
        detail: g.invoice_at ? [storyAt(g.invoice_at, today), g.invoice_by ? `by ${g.invoice_by}` : null].filter(Boolean).join(" · ") : "in Zoho",
        tone: "done",
      });
    else if (!f.cancelled)
      steps.push({
        title: g.sent_at ? "Waiting for the GST invoice no. from Zoho" : "GST invoice not made yet",
        detail: g.sent_at ? "Type the INV no. on this bill once Zoho makes it" : "Waiting in Bills → GST invoices to make",
        tone: "todo",
        ...(g.sent_at ? {} : { href: "/bills/gst" }),
      });
  }

  steps.push(...paymentSteps(f.payments, today, "customer"));
  for (const a of [...f.adjustments].sort((x, y) => x.date.localeCompare(y.date)))
    steps.push({
      title: a.kind === "write_off" ? `Written off · ${money(a.amount)}` : `Settled · ${money(a.amount)}`,
      detail: [storyDay(a.date, today), `by ${a.by}`, a.reason].filter(Boolean).join(" · "),
      tone: a.kind === "write_off" ? "bad" : "done",
    });
  for (const e of f.edits ?? [])
    steps.push({ title: "Details changed", detail: [storyAt(e.at, today), `by ${e.by}`, e.text, `reason: ${e.reason}`].join(" · "), tone: "done" });

  if (f.cancelled) {
    steps.push({ title: "Bill cancelled", detail: [storyAt(f.cancelled.at, today), f.cancelled.by ? `by ${f.cancelled.by}` : null, f.cancelled.reason].filter(Boolean).join(" · "), tone: "bad" });
    return steps;
  }
  if (f.status === "overdue" && bill.due_date)
    steps.push({ title: "Due date passed", detail: `${storyDay(bill.due_date, today)} · ${money(f.due)} still due`, tone: "warn" });
  const order = f.order ? `, order ${f.order.ref} closed` : "";
  if (f.status === "paid") {
    const on = lastDate([...f.payments.filter((p) => !neg(p.amount)).map((p) => p.date), ...f.adjustments.map((a) => a.date)]);
    steps.push({ title: `Fully paid${order}`, detail: on ? storyDay(on, today) : isZero(bill.total) ? "Nothing to pay on this bill" : "", tone: "done" });
  } else if (f.status === "written_off") {
    steps.push({ title: `Closed: written off${order}`, detail: "Nothing more is collected on this bill", tone: "done" });
  } else {
    if (f.status !== "overdue" && bill.due_date) steps.push({ title: "Due date", detail: storyDay(bill.due_date, today), tone: "todo" });
    steps.push({ title: `Fully paid${order}`, detail: "Not yet", tone: "todo" });
  }
  return steps;
}

export interface PurchaseStoryFacts {
  today: string;
  bill: { number: string; source: string; bill_date: string; due_date: string | null; total: string; created_at: string; created_by: string; gst: boolean };
  copies: { content_type: string; by: string; at: string }[];
  payments: StoryPayment[];
  cancelled: null | { at: string; by: string | null; reason: string | null };
  status: BillStatus;
  due: string;
}

export function purchaseSteps(f: PurchaseStoryFacts): StoryStep[] {
  const { today, bill } = f;
  const total = money(bill.total);
  const steps: StoryStep[] = [
    bill.source === "zoho"
      ? { title: `Purchase bill in Zoho · ${total}`, detail: `dated ${storyDay(bill.bill_date, today)} · brought into PlantOps by ${bill.created_by}`, tone: "done" }
      : { title: `Purchase bill recorded · ${total}`, detail: [storyAt(bill.created_at, today), `by ${bill.created_by}`, bill.gst ? "GST bill" : null].filter(Boolean).join(" · "), tone: "done" },
  ];
  if (f.copies.length) {
    const pdf = f.copies.some((c) => c.content_type === "application/pdf");
    const first = f.copies[0]!;
    steps.push({
      title: `Bill copy attached (${pdf ? "PDF" : plural(f.copies.length, "photo")})`,
      detail: `${storyAt(first.at, today)} · by ${first.by}`,
      tone: "done",
    });
  } else if (!f.cancelled) {
    steps.push({ title: "No bill copy yet", detail: "Add the vendor's PDF or a photo below", tone: "todo" });
  }
  steps.push(...paymentSteps(f.payments, today, "vendor"));
  if (f.cancelled) {
    steps.push({ title: "Purchase bill cancelled", detail: [storyAt(f.cancelled.at, today), f.cancelled.by ? `by ${f.cancelled.by}` : null, f.cancelled.reason].filter(Boolean).join(" · "), tone: "bad" });
    return steps;
  }
  if (f.status === "paid") {
    const on = lastDate(f.payments.filter((p) => !neg(p.amount)).map((p) => p.date));
    steps.push({ title: "Paid in full", detail: on ? storyDay(on, today) : "", tone: "done" });
    return steps;
  }
  if (f.status === "overdue" && bill.due_date) steps.push({ title: "Due date passed", detail: `${storyDay(bill.due_date, today)} · ${money(f.due)} still to pay`, tone: "warn" });
  else if (bill.due_date) steps.push({ title: "Due date", detail: storyDay(bill.due_date, today), tone: "todo" });
  steps.push({ title: "Paid in full", detail: "Not yet", tone: "todo" });
  return steps;
}

const MARK: Record<StepTone, string> = { done: "✓", warn: "!", bad: "✗", todo: "…" };

/**
 * "Copy as WhatsApp message" at the bottom of a bill page (owner, 2026-12-05: for staff, with names): the bill, its status,
 * the amounts, the promise to pay and every step with who did it.
 */
export function storyMessage(m: {
  heading: string;
  party: string;
  bill_date: string;
  due_date: string | null;
  today: string;
  status: StoryStatus;
  total: string;
  paid: string;
  due: string;
  owed: string;
  promise?: string | null;
  steps: StoryStep[];
}) {
  const dates = [`Bill date ${storyDay(m.bill_date, m.today)}`, m.due_date && m.due_date !== m.bill_date ? `due ${storyDay(m.due_date, m.today)}` : null].filter(Boolean).join(" · ");
  return [
    `*${m.heading}* · ${m.party}`,
    dates,
    m.status.text,
    `Total ${money(m.total)} · Paid ${money(m.paid)} · ${m.owed} ${money(m.due)}`,
    ...(m.promise ? [m.promise] : []),
    "",
    ...m.steps.map((s) => `${MARK[s.tone]} ${s.title}${s.detail ? ` · ${s.detail}` : ""}`),
  ].join("\n");
}
