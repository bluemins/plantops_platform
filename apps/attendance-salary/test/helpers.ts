import { randomUUID } from "node:crypto";
import pg from "pg";
import { sql } from "drizzle-orm";
import { vi } from "vitest";
import type { RoleId } from "@plantops/types";
import { attendDb } from "@/server/db";
import { kit } from "@/server/kit";
import { supportUser, toAtUser, type AtUser } from "@/server/session";

/**
 * Tests of other rules fix old days (September 2026), so their Office staff / Supervisors get a window wide enough
 * not to matter. The "days back" tests pass a real one (fix-days-back.test.ts).
 */
export const WIDE_FIX_DAYS = 100_000;

/** An Attendance user of one plant, as the session would describe them. */
export function atUser(tenantId: string, roles: RoleId[], name = roles.join("+"), userId = randomUUID(), fixDaysBack = WIDE_FIX_DAYS): AtUser {
  const now = Date.now();
  return toAtUser({ tenant_id: tenantId, user_id: userId, display_name: name, roles, enabled_modules: ["attendance_salary"], fix_days_back: fixDaysBack, login_at: now, checked_at: now });
}

/** A fresh plant: owner, owner who is also Plant staff, a worker, a store keeper (no Attendance rights), support. */
export function plant() {
  const tenantId = randomUUID();
  return {
    tenantId,
    owner: atUser(tenantId, ["tenant_admin"], "Sujata"),
    ownerWorker: atUser(tenantId, ["tenant_admin", "plant_staff"], "Ravi"),
    worker: atUser(tenantId, ["plant_staff"], "Ramu"),
    keeper: atUser(tenantId, ["store_keeper"], "Bindu"),
    support: supportUser(tenantId, randomUUID()),
  };
}

export async function asOwner<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values: unknown[] = []) {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
  await c.connect();
  try {
    return await c.query<T>(text, values);
  } finally {
    await c.end();
  }
}

/** Raw SQL as the app's own login (attendance_app) inside one plant - what the app itself is allowed to do. */
export async function asApp(tenantId: string, text: string) {
  return attendDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    return tx.execute(sql.raw(text));
  });
}

export async function dbError(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    const e = err as Error & { cause?: Error };
    return e.cause?.message ?? e.message;
  }
  throw new Error("Expected the database to refuse this, but it succeeded");
}

export async function refused(fn: () => unknown): Promise<{ status: number; message: string }> {
  try {
    await fn();
  } catch (err) {
    const e = err as Error & { status?: number };
    return { status: e.status ?? 0, message: e.message };
  }
  throw new Error("Expected this to be refused, but it succeeded");
}

/**
 * One plant's sample rows in every table, inserted as the app (so the grants are exercised too): settings with a
 * location and QR, a scanned IN by the worker, an owner-added OUT, a cancel of the scan, a support view, an audit row
 * and an outbox row; and one row in each salary table. Returns their ids.
 */
export async function seedPlant(tenantId: string) {
  const worker = randomUUID();
  const owner = randomUUID();
  const one = async (text: string) => ((await asApp(tenantId, text)).rows[0] as { id: string }).id;
  await asApp(tenantId, `insert into attendance_salary.plant_settings (tenant_id, lat, lng, radius_m, qr_key_hash, qr_made_at, updated_by, updated_by_name)
    values ('${tenantId}', 21.3470, 83.6270, 200, '${"a".repeat(64)}', now(), '${owner}', 'Sujata')`);
  const scan = await one(`insert into attendance_salary.punches (tenant_id, user_id, user_name, kind, at, source, distance_m, accuracy_m, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', 'in', now() - interval '9 hours', 'scan', 30, 12, '${worker}', 'Ramu') returning id`);
  const fix = await one(`insert into attendance_salary.punches (tenant_id, user_id, user_name, kind, at, source, reason, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', 'out', now() - interval '1 hour', 'owner', 'forgot to scan', '${owner}', 'Sujata') returning id`);
  const cancel = await one(`insert into attendance_salary.punch_cancels (tenant_id, punch_id, reason, created_by, created_by_name)
    values ('${tenantId}', '${scan}', 'scanned twice at the gate', '${owner}', 'Sujata') returning id`);
  await asApp(tenantId, `insert into attendance_salary.support_views (tenant_id, super_admin_id, super_admin_name, path) values ('${tenantId}', '${owner}', 'PlantOps support', '/')`);
  await asApp(tenantId, `insert into attendance_salary.audit_log (tenant_id, actor, action) values ('${tenantId}', 'user:${owner}', 'settings.location')`);
  const outbox = await one(`insert into attendance_salary.notification_outbox (tenant_id, input) values ('${tenantId}', '{}') returning id`);
  // salary: a setting, an advance and its correction, "Can see own salary", a paid month and its undo
  const setting = await one(`insert into attendance_salary.salary_settings (tenant_id, user_id, user_name, from_month, monthly_paise, shift_minutes, gets_overtime, ot_rate_paise, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', '2026-10-01', 1200000, 480, true, 6000, '${owner}', 'Sujata') returning id`);
  const advance = await one(`insert into attendance_salary.salary_advances (tenant_id, user_id, user_name, on_date, amount_paise, note, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', '2026-10-03', 200000, 'Cash', '${owner}', 'Sujata') returning id`);
  const correction = await one(`insert into attendance_salary.salary_advances (tenant_id, user_id, user_name, on_date, amount_paise, corrects_id, reason, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', '2026-10-03', -50000, '${advance}', 'typed twice', '${owner}', 'Sujata') returning id`);
  const visibility = await one(`insert into attendance_salary.salary_visibility (tenant_id, user_id, user_name, can_see, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', true, '${owner}', 'Sujata') returning id`);
  const payment = await one(`insert into attendance_salary.salary_payments (tenant_id, user_id, user_name, month, paid_on, paid_paise, remaining_paise, figures, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', '2026-09-01', '2026-09-30', 904000, 904000, '{"rules": 1}', '${owner}', 'Sujata') returning id`);
  const undo = await one(`insert into attendance_salary.salary_payment_undos (tenant_id, payment_id, reason, created_by, created_by_name)
    values ('${tenantId}', '${payment}', 'paid the wrong month', '${owner}', 'Sujata') returning id`);
  // claims (migration 0004): an expense with a bill photo, approved
  const claim = await one(`insert into attendance_salary.salary_claims (tenant_id, user_id, user_name, kind, on_date, amount_paise, note, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', 'expense', '2026-10-16', 45000, 'diesel for generator', '${worker}', 'Ramu') returning id`);
  const decision = await one(`insert into attendance_salary.salary_claim_decisions (tenant_id, claim_id, decision, created_by, created_by_name)
    values ('${tenantId}', '${claim}', 'approved', '${owner}', 'Sujata') returning id`);
  const file = await one(`insert into attendance_salary.salary_claim_files (tenant_id, claim_id, storage_key, content_type, size_bytes, sha256, created_by, created_by_name)
    values ('${tenantId}', '${claim}', 'tenant/${tenantId}/${randomUUID()}', 'image/jpeg', 1234, '${"a".repeat(64)}', '${worker}', 'Ramu') returning id`);
  // day marks (migration 0008): the owner marked a day OFF
  const dayMark = await one(`insert into attendance_salary.day_marks (tenant_id, user_id, user_name, day, mark, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', '2026-10-18', 'off', '${owner}', 'Sujata') returning id`);
  // a person's holiday list (migration 0012): Diwali, paid
  const holiday = await one(`insert into attendance_salary.person_holidays (tenant_id, user_id, user_name, day, action, name, paid, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', '2026-11-08', 'add', 'Diwali', true, '${owner}', 'Sujata') returning id`);
  // field day log (migration 0014): a meter photo, a start pointing to it, a visit, and the visit removed
  const fieldFile = await one(`insert into attendance_salary.field_event_files (tenant_id, user_id, storage_key, content_type, size_bytes, sha256, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'tenant/${tenantId}/${randomUUID()}', 'image/jpeg', 2345, '${"b".repeat(64)}', '${worker}', 'Ramu') returning id`);
  const fieldStart = await one(`insert into attendance_salary.field_events (tenant_id, user_id, user_name, on_date, kind, lat, lng, accuracy_m, km_tenths, photo_file_id, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', '2026-11-17', 'start', 20.874200, 86.493100, 12, 452105, '${fieldFile}', '${worker}', 'Ramu') returning id`);
  const fieldVisit = await one(`insert into attendance_salary.field_events (tenant_id, user_id, user_name, on_date, kind, lat, lng, accuracy_m, customer_name, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', '2026-11-17', 'visit', 21.056300, 86.502100, 8, 'Sai Stores', '${worker}', 'Ramu') returning id`);
  const fieldCancel = await one(`insert into attendance_salary.field_event_cancels (tenant_id, event_id, reason, created_by, created_by_name)
    values ('${tenantId}', '${fieldVisit}', 'wrong shop picked', '${worker}', 'Ramu') returning id`);
  // month plan (migration 0015): a planned leave
  const planDay = await one(`insert into attendance_salary.plan_days (tenant_id, user_id, user_name, day, kind, note, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', '2027-01-18', 'leave', 'sister''s wedding', '${owner}', 'Sujata') returning id`);
  // staff order (migration 0016): the owner's arrangement
  const staffOrder = await one(`insert into attendance_salary.staff_orders (tenant_id, user_ids, created_by, created_by_name)
    values ('${tenantId}', array['${worker}']::uuid[], '${owner}', 'Sujata') returning id`);
  // month plan shared with the worker (migration 0017)
  const planShare = await one(`insert into attendance_salary.plan_shares (tenant_id, user_id, user_name, shared, created_by, created_by_name)
    values ('${tenantId}', '${worker}', 'Ramu', true, '${owner}', 'Sujata') returning id`);
  return { planShare, staffOrder, planDay, worker, owner, scan, fix, cancel, outbox, setting, advance, correction, visibility, payment, undo, claim, decision, file, dayMark, holiday, fieldFile, fieldStart, fieldVisit, fieldCancel };
}

/** The tables in the attendance_salary schema (the guard tests compare against this list). */
export const TABLES = [
  "audit_log", "day_marks", "field_event_cancels", "field_event_files", "field_events", "notification_outbox", "person_holidays", "plan_days", "plan_shares", "plant_settings", "punch_cancels", "punches",
  "salary_advances", "salary_claim_decisions", "salary_claim_files", "salary_claims", "salary_payment_undos",
  "salary_payments", "salary_settings", "salary_visibility", "staff_orders", "support_views",
];
/** The salary tables (migration 0002): select and insert only for the app login. */
export const SALARY_TABLES = ["salary_advances", "salary_payment_undos", "salary_payments", "salary_settings", "salary_visibility"];

/**
 * Makes `user` the logged-in person for pages and API routes, the way the proxy and the kit's session cookie would
 * present them. Restore with the returned function (or vi.restoreAllMocks()).
 */
export function signInAs(user: AtUser) {
  const spy = vi.spyOn(kit, "currentSession");
  spy.mockResolvedValue(
    user.isSupport
      ? ({ kind: "support", support: { tenant_id: user.tenantId, super_admin_id: user.userId, read_only: true, expires_at: Date.now() + 60_000 } } as never)
      : ({ kind: "user", session: { tenant_id: user.tenantId, user_id: user.userId, display_name: user.name, roles: user.roles, enabled_modules: ["attendance_salary"], ...(user.fixDaysBack !== null ? { fix_days_back: user.fixDaysBack } : {}), login_at: Date.now(), checked_at: Date.now() } } as never),
  );
  return () => spy.mockRestore();
}

/** A JSON request to a route handler. */
export const jsonReq = (method: string, path: string, body?: unknown) =>
  new Request(`http://localhost:3006${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

/** Status, plain message and (for a refused mark) its code. */
export async function refusal(fn: () => unknown): Promise<{ status: number; message: string; code?: string }> {
  try {
    await fn();
  } catch (err) {
    const e = err as Error & { status?: number; code?: string };
    return { status: e.status ?? 0, message: e.message, code: e.code };
  }
  throw new Error("Expected this to be refused, but it succeeded");
}

/** All the text inside a server page's element tree (server components inside are not rendered). */
export function textOf(node: unknown): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  const props = (node as { props?: { children?: unknown } }).props;
  return props ? textOf(props.children) : "";
}

/** A point `metres` due north of `from` (along a meridian, so the haversine distance is exactly that). */
export const northOf = (from: { lat: number; lng: number }, metres: number) => ({ lat: from.lat + (metres / 6_371_000) * (180 / Math.PI), lng: from.lng });

/** The people list the platform would give for these users (AlertContact rows). */
export const contactsFor = (...users: AtUser[]) => users.map((u) => ({ user_id: u.userId, display_name: u.name, phone: null, email: null, roles: u.roles }));

/**
 * A mark for `u` at an India time ("2026-09-30 22:00"), written as the app login. `owner` = an owner-added mark with
 * that reason. Returns its id.
 */
export async function markAt(u: AtUser, kind: "in" | "out", when: string, opts: { owner?: string } = {}) {
  const t = `'${when}:00+05:30'`;
  const name = u.name.replace(/'/g, "''");
  const text = opts.owner
    ? `insert into attendance_salary.punches (tenant_id, user_id, user_name, kind, at, source, reason, created_by, created_by_name) values ('${u.tenantId}', '${u.userId}', '${name}', '${kind}', ${t}, 'owner', '${opts.owner}', gen_random_uuid(), 'Sujata') returning id`
    : `insert into attendance_salary.punches (tenant_id, user_id, user_name, kind, at, source, distance_m, accuracy_m, created_by, created_by_name) values ('${u.tenantId}', '${u.userId}', '${name}', '${kind}', ${t}, 'scan', 30, 10, '${u.userId}', '${name}') returning id`;
  return ((await asApp(u.tenantId, text)).rows[0] as { id: string }).id;
}

/** A moment given in India time: "2026-09-10 12:00". */
export const ist = (s: string) => new Date(`${s.replace(" ", "T")}:00+05:30`);
