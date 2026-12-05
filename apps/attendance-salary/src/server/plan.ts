// Month plan (v0.99.0; docs/MONTH_PLAN_PHASE_PLAN.md, owner 2026-12-05): the owner or a Supervisor plans each
// employee's days ahead (Working / Weekly off / Leave / Holiday + a note), for this month and the next 2. Days gone by
// show what happened, worked out with the calendar's own rules (src/lib/sessions.ts + lib/salary.ts dayStatuses), and
// are compared with the plan. ONLY FOR PLANNING (owner): nothing here writes attendance, day marks, leave or salary.
// Every change is a new row (append-only in the database); the newest row for a person and day is the plan.
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { istDay, istMonth, monthDays, validDay, validMonth, addMonths } from "@/lib/days";
import {
  MIN_ON_DUTY_MAX,
  PLAN_FIRST_MONTH,
  PLAN_NOTE_MAX,
  copyTargets,
  editableDay,
  flagFor,
  lastPlanMonth,
  weeklyOffWeekdays,
  type PastStatus,
  type PlanFlag,
  type PlanKind,
} from "@/lib/plan";
import { countedDates, dayStatuses, firstSalaryMonth, settingFor, type DayMark, type Holiday } from "@/lib/salary";
import { workDays, type WorkDay } from "@/lib/sessions";
import { requireAccess } from "./access";
import { audit } from "./audit";
import { loadDayMarks } from "./day-marks";
import { schema, withTenant, type AtTx } from "./db";
import { badRequest, notFound } from "./http";
import { loadHolidays } from "./holidays";
import { activeEmployees, loadMarks, type Person } from "./people";
import { readSettings } from "./settings";
import type { AtUser } from "./session";

const { planDays, plantSettings, salarySettings } = schema;

interface PlanEntry {
  kind: PlanKind;
  note: string | null;
}

/** Every plan row between two dates, newest per person and day: person -> day -> plan. */
async function loadPlan(tx: AtTx, tenantId: string, fromDate: string, toDate: string): Promise<Map<string, Map<string, PlanEntry>>> {
  const rows = await tx
    .select({ userId: planDays.userId, day: planDays.day, kind: planDays.kind, note: planDays.note })
    .from(planDays)
    .where(and(eq(planDays.tenantId, tenantId), gte(planDays.day, fromDate), lte(planDays.day, toDate)))
    .orderBy(asc(planDays.createdAt), asc(planDays.id));
  const out = new Map<string, Map<string, PlanEntry>>();
  for (const r of rows) {
    const days = out.get(r.userId) ?? new Map<string, PlanEntry>();
    days.set(r.day, { kind: r.kind, note: r.note });
    out.set(r.userId, days);
  }
  return out;
}

/** Did anything happen on the day (a mark that wasn't cancelled)? */
const markedOn = (d: WorkDay | undefined) => !!d && (d.minutes > 0 || d.blocks.length > 0 || d.entries.some((e) => e.type !== "cancelled"));

/**
 * One person's days gone by and today, the way their calendar shows them. With a salary setting that month: the
 * salary's day rules (work hours, lunch, Joined on / Last day; choice leave shown as the calendar shows it: absent or
 * OFF). Without one: marked = present, else the owner's day mark, a Paid holiday, or absent.
 */
function pastDays(
  dates: readonly string[],
  today: string,
  days: ReadonlyMap<string, WorkDay>,
  marks: ReadonlyMap<string, DayMark>,
  holidays: ReadonlyMap<string, Holiday>,
  settings: Parameters<typeof settingFor>[0],
): Record<string, PastStatus> {
  const out: Record<string, PastStatus> = {};
  const month = dates[0]!.slice(0, 7);
  const setting = settingFor(settings, month);
  const counted = setting ? countedDates(month, today, setting.joinedOn ?? `${firstSalaryMonth(settings)}-01`, setting.leftOn) : null;
  const employed = (d: string) => !setting || ((!setting.joinedOn || d >= setting.joinedOn) && (!setting.leftOn || d <= setting.leftOn));
  if (setting && counted) {
    for (const r of dayStatuses(days, setting.shiftMinutes, counted.dates, setting.getsOvertime, marks, setting.lunchMinutes, setting.workStartMinutes, holidays)) {
      const status = r.holiday?.kind === "choice" ? (marks.get(r.date) === "off" ? "off" : "absent") : r.status;
      out[r.date] = status === "half" ? "short" : status;
    }
  }
  for (const d of dates) {
    if (d > today) break;
    if (!employed(d)) {
      out[d] = "none";
      continue;
    }
    if (d === today) {
      out[d] = markedOn(days.get(d)) || marks.get(d) === "on" ? "in" : marks.get(d) === "off" ? "off" : "not_yet";
      continue;
    }
    if (out[d]) continue;
    const mark = marks.get(d);
    out[d] = mark === "on" ? "present" : mark === "off" ? "off" : markedOn(days.get(d)) ? "present" : holidays.get(d)?.paid ? "holiday" : "absent";
  }
  return out;
}

export interface PlanCell {
  /** the plan for the day (a day without a row is Working) */
  plan: PlanKind;
  note: string | null;
  /** days gone by and today: what happened; null for days ahead */
  past: PastStatus | null;
  flag: PlanFlag | null;
  /** may this box be changed now */
  editable: boolean;
}

export interface PlanPerson extends Person {
  cells: Record<string, PlanCell>;
  /** Working days planned (from the plan only) and days off (Weekly off + Leave) */
  working: number;
  off: number;
}

export interface MonthPlan {
  month: string;
  today: string;
  dates: string[];
  people: PlanPerson[];
  /** per date: people working (days ahead: planned; days gone by: came in); null = a holiday for everyone */
  onDuty: Record<string, number | null>;
  /** the plant's minimum (amber below it on today and days ahead); null = no warning */
  minOnDuty: number | null;
  /** the month has a plan at all (only then are days gone by compared with it) */
  planned: boolean;
  /** days gone by: absent on a planned working day / came on a planned day off */
  unplannedAbsences: { name: string; date: string }[];
  cameOnOff: { name: string; date: string }[];
  prev: string | null;
  next: string | null;
  /** may this user change the plan (owner, Supervisor) */
  canEdit: boolean;
  /** any box of this month can still be changed (today or later, within the plannable months) */
  anyEditable: boolean;
  platformDown: boolean;
}

/** The plant's minimum on duty (default 7; null = no warning). */
const minOf = (row: { minOnDuty: number | null } | null) => (row ? row.minOnDuty : 7);

/**
 * The Month plan page: the plant's active employees (Plant staff) and their month. Owner, Supervisor, PlantOps support
 * (read-only). Months from January 2026 to this month + 2; anything else is 404.
 */
export async function monthPlan(user: AtUser, month: string, now: Date = new Date()): Promise<MonthPlan> {
  requireAccess(user, "plan_view");
  const thisMonth = istMonth(now);
  if (!validMonth(month) || month < PLAN_FIRST_MONTH || month > lastPlanMonth(thisMonth)) throw notFound("Not found");
  const today = istDay(now);
  const dates = monthDays(month);
  const from = dates[0]!;
  const to = dates.at(-1)!;
  const staff = await activeEmployees(user.tenantId);
  const ids = staff.active.map((p) => p.userId);
  const { plan, loaded, marks, holidays, settings, plantRow } = await withTenant(user.tenantId, async (tx) => ({
    plan: await loadPlan(tx, user.tenantId, from, to),
    loaded: from <= today ? await loadMarks(tx, user.tenantId, from, to < today ? to : today) : new Map(),
    marks: from <= today ? await loadDayMarks(tx, user.tenantId, from, to, ids) : new Map<string, Map<string, DayMark>>(),
    holidays: await loadHolidays(tx, user.tenantId, from, to, ids),
    settings: from <= today ? await tx.select().from(salarySettings).where(eq(salarySettings.tenantId, user.tenantId)) : [],
    plantRow: await readSettings(tx, user.tenantId),
  }));
  const planned = [...plan.entries()].some(([id, days]) => ids.includes(id) && days.size > 0);
  const canEdit = user.who.includes("owner") || user.who.includes("supervisor");
  const unplannedAbsences: MonthPlan["unplannedAbsences"] = [];
  const cameOnOff: MonthPlan["cameOnOff"] = [];
  const people = staff.active.map((p): PlanPerson => {
    const mine = plan.get(p.userId) ?? new Map<string, PlanEntry>();
    const l = loaded.get(p.userId);
    const past = from <= today
      ? pastDays(
          dates,
          today,
          workDays(l?.marks ?? [], l?.cancels ?? [], now),
          marks.get(p.userId) ?? new Map(),
          holidays.get(p.userId) ?? new Map(),
          settings.filter((s) => s.userId === p.userId).map((s) => ({ ...s, fromMonth: String(s.fromMonth).slice(0, 7) })),
        )
      : {};
    let working = 0;
    let off = 0;
    const cells: Record<string, PlanCell> = {};
    for (const d of dates) {
      const e = mine.get(d);
      const kind = e?.kind ?? "working";
      if (kind === "working") working++;
      else if (kind !== "holiday") off++;
      const status = past[d] ?? null;
      // today is never flagged: the day isn't over
      const flag = status && d < today ? flagFor(kind, status, planned) : null;
      if (flag === "unplanned_absence") unplannedAbsences.push({ name: p.name, date: d });
      if (flag === "came_on_off") cameOnOff.push({ name: p.name, date: d });
      cells[d] = { plan: kind, note: e?.note ?? null, past: status, flag, editable: canEdit && editableDay(d, today) };
    }
    return { ...p, cells, working, off };
  });
  const onDuty: Record<string, number | null> = {};
  for (const d of dates) {
    if (people.length > 0 && people.every((p) => p.cells[d]!.plan === "holiday") && d >= today) {
      onDuty[d] = null;
      continue;
    }
    onDuty[d] = d < today
      ? people.filter((p) => ["present", "short"].includes(p.cells[d]!.past ?? "")).length
      : people.filter((p) => p.cells[d]!.plan === "working").length;
  }
  const byDate = (a: { date: string; name: string }, b: { date: string; name: string }) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name);
  return {
    month,
    today,
    dates,
    people,
    onDuty,
    minOnDuty: minOf(plantRow),
    planned,
    unplannedAbsences: unplannedAbsences.sort(byDate),
    cameOnOff: cameOnOff.sort(byDate),
    prev: month > PLAN_FIRST_MONTH ? addMonths(month, -1) : null,
    next: month < lastPlanMonth(thisMonth) ? addMonths(month, 1) : null,
    canEdit,
    anyEditable: canEdit && dates.some((d) => editableDay(d, today)),
    platformDown: staff.platformDown,
  };
}

/** An active employee of this plant (the plan is only for them), else 404. */
async function planPerson(user: AtUser, personId: string): Promise<Person> {
  const staff = await activeEmployees(user.tenantId);
  const p = staff.active.find((x) => x.userId === personId);
  if (!p) throw notFound("Not found");
  return p;
}

export const PlanDaysInput = z.object({
  user_id: z.uuid(),
  days: z.array(z.string().refine(validDay, "Not a date")).min(1, "Pick at least one day").max(31, "At most 31 days at once"),
  kind: z.enum(["working", "weekly_off", "leave", "holiday"]),
  note: z.string().trim().max(PLAN_NOTE_MAX, `The note is at most ${PLAN_NOTE_MAX} characters`).nullish(),
});

/**
 * Owner or Supervisor: sets one person's plan on one or more days (today or later, up to the last plannable month).
 * A day already planned the same way (same kind and note) saves nothing. Each change is its own row and its own line
 * in Recent changes. Never touches attendance or salary.
 */
export async function setPlanDays(user: AtUser, input: z.infer<typeof PlanDaysInput>, now: Date = new Date()) {
  requireAccess(user, "plan_edit");
  const today = istDay(now);
  const days = [...new Set(input.days)].sort();
  if (days.some((d) => !editableDay(d, today))) throw badRequest("The plan can be changed from today up to the end of the month after next");
  const note = input.kind === "working" ? null : input.note?.trim() || null;
  if (input.kind === "working" && input.note?.trim()) throw badRequest("A working day has no note");
  const person = await planPerson(user, input.user_id);
  return withTenant(user.tenantId, async (tx) => {
    const current = (await loadPlan(tx, user.tenantId, days[0]!, days.at(-1)!)).get(person.userId) ?? new Map<string, PlanEntry>();
    let changed = 0;
    for (const day of days) {
      const was = current.get(day) ?? { kind: "working" as PlanKind, note: null };
      if (was.kind === input.kind && (was.note ?? null) === note) continue;
      await tx.insert(planDays).values({ tenantId: user.tenantId, userId: person.userId, userName: person.name.slice(0, 100), day, kind: input.kind, note, createdBy: user.userId, createdByName: user.name.slice(0, 100) });
      await audit(tx, user, "plan.day", day, { person: person.name, day, kind: input.kind, ...(note ? { note } : {}), from: was.kind });
      changed++;
    }
    return { changed };
  });
}

export const CopyInput = z.object({ month: z.string().refine(validMonth, "Not a month") });

/**
 * Owner or Supervisor: "Copy last month's weekly offs" (owner 2026-12-05). For every active employee, the weekdays
 * with a Weekly off in the month before become Weekly off in this month, on days today or later that are still plain
 * working days. Leaves and holidays are dates, so they are never copied. One line in Recent changes.
 */
export async function copyWeeklyOffs(user: AtUser, input: z.infer<typeof CopyInput>, now: Date = new Date()) {
  requireAccess(user, "plan_edit");
  const today = istDay(now);
  const month = input.month;
  if (month < today.slice(0, 7) || month > lastPlanMonth(today.slice(0, 7))) throw badRequest("Only this month and the next 2 can be planned");
  const prev = addMonths(month, -1);
  const staff = await activeEmployees(user.tenantId);
  return withTenant(user.tenantId, async (tx) => {
    const before = await loadPlan(tx, user.tenantId, `${prev}-01`, monthDays(prev).at(-1)!);
    const current = await loadPlan(tx, user.tenantId, `${month}-01`, monthDays(month).at(-1)!);
    let days = 0;
    let people = 0;
    for (const p of staff.active) {
      const weekdays = weeklyOffWeekdays(new Map([...(before.get(p.userId) ?? new Map<string, PlanEntry>())].map(([d, e]) => [d, e.kind])));
      const targets = copyTargets(month, today, weekdays, new Map([...(current.get(p.userId) ?? new Map<string, PlanEntry>())].map(([d, e]) => [d, e.kind])));
      if (targets.length === 0) continue;
      people++;
      days += targets.length;
      await tx.insert(planDays).values(targets.map((day) => ({ tenantId: user.tenantId, userId: p.userId, userName: p.name.slice(0, 100), day, kind: "weekly_off" as const, note: null, createdBy: user.userId, createdByName: user.name.slice(0, 100) })));
    }
    if (days > 0) await audit(tx, user, "plan.copy", month, { month, from: prev, days, people });
    return { days, people };
  });
}

export const MinOnDutyInput = z.object({ min: z.number().int().min(1).max(MIN_ON_DUTY_MAX).nullable() });

/** Owner: the plan's minimum on duty (amber below it), or no warning (`null`). In Recent changes. */
export async function saveMinOnDuty(user: AtUser, input: z.infer<typeof MinOnDutyInput>) {
  requireAccess(user, "settings");
  return withTenant(user.tenantId, async (tx) => {
    const before = await readSettings(tx, user.tenantId);
    const from = minOf(before);
    const who = { updatedBy: user.userId, updatedByName: user.name, updatedAt: new Date() };
    await tx
      .insert(plantSettings)
      .values({ tenantId: user.tenantId, minOnDuty: input.min, ...who })
      .onConflictDoUpdate({ target: plantSettings.tenantId, set: { minOnDuty: input.min, ...who } });
    if (from !== input.min) await audit(tx, user, "settings.min_on_duty", null, { from, to: input.min });
    return { min: input.min };
  });
}

/** For the Settings page: the plant's minimum on duty (owner; support reads). */
export async function minOnDutyFor(user: AtUser): Promise<number | null> {
  requireAccess(user, "view_settings");
  return minOf(await withTenant(user.tenantId, (tx) => readSettings(tx, user.tenantId)));
}
