// The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md, owner 2026-12-16): what everyone did in every module, by date,
// on one page. Worked out live when the page opens and never stored: the platform's own audit rows (users, roles, PINs,
// Business details, products, Plant board, support), and each switched-on module's change records from
// GET <base_url>/api/plantops/activity with a 60-second summary request token (view "activity"). A module that doesn't
// answer in time is named on the page ("missing"); the page keeps working. Owners only; super_admin reads, logged.
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { ACTIVITY_MODULES, activityBadRange, activityRange, isCorrectionAction, MODULE_ACTIVITY_PATH, ModuleActivity, SUMMARY_TOKEN_SECONDS, type ActivityEntry, type ModuleId } from "@plantops/types";
import { describePlatformChange } from "@/lib/activity-text";
import { audit } from "./audit";
import type { CurrentUser } from "./auth";
import { appDb, schema, superDb, withTenant, type PlatformTx } from "./db";
import { HttpError } from "./http";
import { enabledModules, signPlatformToken } from "./sso";

export const ACTIVITY_TIMEOUT_MS = 8000;
const { auditLog, users } = schema;

/** "platform" = the platform's own lines (shown as "Users & roles" on the page). */
export type ActivitySource = ModuleId | "platform";
export type ActivityLine = ActivityEntry & { source: ActivitySource; login: boolean };
export type ActivityAnswer = {
  from: string;
  to: string;
  lines: ActivityLine[];
  /** switched-on modules that answer the log, in chip order (the platform's own lines are always there) */
  sources: ActivitySource[];
  /** modules that didn't answer just now */
  missing: ModuleId[];
  /** modules that had more than the most one answer may hold (the newest are shown) */
  more: ModuleId[];
  /** everyone of the plant, for the "Who did it" list */
  people: { id: string; name: string }[];
};

/** The platform's own lines for one plant in the range. Names of the people a line is about come from the users table. */
export async function platformLines(tx: PlatformTx, tenantId: string, start: Date, end: Date): Promise<ActivityLine[]> {
  const rows = await tx.select().from(auditLog).where(and(eq(auditLog.tenantId, tenantId), gte(auditLog.at, start), lt(auditLog.at, end)));
  const ids = new Set<string>();
  for (const r of rows) {
    if (r.actor.startsWith("user:")) ids.add(r.actor.slice(5));
    if (r.action.startsWith("user.") && r.target) ids.add(r.target);
  }
  const uuid = /^[0-9a-f-]{36}$/i;
  const list = [...ids].filter((i) => uuid.test(i));
  const names = new Map(list.length ? (await tx.select({ id: users.id, name: users.displayName }).from(users).where(and(eq(users.tenantId, tenantId), inArray(users.id, list)))).map((u) => [u.id, u.name]) : []);
  return rows.map((r) => {
    const details = (r.details ?? {}) as Record<string, unknown>;
    const userId = r.actor.startsWith("user:") ? r.actor.slice(5) : null;
    const by = userId ? (names.get(userId) ?? "Someone") : r.actor.startsWith("super_admin:") ? "PlantOps support" : "PlantOps";
    const about = r.action.startsWith("user.") && r.target ? (names.get(r.target) ?? null) : null;
    const words = describePlatformChange(r.action, r.action === "support.opened" ? { ...details, module: r.target } : details, about);
    return {
      at: r.at.toISOString(),
      by,
      user_id: userId && uuid.test(userId) ? userId : null,
      text: words,
      flag: isCorrectionAction(r.action) || (r.action === "user.updated" && details.status === "disabled"),
      reason: null,
      link: null,
      source: "platform" as const,
      login: r.action === "user.login",
    };
  });
}

/** One module's lines, or null when it is off, down, slow or answers something else. */
export async function fetchModuleActivity(moduleId: ModuleId, tenantId: string, from: string, to: string): Promise<ModuleActivity | null> {
  const [mod] = await appDb().select().from(schema.modules).where(eq(schema.modules.id, moduleId));
  if (!mod || mod.status !== "active" || !mod.baseUrl) return null;
  try {
    const token = await signPlatformToken({ purpose: "summary", tenant_id: tenantId, view: "activity" }, moduleId, SUMMARY_TOKEN_SECONDS);
    const url = new URL(MODULE_ACTIVITY_PATH, mod.baseUrl);
    url.searchParams.set("from", from);
    url.searchParams.set("to", to);
    const res = await fetch(url, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      signal: AbortSignal.timeout(ACTIVITY_TIMEOUT_MS),
      redirect: "error",
      cache: "no-store",
    });
    if (!res.ok) return null;
    const parsed = ModuleActivity.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Puts the lists together, newest first. A module's link becomes a /sso/start link, so tapping it logs into the module. */
/** Lab Records and Document Store save no name with their audit rows: "Someone" + a user id gets the plant user's name;
 * "Someone" with no user id is an automatic job (e.g. the 12-month removal of applications). */
export function mergeActivity(own: ActivityLine[], answers: Map<ModuleId, ModuleActivity | null>, names: Map<string, string> = new Map()): Pick<ActivityAnswer, "lines" | "missing" | "more"> {
  const lines = [...own];
  const missing: ModuleId[] = [];
  const more: ModuleId[] = [];
  for (const [m, a] of answers) {
    if (!a) {
      missing.push(m);
      continue;
    }
    if (a.more) more.push(m);
    for (const e of a.entries) lines.push({ ...e, by: e.by === "Someone" ? (e.user_id ? (names.get(e.user_id) ?? "Someone") : "PlantOps (automatic)") : e.by, link: e.link ? `/sso/start?module=${m}&next=${encodeURIComponent(e.link)}` : null, source: m, login: false });
  }
  lines.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return { lines, missing, more };
}

async function activityFor(tenantId: string, from: string, to: string, run: <T>(fn: (tx: PlatformTx) => Promise<T>) => Promise<T>): Promise<ActivityAnswer> {
  const bad = activityBadRange(from, to);
  if (bad) throw new HttpError(400, bad);
  const { start, end } = activityRange(from, to);
  const { enabled, own, people } = await run(async (tx) => ({
    enabled: await enabledModules(tx, tenantId),
    own: await platformLines(tx, tenantId, start, end),
    people: await tx.select({ id: users.id, name: users.displayName }).from(users).where(eq(users.tenantId, tenantId)).orderBy(users.displayName),
  }));
  const modules = ACTIVITY_MODULES.filter((m) => enabled.includes(m));
  const answers = new Map<ModuleId, ModuleActivity | null>();
  const got = await Promise.all(modules.map((m) => fetchModuleActivity(m, tenantId, from, to)));
  modules.forEach((m, i) => answers.set(m, got[i]!));
  return { from, to, ...mergeActivity(own, answers, new Map(people.map((p) => [p.id, p.name]))), sources: [...modules, "platform"], people };
}

/** GET /api/admin/activity: the owner's own plant. */
export function activityForOwner(user: CurrentUser, from: string, to: string) {
  return activityFor(user.tenantId, from, to, (fn) => withTenant(user.tenantId, fn));
}

/** GET /api/super/tenants/:id/activity: super_admin reads any plant's log, read-only; each look is logged where the owner sees it. */
export async function activityForSuper(adminId: string, tenantId: string, from: string, to: string) {
  const answer = await activityFor(tenantId, from, to, (fn) => superDb().transaction(fn));
  await superDb().transaction((tx) => audit(tx, { tenantId, actor: `super_admin:${adminId}`, action: "support.activity_viewed", details: { from, to } }));
  return answer;
}
