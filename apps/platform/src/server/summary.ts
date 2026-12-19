// Live tile numbers ("3 held today"): the platform asks the module directly each time a launcher opens.
// Never stored (CLAUDE.md: owner tiles show the same data staff enter, never a copy).
import { eq } from "drizzle-orm";
import { canAccessModule } from "@plantops/auth";
import { DESK_ROLES, pageViewIn, viewOnlyIn, MODULE_SUMMARY_PATH, ModuleSummary, SUMMARY_TOKEN_SECONDS, type ModuleId, type RoleId, type SummaryView } from "@plantops/types";
import type { CurrentUser } from "./auth";
import { appDb, schema, superDb, withTenant } from "./db";
import { forbidden } from "./http";
import { enabledModules, signPlatformToken } from "./sso";

export const SUMMARY_TIMEOUT_MS = 3000;

export type TileSummary = ({ state: "ok" } & ModuleSummary) | { state: "unavailable" };
const unavailable: TileSummary = { state: "unavailable" };

/**
 * Asks one module for one plant's numbers. The request carries a 60-second platform-signed ticket
 * (purpose "summary", no user), so the module knows it is really the platform and for which plant.
 * Any problem (module off, down, slow, error, wrong answer) -> "unavailable"; the launcher keeps working.
 */
export async function fetchModuleSummary(moduleId: ModuleId, tenantId: string, view: SummaryView): Promise<TileSummary> {
  const [mod] = await appDb().select().from(schema.modules).where(eq(schema.modules.id, moduleId));
  if (!mod || mod.status !== "active" || !mod.baseUrl) return unavailable;
  try {
    const token = await signPlatformToken({ purpose: "summary", tenant_id: tenantId, view }, moduleId, SUMMARY_TOKEN_SECONDS);
    const res = await fetch(new URL(MODULE_SUMMARY_PATH, mod.baseUrl), {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      signal: AbortSignal.timeout(SUMMARY_TIMEOUT_MS),
      redirect: "error",
      cache: "no-store",
    });
    if (!res.ok) return unavailable;
    const parsed = ModuleSummary.safeParse(await res.json());
    return parsed.success ? { state: "ok", ...parsed.data } : unavailable;
  } catch {
    return unavailable;
  }
}

/**
 * Which numbers this person's tile asks for: owner, "desk" (a non-owner holding one of the module's DESK_ROLES, e.g.
 * Attendance's Office staff / Supervisor), "viewer" (view-only: a Stock / Document / Order viewer, Plant staff in
 * Order Capture), else staff.
 */
export function summaryViewFor(roles: readonly RoleId[], moduleId: ModuleId): SummaryView {
  if (roles.includes("tenant_admin")) return "owner";
  // Marketing staff without an order role: customer numbers, never order counts or the plant's money
  if (moduleId === "order_capture" && roles.includes("marketing_staff") && !roles.some((r) => r === "order_desk" || r === "accounts" || r === "delivery_staff"))
    return "marketing";
  if (viewOnlyIn(roles, moduleId)) return "viewer";
  // a Store keeper in Sales (purchases received only): purchase counts, never money or orders
  if (pageViewIn(roles, moduleId)) return "purchases";
  return DESK_ROLES[moduleId]?.some((r) => roles.includes(r)) ? "desk" : "staff";
}

/** GET /api/launcher/summary/:module - only for a module this user may open. */
export async function summaryForUser(user: CurrentUser, moduleId: ModuleId) {
  const enabled = await withTenant(user.tenantId, (tx) => enabledModules(tx, user.tenantId));
  if (!canAccessModule(user.roles, enabled, moduleId)) throw forbidden("This module is not available for you");
  return fetchModuleSummary(moduleId, user.tenantId, summaryViewFor(user.roles, moduleId));
}

/** super_admin dashboard: the owner's numbers for any plant, for modules in that plant's plan. */
export async function summaryForSuper(tenantId: string, moduleId: ModuleId) {
  const enabled = await superDb().transaction((tx) => enabledModules(tx, tenantId));
  if (!enabled.includes(moduleId)) throw forbidden("This module is not in the plant's plan");
  return fetchModuleSummary(moduleId, tenantId, "owner");
}

/**
 * GET /api/launcher/reports - the owner's Reports card (docs/REPORTS_PHASE_PLAN.md): last month's sales from Order
 * Capture ("reports" view). Owners only, and only when Order Capture is in the plant's plan. The same for
 * GET /api/launcher/customers - the owner's Customers card (docs/CUSTOMER_PAGE_PHASE_PLAN.md): "customers" view.
 */
/** GET /api/launcher/accounts-desk - the Accounts desk card (owners, Accounts, Marketing staff): counts from Sales, never plant money. */
export async function accountsDeskSummaryForUser(user: CurrentUser) {
  if (!user.roles.some((r) => r === "tenant_admin" || r === "accounts" || r === "marketing_staff")) throw forbidden("The Accounts desk is for owners, Accounts and Marketing staff");
  const enabled = await withTenant(user.tenantId, (tx) => enabledModules(tx, user.tenantId));
  if (!enabled.includes("order_capture")) throw forbidden("The Accounts desk needs Sales");
  return fetchModuleSummary("order_capture", user.tenantId, "accounts_desk");
}

/**
 * GET /api/launcher/jar - the 20 L card (owner, 2026-12-19; docs/JAR_ACCOUNT_PHASE_PLAN.md): counts from Sales, never money.
 * No badges = the plant has no 20 L customers, and the launcher hides the card.
 */
export async function jarSummaryForUser(user: CurrentUser) {
  if (!user.roles.some((r) => r === "tenant_admin" || r === "accounts" || r === "marketing_staff")) throw forbidden("20 L is for owners, Accounts and Marketing staff");
  const enabled = await withTenant(user.tenantId, (tx) => enabledModules(tx, user.tenantId));
  if (!enabled.includes("order_capture")) throw forbidden("20 L needs Sales");
  return fetchModuleSummary("order_capture", user.tenantId, "jar");
}

export async function reportsSummaryForUser(user: CurrentUser, view: "reports" | "customers" = "reports") {
  const what = view === "reports" ? "Reports" : "Customers";
  const owner = user.roles.includes("tenant_admin");
  // Marketing staff get the Customers card too, with their own numbers (no plant money; owner, 2026-11-07)
  const marketing = !owner && view === "customers" && user.roles.includes("marketing_staff");
  if (!owner && !marketing) throw forbidden(`${what} are for the plant's owners`);
  const enabled = await withTenant(user.tenantId, (tx) => enabledModules(tx, user.tenantId));
  if (!enabled.includes("order_capture")) throw forbidden(`${what} need Sales`);
  return fetchModuleSummary("order_capture", user.tenantId, marketing ? "marketing" : view);
}
