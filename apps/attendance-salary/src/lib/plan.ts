// Month plan rules (docs/MONTH_PLAN_PHASE_PLAN.md; owner 2026-12-05). ONLY FOR PLANNING: nothing here feeds attendance,
// day marks, leave or salary. Days ahead show the plan; days gone by show what happened (worked out from the marks with
// the calendar's own rules, server/plan.ts) and, where the month has a plan, compare the two.
import { addMonths, monthDays, weekdayMon0 } from "./days";

export type PlanKind = "working" | "weekly_off" | "leave" | "holiday";
export const PLAN_KINDS: readonly PlanKind[] = ["working", "weekly_off", "leave", "holiday"];
export const PLAN_LABEL: Record<PlanKind, string> = { working: "Working", weekly_off: "Weekly off", leave: "Leave", holiday: "Holiday" };
/** The letter in a plan box (Working is an empty box). */
export const PLAN_LETTER: Record<PlanKind, string> = { working: "", weekly_off: "W", leave: "L", holiday: "H" };

export const PLAN_NOTE_MAX = 120;
/** How far ahead a plan can be made: this month and the next 2 (owner, 2026-12-05). */
export const PLAN_AHEAD_MONTHS = 2;
/** The oldest month the page opens (the first month Attendance ran anywhere). */
export const PLAN_FIRST_MONTH = "2026-01";
export const MIN_ON_DUTY_MAX = 200;

/**
 * What happened on a day gone by (or today), for the grid: present (a full or short day; `short` kept apart so the
 * letter can say so), absent, off (the owner's day mark OFF), holiday (a Paid holiday on the person's list), `in` =
 * today with a mark, `not_yet` = today with nothing yet, `none` = not employed that day (before Joined on / after the
 * Last day).
 */
export type PastStatus = "present" | "short" | "absent" | "off" | "holiday" | "in" | "not_yet" | "none";

export const PAST_LETTER: Record<PastStatus, string> = { present: "P", short: "S", absent: "A", off: "O", holiday: "H", in: "P", not_yet: "·", none: "" };

/** A day gone by compared with the plan: absent on a planned working day, or came in on a planned day off. */
export type PlanFlag = "unplanned_absence" | "came_on_off";

const came = (s: PastStatus) => s === "present" || s === "short" || s === "in";

/**
 * The flag for one past day. `planned` = the month has a plan at all (otherwise nothing is compared: an empty plan
 * would make every absence look "not planned").
 */
export function flagFor(plan: PlanKind, past: PastStatus, planned: boolean): PlanFlag | null {
  if (!planned) return null;
  if (past === "absent" && plan === "working") return "unplanned_absence";
  if (came(past) && plan !== "working") return "came_on_off";
  return null;
}

/** Months the page may open: from PLAN_FIRST_MONTH to this month + PLAN_AHEAD_MONTHS. */
export const lastPlanMonth = (thisMonth: string) => addMonths(thisMonth, PLAN_AHEAD_MONTHS);

/** May a plan box on `day` be changed? Today and later, up to the end of the last plannable month. */
export function editableDay(day: string, today: string): boolean {
  const last = monthDays(lastPlanMonth(today.slice(0, 7))).at(-1)!;
  return day >= today && day <= last;
}

/**
 * "Copy last month's weekly offs" (owner, 2026-12-05: weekly offs are set by hand each month; copying keeps it quick):
 * the weekdays on which a person had a Weekly off in the month before (0 = Monday). Leaves and holidays are dates, so
 * they are never copied.
 */
export function weeklyOffWeekdays(prevMonthPlan: ReadonlyMap<string, PlanKind>): Set<number> {
  const out = new Set<number>();
  for (const [day, kind] of prevMonthPlan) if (kind === "weekly_off") out.add(weekdayMon0(day));
  return out;
}

/**
 * The days of `month` that copying would set to Weekly off for one person: on those weekdays, today or later, where
 * the plan is still a plain working day (a leave or holiday already planned is kept).
 */
export function copyTargets(month: string, today: string, weekdays: ReadonlySet<number>, current: ReadonlyMap<string, PlanKind>): string[] {
  return monthDays(month).filter((d) => editableDay(d, today) && weekdays.has(weekdayMon0(d)) && (current.get(d) ?? "working") === "working");
}
