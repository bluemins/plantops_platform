// The weekly polls that open by themselves (owner, 2026-12-19; the list: docs/CONNECT_POLLS.md). Pure rules:
//   * one question a week, top to bottom, then from the start again; a skipped question is left out until used again
//   * it opens on Monday at 10:00 India time (until 20:00 if the job was late) and closes when Sunday ends, so two weekly
//     polls are never open together and each fits the "one counted answer a week" points rule
//   * a week in which the owner opens a poll of their own (for the main brand) gets no weekly one
// A question's key never changes and is never reused (saved polls point to it). {brand} = the plant's main app brand.
import { addDays } from "./customer-insights";
import { OTHER, weekStart } from "./polls";

export type BankPoll = { key: string; question: string; choices: string[]; other: boolean; why: string };

export const POLL_BANK: BankPoll[] = [
  { key: "size_fast", question: "Which {brand} size sells fastest in your shop?", choices: ["1 litre", "500 ml", "250 ml", "All about the same"], other: true, why: "Production mix per place. Compare with what each shop actually orders." },
  { key: "stock_out", question: "In the last 2 weeks, did your {brand} stock run out before the next delivery?", choices: ["No, never", "Once", "2–3 times", "More than 3 times"], other: false, why: "Lost sales. \"2–3 times\" or more → visit those shops more often or suggest a bigger order." },
  { key: "supplier_problem", question: "What is the biggest problem with water suppliers in your area?", choices: ["Late delivery", "Leaking or damaged bottles", "Price too high", "Credit too short", "Hard to reach them", "No problem"], other: true, why: "What shops hate about suppliers, so we can be better on that." },
  { key: "last_delivery", question: "How was your last {brand} delivery?", choices: ["Very good", "Good", "OK", "It was late", "Something was wrong"], other: true, why: "Delivery quality. Call every shop that says \"late\" or \"something was wrong\"." },
  { key: "other_brand", question: "Which other packaged water brand sells most in your shop?", choices: ["Bisleri", "Kinley", "Aquafina", "A local brand", "Only {brand}"], other: true, why: "Who we compete with in each place." },
  { key: "how_soon", question: "When you order, how soon do you need the delivery?", choices: ["Same day", "Next day", "In 2–3 days", "Any day this week"], other: false, why: "The delivery promise to make. Compare with Reports → Order flow check (same / next day)." },
  { key: "sell_more", question: "What would help you sell more {brand}?", choices: ["Lower price", "More free boxes", "Faster delivery", "Poster or display stand", "A cooler / fridge", "Longer credit"], other: true, why: "Where to spend on shops: scheme, delivery or display." },
  { key: "how_bought", question: "How do your customers mostly buy water?", choices: ["One bottle", "2–3 bottles", "A full box", "Mostly 20 L jars"], other: false, why: "Shop type. Box buyers point to offices / events nearby." },
  { key: "pay_days", question: "How many days do you need to pay for a delivery?", choices: ["Pay on delivery", "Up to 7 days", "8–15 days", "16–30 days", "More than 30 days"], other: false, why: "Credit (udhaar) need. Compare with their real \"average days to pay\" on the customer page." },
  { key: "best_day", question: "Which day of the week do you sell the most water?", choices: ["Mon–Thu", "Friday", "Saturday", "Sunday", "Market (haat) day", "Same every day"], other: true, why: "Delivery days per route: deliver the day before their best day." },
  { key: "order_way", question: "How do you like to place an order?", choices: ["Call the plant", "WhatsApp message", "Delivery person asks me", "In this app"], other: false, why: "Who wants to order in the app or on WhatsApp." },
  { key: "keep_cold", question: "Do you keep water bottles cold for customers?", choices: ["Yes, in a fridge", "Yes, in a cooler", "No, but I want to", "No"], other: false, why: "Cold water sells more. \"No, but I want to\" = a possible cooler scheme." },
  { key: "jars", question: "Does your shop sell 20 litre jars?", choices: ["Yes, {brand}", "Yes, another brand", "No, but customers ask", "No"], other: false, why: "20 L demand at shops." },
  { key: "new_product", question: "Which new product would you like from {brand}?", choices: ["2 litre bottle", "5 litre can", "Soda", "Flavoured water", "Nothing new"], other: true, why: "Wish list. Only acted on when several shops in different places ask." },
  { key: "margin", question: "How much do you earn on one box of 1 litre?", choices: ["Under ₹20", "₹20–40", "₹40–60", "Over ₹60", "Prefer not to say"], other: false, why: "Shop margin, so price and schemes stay worth it for them. Asked late, once shops trust the app." },
  { key: "recommend", question: "How likely are you to tell another shop to stock {brand}?", choices: ["Very likely", "Likely", "Not sure", "Not likely"], other: true, why: "Overall feeling. \"Very likely\" shops: ask them for a referral." },
];

export const OPEN_HOUR = 10;
export const LAST_HOUR = 20;

export function bankPoll(key: string, brand: string): BankPoll | null {
  const b = POLL_BANK.find((x) => x.key === key);
  if (!b) return null;
  const fill = (s: string) => s.replaceAll("{brand}", brand);
  return { ...b, question: fill(b.question), choices: b.choices.map(fill) };
}

/** The questions still to come, next first: the least asked, then the list's order. Skipped ones are left out. */
export function bankQueue(asked: string[], skipped: Set<string>): string[] {
  const n = (k: string) => asked.filter((x) => x === k).length;
  return POLL_BANK.map((b, i) => ({ k: b.key, i, n: n(b.key) }))
    .filter((x) => !skipped.has(x.k))
    .sort((a, b) => a.n - b.n || a.i - b.i)
    .map((x) => x.k);
}

/** The Monday the next weekly poll opens: this one while it can still open today, else next week's. `busy` = Mondays of
 *  weeks that already have a weekly poll or one of the owner's own. */
export function nextMonday(today: string, hour: number, busy: Set<string>): string {
  let m = weekStart(today);
  if (today !== m || hour >= LAST_HOUR) m = addDays(m, 7);
  while (busy.has(m)) m = addDays(m, 7);
  return m;
}

/** Newest row last: is the weekly poll on, and which questions are skipped. */
export function autoState(rows: { kind: "on" | "off" | "skip" | "use"; bankKey: string | null }[]) {
  let on = false;
  const skipped = new Set<string>();
  for (const r of rows) {
    if (r.kind === "on" || r.kind === "off") on = r.kind === "on";
    else if (r.kind === "skip") skipped.add(r.bankKey!);
    else skipped.delete(r.bankKey!);
  }
  return { on, skipped };
}

/** "Most said: 1 litre (6 of 9)": the top answer, every one of them when tied; null = no answers. */
export function topAnswer(choices: string[], counts: { choice: number; n: number }[]) {
  const total = counts.reduce((s, c) => s + c.n, 0);
  if (!total) return null;
  const most = Math.max(...counts.map((c) => c.n));
  const top = counts.filter((c) => c.n === most).sort((a, b) => Number(a.choice === OTHER) - Number(b.choice === OTHER) || a.choice - b.choice);
  return { labels: top.map((c) => (c.choice === OTHER ? "Other" : (choices[c.choice] ?? "?"))), n: most, total };
}
