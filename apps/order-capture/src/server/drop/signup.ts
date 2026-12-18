import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { NotificationInput } from "@plantops/types";
import { schema, withTenant, type OcTx } from "../db";
import { BUSINESS_TYPES, BUSINESS_WORD, businessTypeOf, type BusinessType } from "../schema";
import { kit } from "../kit";
import { audit } from "../audit";
import { requireAccess } from "../access";
import { badRequest, conflict, notFound } from "../http";
import type { OcUser } from "../session";
import { formatRef } from "@/lib/ref";
import { DropError, dropLimit } from "./api";
import type { AppSession } from "./session";
import type { DropApp } from "./config";
import { customerOfPhone } from "./shops";
import { endSessions } from "./manage";

/**
 * Bluemins Connect 0.9: new shops (owner 2026-12-18: "one login screen, we check new or existing internally";
 * "onboarding simplified"). A number that is no customer gets the same WhatsApp code; the right code makes it a Sales
 * customer at once ("New shop 98610 22222", place "Not given yet"), switched on as Standard with the main brand only,
 * and logs it in. The shop fills its Shop profile when it likes (every save kept in app_profiles; while staff haven't
 * called yet a save also fills the customer's name, place, type and landmark). Its orders wait for staff: Mark
 * delivered is refused until someone called and pressed "Accepted after call" (or "Not a real shop": switched off,
 * logged out, its pending orders cancelled).
 */
const { customers, appAccessChanges, appSignups, appSignupChecks, appProfiles, orders, orderEvents } = schema;

export const NO_PLACE = "Not given yet";
const spaced = (phone: string) => `${phone.slice(0, 5)} ${phone.slice(5)}`;

/** Inside the code check's transaction: the new customer, or null if the number became a customer meanwhile. */
export async function signupShop(tx: OcTx, app: DropApp, phone: string, codeId: string, now = new Date()) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('order_capture.signup'), hashtext(${phone}))`);
  if (await customerOfPhone(tx, app.tenantId, phone)) return null;
  const by = { id: codeId, name: `${app.name} sign-up` };
  const [c] = await tx
    .insert(customers)
    .values({ tenantId: app.tenantId, name: `New shop ${spaced(phone)}`, phoneTyped: phone, phone, place: NO_PLACE, createdBy: by.id, createdByName: by.name, createdAt: now })
    .onConflictDoNothing({ target: [customers.tenantId, customers.phone] })
    .returning();
  if (!c) return null;
  await tx.insert(appAccessChanges).values({ tenantId: app.tenantId, customerId: c.id, enabled: true, brands: [], tier: "standard", changedBy: by.id, changedByName: by.name });
  await tx.insert(appSignups).values({ tenantId: app.tenantId, customerId: c.id, createdAt: now });
  // in Recent changes like any new customer, by "<app> sign-up"
  await tx.insert(schema.auditLog).values({ tenantId: app.tenantId, actor: `drop-app:${c.id}`, action: "customer.add", target: c.id, details: { by: by.name, name: c.name, place: c.place, phone: c.phone, from_app: true } });
  return { customer: c };
}

/** Owners + ticked people: "New shop … in <app>: call them". Never the phone in the text (it is in the customer). */
export function signupNotification(app: DropApp, c: { id: string }): NotificationInput {
  return {
    kind: "order_capture.app_signup",
    title: `New shop signed up in ${app.name}`.slice(0, 80),
    body: "A number that wasn't a customer logged in. Call them before their first delivery.",
    link: `/customers/${c.id}`,
    dedupe_key: `app_signup:${c.id}`,
  };
}
export const notifySignup = (app: DropApp, c: { id: string }) => kit.notify(app.tenantId, signupNotification(app, c));

// ---------- the Shop profile (app) ----------
const text = (max: number, min = 2) => z.string().trim().min(min).max(max);
export const ProfileInput = z
  .object({
    business_type: z.enum(BUSINESS_TYPES),
    shop_name: text(60),
    contact_name: text(60),
    place: text(60),
    landmark: text(120).optional(),
  })
  .strict();

export { BUSINESS_WORD };

/** type_locked: Sales already holds the shop's kind of business, so the app can't change it (schemes go by it; staff
 *  change it in Sales). Owner 2026-12-18: a shop sees its type's scheme only once it has told us its type. */
export type AppProfile = { business_type: BusinessType | null; type_locked: boolean; shop_name: string; contact_name: string; place: string; landmark: string; saved: boolean };

/** What the profile screen shows: the last save, else what Sales holds (a new shop's placeholder names left empty). */
export async function appProfile(s: AppSession): Promise<AppProfile> {
  const t = s.app.tenantId;
  return withTenant(t, async (tx) => {
    const [p] = await tx.select().from(appProfiles).where(and(eq(appProfiles.tenantId, t), eq(appProfiles.customerId, s.customerId))).orderBy(desc(appProfiles.createdAt), desc(appProfiles.id)).limit(1);
    const [c] = await tx.select().from(customers).where(and(eq(customers.tenantId, t), eq(customers.id, s.customerId)));
    const salesType = businessTypeOf(c?.customerType);
    const unchecked = (await uncheckedSignups(tx, t, [s.customerId])).size > 0;
    const type_locked = !!salesType && !unchecked;
    if (p) return { business_type: salesType ?? p.businessType, type_locked, shop_name: p.shopName, contact_name: p.contactName, place: p.place, landmark: p.landmark ?? "", saved: true };
    const isNew = !!(await tx.select({ id: appSignups.id }).from(appSignups).where(and(eq(appSignups.tenantId, t), eq(appSignups.customerId, s.customerId))))[0];
    return { business_type: salesType, type_locked, shop_name: isNew ? "" : (c?.name ?? ""), contact_name: "", place: !c || c.place === NO_PLACE ? "" : c.place, landmark: c?.deliveryLandmark ?? "", saved: false };
  });
}

/** Save the profile (kept; never replaces a row). Fills the customer only while a new shop's call is still to make. */
export async function saveProfile(s: AppSession, input: z.infer<typeof ProfileInput>, now = new Date()) {
  const t = s.app.tenantId;
  dropLimit(`drop-profile:${t}:${s.customerId}`, 20, 24 * 60 * 60_000);
  const landmark = input.landmark || null;
  return withTenant(t, async (tx) => {
    await tx.insert(appProfiles).values({ tenantId: t, customerId: s.customerId, sessionId: s.sessionId, businessType: input.business_type, shopName: input.shop_name, contactName: input.contact_name, place: input.place, landmark, createdAt: now });
    const filled = (await uncheckedSignups(tx, t, [s.customerId])).size > 0;
    const [c] = await tx.select({ type: customers.customerType }).from(customers).where(and(eq(customers.tenantId, t), eq(customers.id, s.customerId)));
    if (filled)
      await tx
        .update(customers)
        .set({ name: input.shop_name, place: input.place, customerType: input.business_type, deliveryLandmark: landmark && landmark.length >= 2 ? landmark : null, updatedAt: now })
        .where(and(eq(customers.tenantId, t), eq(customers.id, s.customerId)));
    // an existing shop's kind of business fills Sales' type only while Sales has none (the scheme goes by it)
    else if (!businessTypeOf(c?.type))
      await tx.update(customers).set({ customerType: input.business_type, updatedAt: now }).where(and(eq(customers.tenantId, t), eq(customers.id, s.customerId)));
    await tx.insert(schema.auditLog).values({ tenantId: t, actor: `drop-app:${s.customerId}`, action: "customer.app_profile", target: s.customerId, details: { by: s.app.name, name: input.shop_name, place: input.place, business: BUSINESS_WORD[input.business_type], contact: input.contact_name, filled } });
    return { ok: true as const };
  });
}

export const TypeInput = z.object({ business_type: z.enum(BUSINESS_TYPES) }).strict();

/** Home's one-tap "what kind of business are you?" (to see the offers). Only while Sales holds no business type. */
export async function saveType(s: AppSession, type: BusinessType, now = new Date()) {
  const t = s.app.tenantId;
  dropLimit(`drop-type:${t}:${s.customerId}`, 10, 24 * 60 * 60_000);
  return withTenant(t, async (tx) => {
    const [c] = await tx.select({ type: customers.customerType }).from(customers).where(and(eq(customers.tenantId, t), eq(customers.id, s.customerId)));
    if (businessTypeOf(c?.type)) throw new DropError(409, "type_set", "Your kind of business is already saved. To change it, please call us.");
    await tx.update(customers).set({ customerType: type, updatedAt: now }).where(and(eq(customers.tenantId, t), eq(customers.id, s.customerId)));
    await tx.insert(schema.auditLog).values({ tenantId: t, actor: `drop-app:${s.customerId}`, action: "customer.app_type", target: s.customerId, details: { by: s.app.name, business: BUSINESS_WORD[type] } });
    return { ok: true as const };
  });
}

// ---------- staff side ----------

export interface SignupView {
  /** signed up in the app (null = an existing customer) */
  at: string | null;
  profile: null | { business: string; shop_name: string; contact_name: string; place: string; landmark: string | null; at: string };
  check: null | { kind: "accepted" | "rejected"; reason: string | null; by: string; at: string };
}

/** Customers signed up in the app whose call is still to make (for tags and the hold). */
export async function uncheckedSignups(tx: OcTx, tenantId: string, customerIds?: string[]): Promise<Set<string>> {
  if (customerIds && !customerIds.length) return new Set();
  const rows = await tx
    .select({ id: appSignups.customerId })
    .from(appSignups)
    .leftJoin(appSignupChecks, and(eq(appSignupChecks.tenantId, appSignups.tenantId), eq(appSignupChecks.customerId, appSignups.customerId)))
    .where(and(eq(appSignups.tenantId, tenantId), isNull(appSignupChecks.id), ...(customerIds ? [inArray(appSignups.customerId, customerIds)] : [])));
  return new Set(rows.map((r) => r.id));
}

/** For the customer page: sign-up, the shop's latest profile, staff's check. Null when neither exists. */
export async function signupOf(tx: OcTx, tenantId: string, customerId: string): Promise<SignupView | null> {
  const [s] = await tx.select().from(appSignups).where(and(eq(appSignups.tenantId, tenantId), eq(appSignups.customerId, customerId)));
  const [p] = await tx.select().from(appProfiles).where(and(eq(appProfiles.tenantId, tenantId), eq(appProfiles.customerId, customerId))).orderBy(desc(appProfiles.createdAt), desc(appProfiles.id)).limit(1);
  if (!s && !p) return null;
  const [k] = s ? await tx.select().from(appSignupChecks).where(and(eq(appSignupChecks.tenantId, tenantId), eq(appSignupChecks.customerId, customerId))) : [];
  return {
    at: s ? s.createdAt.toISOString() : null,
    profile: p ? { business: BUSINESS_WORD[p.businessType], shop_name: p.shopName, contact_name: p.contactName, place: p.place, landmark: p.landmark, at: p.createdAt.toISOString() } : null,
    check: k ? { kind: k.kind, reason: k.reason, by: k.byName, at: k.createdAt.toISOString() } : null,
  };
}

export const signupView = (user: OcUser, customerId: string) => withTenant(user.tenantId, (tx) => signupOf(tx, user.tenantId, customerId));

/** Mark delivered is refused while the shop's sign-up call isn't done. */
export async function requireChecked(tx: OcTx, tenantId: string, customerId: string) {
  if ((await uncheckedSignups(tx, tenantId, [customerId])).size)
    throw conflict("This is a new shop from the customer app. Call them first and press “Accepted after call” on the order.");
}

export const CheckInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("accepted") }).strict(),
  z.object({ kind: z.literal("rejected"), reason: z.string().trim().min(3).max(200) }).strict(),
]);

/**
 * "Accepted after call" lifts the hold. "Not a real shop": the customer is switched off, the app switched off and
 * logged out, its pending orders cancelled with the reason. Decided once.
 */
export async function checkSignup(user: OcUser, customerId: string, input: z.infer<typeof CheckInput>) {
  requireAccess(user, "signup_check");
  return withTenant(user.tenantId, async (tx) => {
    const [c] = await tx.select().from(customers).where(and(eq(customers.tenantId, user.tenantId), eq(customers.id, customerId))).for("update");
    if (!c) throw notFound("Customer not found");
    const [s] = await tx.select().from(appSignups).where(and(eq(appSignups.tenantId, user.tenantId), eq(appSignups.customerId, customerId)));
    if (!s) throw badRequest("This customer didn't sign up in the customer app.");
    const [done] = await tx.select().from(appSignupChecks).where(and(eq(appSignupChecks.tenantId, user.tenantId), eq(appSignupChecks.customerId, customerId)));
    if (done) throw conflict(`Already ${done.kind === "accepted" ? "accepted" : "turned down"} by ${done.byName}. Please reload.`);
    const reason = input.kind === "rejected" ? input.reason : null;
    await tx.insert(appSignupChecks).values({ tenantId: user.tenantId, customerId, kind: input.kind, reason, byUser: user.userId, byName: user.name });
    const cancelled: string[] = [];
    if (input.kind === "rejected") {
      await tx.update(customers).set({ active: false, updatedAt: new Date() }).where(and(eq(customers.tenantId, user.tenantId), eq(customers.id, customerId)));
      await tx.insert(appAccessChanges).values({ tenantId: user.tenantId, customerId, enabled: false, brands: [], tier: "standard", changedBy: user.userId, changedByName: user.name });
      await endSessions(tx, user.tenantId, customerId, "switched_off");
      const pending = await tx
        .select({ id: orders.id, refNo: orders.refNo, version: orders.version })
        .from(orders)
        .where(and(eq(orders.tenantId, user.tenantId), eq(orders.customerId, customerId), eq(orders.status, "pending")))
        .for("update");
      const now = new Date();
      for (const o of pending) {
        await tx.update(orders).set({ status: "cancelled", statusChangedAt: now }).where(and(eq(orders.tenantId, user.tenantId), eq(orders.id, o.id)));
        await tx.insert(orderEvents).values({ tenantId: user.tenantId, orderId: o.id, kind: "cancelled", version: o.version, text: `Not a real shop: ${reason}`, createdBy: user.userId, createdByName: user.name });
        cancelled.push(formatRef(o.refNo));
      }
    }
    await audit(tx, user, input.kind === "accepted" ? "signup.accept" : "signup.reject", customerId, { name: c.name, place: c.place, reason, cancelled });
    return { kind: input.kind, cancelled };
  });
}
