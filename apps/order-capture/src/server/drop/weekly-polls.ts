// Weekly polls that open by themselves (owner, 2026-12-19: "I am ok with the Automatic option"; rules and the 16
// questions: src/lib/poll-bank.ts). The push job (every 5 minutes) calls openWeeklyPoll before it queues the "New poll"
// pushes: on Monday from 10:00 India time the next question becomes an ordinary poll. One per plant per week is kept by
// the database (polls_one_bank_poll_a_week), so running it again adds nothing. Off until the owner switches it on.
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { brandKey } from "@/lib/brand";
import { addDays } from "@/lib/customer-insights";
import { autoState, bankPoll, bankQueue, LAST_HOUR, nextMonday, OPEN_HOUR, POLL_BANK } from "@/lib/poll-bank";
import { weekStart } from "@/lib/polls";
import { requireAccess } from "../access";
import { audit } from "../audit";
import { schema, withTenant, type OcTx } from "../db";
import { badRequest, conflict, notFound } from "../http";
import type { OcUser } from "../session";
import { dropAppOfPlant } from "./config";

const { auditLog, pollAutoChanges, polls } = schema;

const IST = "Asia/Kolkata";
const istDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(d);
const istHour = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", hourCycle: "h23" }).format(d));
const istMidnight = (day: string) => new Date(`${day}T00:00:00+05:30`);
const WHO = "Weekly polls (automatic)";

async function facts(tx: OcTx, tenantId: string, main: string, now: Date) {
  const changes = await tx.select().from(pollAutoChanges).where(eq(pollAutoChanges.tenantId, tenantId)).orderBy(asc(pollAutoChanges.seq));
  const bank = await tx.select({ key: polls.bankKey, week: polls.bankWeek }).from(polls).where(and(eq(polls.tenantId, tenantId), isNotNull(polls.bankKey)));
  // weeks (from this one) with a poll of the owner's own for the main brand, open or still to open
  const own = (await tx.select().from(polls).where(and(eq(polls.tenantId, tenantId), sql`${polls.bankKey} is null`, sql`${polls.closedEarlyAt} is null`, sql`${polls.opensAt} >= ${istMidnight(weekStart(istDate(now)))}`))).filter((p) =>
    p.brands.some((b) => brandKey(b) === brandKey(main)),
  );
  const lastOn = changes.filter((c) => c.kind === "on").at(-1) ?? null;
  const busy = new Set([...bank.map((b) => b.week!), ...own.map((p) => weekStart(istDate(p.opensAt)))]);
  return { ...autoState(changes), lastOn, busy, queue: (skipped: Set<string>) => bankQueue(bank.map((b) => b.key!), skipped), asked: bank.map((b) => b.key!) };
}

/** Owner (support reads): on or off, the next question and its day, and the whole list in the order it will be asked. */
export async function weeklyPolls(user: OcUser, now = new Date()) {
  requireAccess(user, "drop_polls_view");
  const app = dropAppOfPlant(user.tenantId);
  if (!app) return null;
  return withTenant(user.tenantId, async (tx) => {
    const f = await facts(tx, user.tenantId, app.brand, now);
    let day = nextMonday(istDate(now), istHour(now), f.busy);
    const item = (key: string) => {
      const b = bankPoll(key, app.brand)!;
      return { key, question: b.question, choices: b.other ? [...b.choices, "Other"] : b.choices, why: b.why, asked: f.asked.filter((x) => x === key).length };
    };
    const coming = f.queue(f.skipped).map((key) => {
      const opens_on = day;
      day = nextMonday(addDays(day, 7), 0, f.busy);
      return { ...item(key), opens_on };
    });
    return { on: f.on, coming, skipped: POLL_BANK.filter((b) => f.skipped.has(b.key)).map((b) => item(b.key)) };
  });
}

export const AutoInput = z.union([z.object({ on: z.boolean() }).strict(), z.object({ key: z.string().max(40), skip: z.boolean() }).strict()]);

/** Owner: switch the weekly polls on or off, skip a question or use it again. Saying it twice changes nothing. */
export async function setWeekly(user: OcUser, input: z.infer<typeof AutoInput>, now = new Date()) {
  requireAccess(user, "drop_polls");
  const app = dropAppOfPlant(user.tenantId);
  if (!app) throw badRequest("The customer app isn't set up for this plant yet.");
  return withTenant(user.tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.weekly_polls'), hashtext(${user.tenantId}))`);
    const f = await facts(tx, user.tenantId, app.brand, now);
    const row = { tenantId: user.tenantId, changedBy: user.userId, changedByName: user.name };
    if ("on" in input) {
      if (input.on === f.on) return { ok: true as const };
      await tx.insert(pollAutoChanges).values({ ...row, kind: input.on ? "on" : "off" });
      await audit(tx, user, "drop.poll_auto", null, { on: input.on });
      return { ok: true as const };
    }
    const b = bankPoll(input.key, app.brand);
    if (!b) throw notFound("Question not found");
    if (input.skip === f.skipped.has(input.key)) return { ok: true as const };
    if (input.skip && f.queue(f.skipped).length <= 1) throw conflict("This is the last question left. Switch the weekly polls off instead.");
    await tx.insert(pollAutoChanges).values({ ...row, kind: input.skip ? "skip" : "use", bankKey: input.key });
    await audit(tx, user, "drop.poll_skip", null, { key: input.key, skip: input.skip, question: b.question });
    return { ok: true as const };
  });
}

/** The job: opens this week's question when it is time. True = a poll was opened now. */
export async function openWeeklyPoll(tenantId: string, now = new Date()): Promise<boolean> {
  const app = dropAppOfPlant(tenantId);
  const today = istDate(now);
  const hour = istHour(now);
  if (!app || today !== weekStart(today) || hour < OPEN_HOUR || hour >= LAST_HOUR) return false;
  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.weekly_polls'), hashtext(${tenantId}))`);
    const f = await facts(tx, tenantId, app.brand, now);
    const key = f.queue(f.skipped)[0];
    if (!f.on || !f.lastOn || !key || f.busy.has(today)) return false;
    const b = bankPoll(key, app.brand)!;
    const [row] = await tx
      .insert(polls)
      .values({ tenantId, question: b.question, choices: b.choices, otherAllowed: b.other, brands: [app.brand], opensAt: now, closesAt: istMidnight(addDays(today, 7)), createdBy: f.lastOn.changedBy, createdByName: WHO, bankKey: key, bankWeek: today })
      .onConflictDoNothing()
      .returning({ id: polls.id });
    if (!row) return false;
    await tx.insert(auditLog).values({ tenantId, actor: "weekly-polls", action: "drop.poll_add", target: row.id, details: { by: WHO, question: b.question, choices: b.choices, opens_on: today, closes_on: addDays(today, 6), brands: [app.brand] } });
    return true;
  });
}
