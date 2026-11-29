// Business details → Setup checklist (docs/SETUP_CHECKLIST_PHASE_PLAN.md SC-1; owner 2026-11-29). Every step's status is
// worked out live when the page opens and never stored: the platform's own steps from its tables, each module's from
// GET <base_url>/api/plantops/setup with a 60-second summary request token (view "setup"). Owners only; super_admin reads
// any plant's. A module that doesn't answer in time shows "Couldn't check right now"; the page keeps working.
import { and, eq, inArray } from "drizzle-orm";
import { MODULE_SETUP_PATH, ModuleSetup, SETUP_FEATURES, SETUP_STEPS, SUMMARY_TOKEN_SECONDS, type ModuleId, type SetupStatus } from "@plantops/types";
import type { CurrentUser } from "./auth";
import { appDb, schema, superDb, withTenant, type PlatformTx } from "./db";
import { enabledModules, signPlatformToken } from "./sso";

export const SETUP_TIMEOUT_MS = 6000;
const { pushSubscriptions, tenantProfiles, tenantSkus, userRoles, users } = schema;

type Answer = { key: string; status: SetupStatus; detail?: string };
export type ChecklistStep = { key: string; label: string; why: string; href: string; status: SetupStatus; detail: string | null };
export type ChecklistFeature = { id: string; title: string; state: "ok" | "unavailable"; steps: ChecklistStep[] };
export type Checklist = { features: ChecklistFeature[] };

const filled = (...v: (string | null | undefined)[]) => v.every((x) => !!x && x.trim().length > 0);

/** The platform's own steps (Business details, products, phone alerts). Sales-only steps only with Sales switched on. */
/** `push` = false for super_admin: its login has no read on push_subscriptions (a grant would be a permission change), so
 * the phone-alerts step is left out of its copy. */
export async function platformSteps(tx: PlatformTx, tenantId: string, enabled: ModuleId[], push = true): Promise<Answer[]> {
  const [p] = await tx.select().from(tenantProfiles).where(eq(tenantProfiles.tenantId, tenantId));
  const out: Answer[] = [];
  const yes = (key: string, ok: boolean, detail?: string) => out.push(ok ? { key, status: "done" } : { key, status: "todo", ...(detail ? { detail } : {}) });
  yes("business.address", filled(p?.address, p?.city, p?.state, p?.pincode));
  yes("business.phone", filled(p?.phone));
  /** two parts: both = done, one = in progress naming the missing one, none = to do */
  const pair = (key: string, a: boolean, b: boolean, aMissing: string, bMissing: string) =>
    out.push(a && b ? { key, status: "done" } : a || b ? { key, status: "doing", detail: a ? bMissing : aMissing } : { key, status: "todo" });
  pair("business.look", !!p?.logoType, filled(p?.brandColor), "No logo yet", "No brand colour yet");
  if (enabled.includes("order_capture")) {
    pair("business.support", filled(p?.supportPhone), filled(p?.supportHours), "Phone missing", "Hours missing");
    const products = await tx.select({ rate: tenantSkus.gstRate }).from(tenantSkus).where(and(eq(tenantSkus.tenantId, tenantId), eq(tenantSkus.status, "active")));
    // GST-registered plants set rates above 0 on their products; only then is the plant's GSTIN asked for
    if (products.some((x) => x.rate !== null && Number(x.rate) > 0)) yes("business.gstin", filled(p?.gstin));
    const noRate = products.filter((x) => x.rate === null).length;
    if (products.length) out.push(noRate ? { key: "business.gst_rates", status: noRate === products.length ? "todo" : "doing", detail: `${noRate} of ${products.length} products without a rate` } : { key: "business.gst_rates", status: "done" });
  }
  const owners = !push ? [] : await tx
    .select({ id: users.id })
    .from(users)
    .innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.roleId, "tenant_admin")))
    .where(and(eq(users.tenantId, tenantId), eq(users.status, "active")));
  if (push && owners.length) {
    const ids = owners.map((o) => o.id);
    const on = new Set((await tx.select({ u: pushSubscriptions.userId }).from(pushSubscriptions).where(and(eq(pushSubscriptions.tenantId, tenantId), inArray(pushSubscriptions.userId, ids)))).map((r) => r.u));
    const n = ids.filter((i) => on.has(i)).length;
    out.push(n === ids.length ? { key: "business.push", status: "done" } : { key: "business.push", status: n ? "doing" : "todo", detail: `${n} of ${ids.length} owner${ids.length === 1 ? "" : "s"} get phone alerts` });
  }
  return out;
}

/** One module's answer, or null when it is off, down, slow or answers something else. */
export async function fetchModuleSetup(moduleId: ModuleId, tenantId: string): Promise<Answer[] | null> {
  const [mod] = await appDb().select().from(schema.modules).where(eq(schema.modules.id, moduleId));
  if (!mod || mod.status !== "active" || !mod.baseUrl) return null;
  try {
    const token = await signPlatformToken({ purpose: "summary", tenant_id: tenantId, view: "setup" }, moduleId, SUMMARY_TOKEN_SECONDS);
    const res = await fetch(new URL(MODULE_SETUP_PATH, mod.baseUrl), {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      signal: AbortSignal.timeout(SETUP_TIMEOUT_MS),
      redirect: "error",
      cache: "no-store",
    });
    if (!res.ok) return null;
    const parsed = ModuleSetup.safeParse(await res.json());
    return parsed.success ? parsed.data.steps : null;
  } catch {
    return null;
  }
}

const hrefFor = (module: ModuleId | null, path: string) => (module ? `/sso/start?module=${module}&next=${encodeURIComponent(path)}` : path);

/**
 * Builds the cards: only features whose module is switched on; each step in the catalogue's order with its label, reason
 * and link from SETUP_STEPS (a key the catalogue doesn't know, or one for another card, is dropped). A finished card goes
 * last; a module that didn't answer keeps its card with "Couldn't check right now".
 */
export function buildChecklist(enabled: ModuleId[], answers: Map<ModuleId | null, Answer[] | null>): Checklist {
  const features: ChecklistFeature[] = [];
  for (const f of SETUP_FEATURES) {
    if (f.module && !enabled.includes(f.module)) continue;
    const got = answers.get(f.module);
    if (got === null || got === undefined) {
      if (f.module) features.push({ id: f.id, title: f.title, state: "unavailable", steps: [] });
      continue;
    }
    const byKey = new Map(got.map((a) => [a.key, a]));
    const steps = Object.entries(SETUP_STEPS)
      .filter(([key, s]) => s.feature === f.id && byKey.has(key))
      .map(([key, s]) => ({ key, label: s.label, why: s.why, href: hrefFor(f.module, s.path), status: byKey.get(key)!.status, detail: byKey.get(key)!.detail ?? null }));
    if (steps.length) features.push({ id: f.id, title: f.title, state: "ok", steps });
  }
  const ready = (f: ChecklistFeature) => f.state === "ok" && f.steps.every((s) => s.status === "done");
  return { features: [...features.filter((f) => !ready(f)), ...features.filter(ready)] };
}

async function checklistFor(tenantId: string, run: <T>(fn: (tx: PlatformTx) => Promise<T>) => Promise<T>, push: boolean): Promise<Checklist> {
  const { enabled, own } = await run(async (tx) => {
    const enabled = await enabledModules(tx, tenantId);
    return { enabled, own: await platformSteps(tx, tenantId, enabled, push) };
  });
  const modules = [...new Set(SETUP_FEATURES.map((f) => f.module).filter((m): m is ModuleId => !!m && enabled.includes(m)))];
  const answers = new Map<ModuleId | null, Answer[] | null>([[null, own]]);
  await Promise.all(modules.map(async (m) => answers.set(m, await fetchModuleSetup(m, tenantId))));
  return buildChecklist(enabled, answers);
}

/** GET /api/admin/setup: the owner's own plant. */
export function setupForOwner(user: CurrentUser) {
  return checklistFor(user.tenantId, (fn) => withTenant(user.tenantId, fn), true);
}

/** GET /api/super/tenants/:id/setup: super_admin reads any plant's checklist (read-only; nothing to change on it). */
export function setupForSuper(tenantId: string) {
  return checklistFor(tenantId, (fn) => superDb().transaction(fn), false);
}
