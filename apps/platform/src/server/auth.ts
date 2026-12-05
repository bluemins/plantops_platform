import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { sql } from "drizzle-orm";
import type { RoleId } from "@plantops/types";
import { audit } from "./audit";
import { burnTime, randomToken, sha256, validateSecret, verifySecret, hashSecret, type SecretKind } from "./crypto";
import type { Browser, Device } from "./client-info";
import { appDb, schema, withTenant, type PlatformTx } from "./db";
import { env } from "./env";
import { badRequest, cookieHeader, forbidden, getCookie, HttpError, unauthorized } from "./http";
import { notifyLockout } from "./platform-events";

const { users, userRoles, sessions, tenants } = schema;

export const SESSION_COOKIE = "plantops_session";
const SESSION_HOURS = 12; // one shift
/**
 * Owners (tenant_admin) stay logged in for 7 days, and every use restarts the 7 days (owner, 2026-12-05). Staff keep
 * the 12-hour shift. The database row's expires_at is the real limit; the owner's cookie is kept by the browser for
 * as long as it allows (OWNER_COOKIE_DAYS) so a sliding session isn't cut off by an older cookie expiry.
 */
export const OWNER_SESSION_DAYS = 7;
const OWNER_COOKIE_DAYS = 400;
/** Write the new expiry at most once an hour, not on every request. */
const OWNER_SLIDE_EVERY_MS = 3_600_000;
const DAY_MS = 86_400_000;
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CurrentUser {
  tenantId: string;
  userId: string;
  username: string;
  displayName: string;
  roles: RoleId[];
  secretKind: SecretKind;
  mustChangeSecret: boolean;
  sessionHash: string;
}

const invalidLogin = () => new HttpError(401, "Plant code, username or PIN/password is wrong");
const lockedLogin = () =>
  new HttpError(423, `Too many wrong attempts. Try again in ${LOCK_MINUTES} minutes or ask your plant owner to unlock you.`);

export async function resolveTenant(plantCode: string): Promise<string | null> {
  const res = await appDb().execute<{ id: string | null }>(sql`select platform.resolve_tenant(${plantCode}) as id`);
  return res.rows[0]?.id ?? null;
}

export async function loadRoles(tx: PlatformTx, userId: string): Promise<RoleId[]> {
  const rows = await tx.select({ roleId: userRoles.roleId }).from(userRoles).where(eq(userRoles.userId, userId));
  return rows.map((r) => r.roleId as RoleId).sort();
}

/**
 * What we note about a successful login (B-03, docs/STABILITY_PLAN.md: why people log in many times a day). No IP
 * address, nothing about the PIN / password.
 */
export interface LoginContext {
  device: Device;
  browser: Browser;
  /** The login page says whether it runs as the installed app (home-screen icon) or in a browser tab. */
  app: "installed" | "browser" | "unknown";
  /** Where the login started: a module link / icon (`/sso/start?module=…`), the plain login page, or elsewhere. */
  via: "module_link" | "login_page" | "other";
  module?: string;
  /** The session cookie the phone sent with the login, if any (read with readSessionCookie). */
  previous: SessionCookie | "none" | "unreadable";
}

/** "none" / "unreadable" / the cookie's parts: what the phone still had when it asked to log in. */
export function readSessionCookie(req: Request): SessionCookie | "none" | "unreadable" {
  if (!getCookie(req, SESSION_COOKIE)) return "none";
  return parseSessionCookie(req) ?? "unreadable";
}

/** The `next` the login page was opened with → where this login started. */
export function loginVia(next: string | undefined): Pick<LoginContext, "via" | "module"> {
  if (!next) return { via: "login_page" };
  if (!next.startsWith("/") || next.startsWith("//")) return { via: "other" };
  const url = new URL(next, "http://x");
  if (url.pathname !== "/sso/start") return { via: "other" };
  const module = url.searchParams.get("module");
  return module && /^[a-z_]{1,40}$/.test(module) ? { via: "module_link", module } : { via: "module_link" };
}

/** What had happened to the session the phone still sent (same plant: looked up; another plant: not looked at). */
async function previousSessionState(tx: PlatformTx, tenantId: string, userId: string, previous: LoginContext["previous"], now: Date) {
  if (previous === "none") return { previous: "none" };
  if (previous === "unreadable") return { previous: "unknown" };
  if (previous.tenantId !== tenantId) return { previous: "other_plant" };
  const [row] = await tx.select().from(sessions).where(eq(sessions.idHash, previous.sessionHash));
  if (!row) return { previous: "unknown" };
  if (row.revokedAt) return { previous: "logged_out" };
  if (row.expiresAt <= now) return { previous: "expired", ended_minutes_ago: Math.round((now.getTime() - row.expiresAt.getTime()) / 60_000) };
  return { previous: row.userId === userId ? "still_valid" : "other_user" };
}

/** Plant code + username + PIN/password. Returns the session cookie value. */
export async function loginUser(input: { plantCode: string; username: string; secret: string; context?: LoginContext }) {
  const tenantId = await resolveTenant(input.plantCode);
  if (!tenantId) {
    await burnTime(input.secret);
    throw invalidLogin();
  }
  // Failed-attempt counters must be saved, so the transaction returns an outcome instead of throwing.
  const outcome = await withTenant(tenantId, async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.username, input.username.trim().toLowerCase()));
    if (!user || user.status !== "active") {
      await burnTime(input.secret);
      return { kind: "invalid" as const };
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) return { kind: "locked" as const };

    if (!(await verifySecret(user.secretHash, input.secret))) {
      const failed = user.failedAttempts + 1;
      const lock = failed >= MAX_FAILED_ATTEMPTS;
      await tx
        .update(users)
        .set({ failedAttempts: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null })
        .where(eq(users.id, user.id));
      if (!lock) return { kind: "invalid" as const };
      await audit(tx, { tenantId, actor: `user:${user.id}`, action: "user.locked", target: user.id });
      return { kind: "locked" as const, justLocked: { id: user.id, name: user.displayName, pin: user.secretKind === "pin" } };
    }

    await tx.update(users).set({ failedAttempts: 0, lockedUntil: null }).where(eq(users.id, user.id));
    if (input.context) {
      const { previous, module, ...client } = input.context;
      const before = await previousSessionState(tx, tenantId, user.id, previous, new Date());
      await audit(tx, { tenantId, actor: `user:${user.id}`, action: "user.login", target: user.id, details: { ...client, ...(module ? { module } : {}), ...before } });
    }
    const token = randomToken();
    const owner = (await loadRoles(tx, user.id)).includes("tenant_admin");
    await tx.insert(sessions).values({
      idHash: sha256(token),
      tenantId,
      userId: user.id,
      expiresAt: new Date(Date.now() + (owner ? OWNER_SESSION_DAYS * DAY_MS : SESSION_HOURS * 3_600_000)),
    });
    return { kind: "ok" as const, cookieValue: `${tenantId}.${token}`, mustChangeSecret: user.mustChangeSecret, owner };
  });

  if (outcome.kind === "invalid") throw invalidLogin();
  if (outcome.kind === "locked") {
    // the owners hear about it (once per lock), so they can unlock the person straight away
    if ("justLocked" in outcome && outcome.justLocked) {
      await notifyLockout(tenantId, outcome.justLocked, new Date(Date.now() + LOCK_MINUTES * 60_000), LOCK_MINUTES);
    }
    throw lockedLogin();
  }
  return outcome;
}

export function sessionCookie(value: string, owner = false) {
  const maxAgeSeconds = owner ? OWNER_COOKIE_DAYS * 86_400 : SESSION_HOURS * 3600;
  return cookieHeader(SESSION_COOKIE, value, { maxAgeSeconds, secure: env.secureCookies });
}
export function clearedSessionCookie() {
  return cookieHeader(SESSION_COOKIE, "", { maxAgeSeconds: 0, secure: env.secureCookies });
}

type SessionCookie = { tenantId: string; sessionHash: string };

/** The session cookie is "<tenantId>.<random>"; the tenant part only tells us which tenant to look in. */
function parseSessionCookie(req: Request): SessionCookie | null {
  const raw = getCookie(req, SESSION_COOKIE);
  const dot = raw?.indexOf(".") ?? -1;
  if (!raw || dot < 0) return null;
  const tenantId = raw.slice(0, dot);
  const token = raw.slice(dot + 1);
  return UUID_RE.test(tenantId) && token ? { tenantId, sessionHash: sha256(token) } : null;
}

/** Valid, unexpired session of an active user in an active tenant - or null. */
export async function getCurrentUser(req: Request): Promise<CurrentUser | null> {
  const parsed = parseSessionCookie(req);
  if (!parsed) return null;
  return withTenant(parsed.tenantId, async (tx) => {
    const [row] = await tx
      .select({ user: users, expiresAt: sessions.expiresAt })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .innerJoin(tenants, eq(tenants.id, sessions.tenantId))
      .where(
        and(
          eq(sessions.idHash, parsed.sessionHash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, new Date()),
          eq(users.status, "active"),
          eq(tenants.status, "active"),
        ),
      );
    if (!row) return null;
    const roles = await loadRoles(tx, row.user.id);
    // Owners: each use restarts the 7 days (written at most once an hour). Staff sessions never slide.
    if (roles.includes("tenant_admin")) {
      const renewed = Date.now() + OWNER_SESSION_DAYS * DAY_MS;
      if (renewed - row.expiresAt.getTime() >= OWNER_SLIDE_EVERY_MS) {
        await tx.update(sessions).set({ expiresAt: new Date(renewed) }).where(eq(sessions.idHash, parsed.sessionHash));
      }
    }
    return {
      tenantId: parsed.tenantId,
      userId: row.user.id,
      username: row.user.username,
      displayName: row.user.displayName,
      roles,
      secretKind: row.user.secretKind,
      mustChangeSecret: row.user.mustChangeSecret,
      sessionHash: parsed.sessionHash,
    };
  });
}

/** Any logged-in plant user. Until they replace a temporary PIN/password, only change-secret is allowed. */
export async function requireUser(req: Request, opts: { allowMustChange?: boolean } = {}) {
  const user = await getCurrentUser(req);
  if (!user) throw unauthorized();
  if (user.mustChangeSecret && !opts.allowMustChange) throw forbidden("Please set your own PIN/password first");
  return user;
}

export async function requireTenantAdmin(req: Request) {
  const user = await requireUser(req);
  if (!user.roles.includes("tenant_admin")) throw forbidden();
  return user;
}

export async function logout(req: Request) {
  const parsed = parseSessionCookie(req);
  if (!parsed) return;
  await withTenant(parsed.tenantId, (tx) =>
    tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.idHash, parsed.sessionHash)),
  );
}

/** User replaces their PIN/password. Other sessions of this user are logged out. */
export async function changeSecret(user: CurrentUser, current: string, next: string) {
  await withTenant(user.tenantId, async (tx) => {
    const [row] = await tx.select().from(users).where(eq(users.id, user.userId));
    if (!row || !(await verifySecret(row.secretHash, current))) throw badRequest("Current PIN/password is wrong");
    const problem = validateSecret(row.secretKind, next);
    if (problem) throw badRequest(problem);
    if (next === current) throw badRequest("Choose a new PIN/password, different from the current one");
    await tx
      .update(users)
      .set({ secretHash: await hashSecret(next), mustChangeSecret: false })
      .where(eq(users.id, user.userId));
    await tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, user.userId), ne(sessions.idHash, user.sessionHash), isNull(sessions.revokedAt)));
    await audit(tx, { tenantId: user.tenantId, actor: `user:${user.userId}`, action: "user.secret_changed", target: user.userId });
  });
}
