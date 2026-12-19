import { randomUUID } from "node:crypto";
import pg from "pg";
import { sql } from "drizzle-orm";
import { vi } from "vitest";
import type { RoleId } from "@plantops/types";
import { orderDb } from "@/server/db";
import { kit } from "@/server/kit";
import { supportUser, toOcUser, type OcUser } from "@/server/session";

/** An Order Capture user of one plant, as the session would describe them. */
export function ocUser(tenantId: string, roles: RoleId[], name = roles.join("+"), userId = randomUUID()): OcUser {
  const now = Date.now();
  return toOcUser({ tenant_id: tenantId, user_id: userId, display_name: name, roles, enabled_modules: ["order_capture"], login_at: now, checked_at: now });
}

/** A fresh plant: owner, Order desk, plant staff and a store keeper (no Order Capture rights), PlantOps support. */
export function plant() {
  const tenantId = randomUUID();
  return {
    tenantId,
    owner: ocUser(tenantId, ["tenant_admin"], "Sujata"),
    desk: ocUser(tenantId, ["order_desk"], "Atharv"),
    staff: ocUser(tenantId, ["plant_staff"], "Kedar"),
    keeper: ocUser(tenantId, ["store_keeper"], "Bindu"),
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

/** Raw SQL as the app's own login (order_app) inside one plant - what the app itself is allowed to do. */
export async function asApp(tenantId: string, text: string) {
  return orderDb().transaction(async (tx) => {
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
 * One plant's sample rows in every table, inserted as the app (so the grants are exercised too): a product rate, a
 * customer, an order O-0001 (500ml 1 box @ 90 + 1ltr 3 box @ 140 = 510), its lines and "created" event, a support
 * view, an audit row, an outbox row and a pending WhatsApp thank-you. Returns their ids.
 */
export async function seedPlant(tenantId: string, refNo = 1, phone = "9876543210") {
  const who = randomUUID();
  const [sku500, sku1l] = [randomUUID(), randomUUID()];
  const one = async (text: string) => ((await asApp(tenantId, text)).rows[0] as { id: string }).id;
  const rate = await one(`insert into order_capture.product_rates (tenant_id, sku_id, unit, default_rate, updated_by) values ('${tenantId}', '${sku500}', 'box', 90, '${who}') returning id`);
  const customer = await one(`insert into order_capture.customers (tenant_id, name, phone_typed, phone, place, created_by, created_by_name)
    values ('${tenantId}', 'Sri ram hotel', '+91 ${phone}', '${phone}', 'bijepur', '${who}', 'Atharv') returning id`);
  const order = await one(`insert into order_capture.orders (tenant_id, ref_no, request_key, customer_id, customer_name, customer_phone, customer_place, total, entered_by, entered_by_name)
    values ('${tenantId}', ${refNo}, 'key-${randomUUID()}', '${customer}', 'Sri ram hotel', '${phone}', 'bijepur', 510, '${who}', 'Atharv') returning id`);
  const line = await one(`insert into order_capture.order_lines (tenant_id, order_id, version, line_no, sku_id, product_name, unit, quantity, rate, line_total)
    values ('${tenantId}', '${order}', 1, 1, '${sku500}', '500ml', 'box', 1, 90, 90) returning id`);
  await asApp(tenantId, `insert into order_capture.order_lines (tenant_id, order_id, version, line_no, sku_id, product_name, unit, quantity, rate, line_total)
    values ('${tenantId}', '${order}', 1, 2, '${sku1l}', '1ltr', 'box', 3, 140, 420)`);
  const event = await one(`insert into order_capture.order_events (tenant_id, order_id, kind, version, created_by, created_by_name) values ('${tenantId}', '${order}', 'created', 1, '${who}', 'Atharv') returning id`);
  await asApp(tenantId, `insert into order_capture.support_views (tenant_id, super_admin_id, super_admin_name, path) values ('${tenantId}', '${who}', 'PlantOps support', '/')`);
  await asApp(tenantId, `insert into order_capture.audit_log (tenant_id, actor, action) values ('${tenantId}', 'user:${who}', 'rate.set')`);
  const outbox = await one(`insert into order_capture.notification_outbox (tenant_id, input) values ('${tenantId}', '{}') returning id`);
  const message = await one(`insert into order_capture.customer_messages (tenant_id, order_id, kind, to_phone, requested_by, requested_by_name)
    values ('${tenantId}', '${order}', 'delivery_thanks', '${phone}', '${who}', 'Atharv') returning id`);
  const consent = await one(`insert into order_capture.customer_consents (tenant_id, customer_id, scope, status, wording, source, created_by, created_by_name)
    values ('${tenantId}', '${customer}', 'reorder_reminder', 'granted', 'optin-v1', 'staff_phone', '${who}', 'Atharv') returning id`);
  await asApp(tenantId, `insert into order_capture.reminder_groups (tenant_id, customer_id, grp) values ('${tenantId}', '${customer}', 'remind')`);
  // phone calls (0007): a ring, its missed mark, an Attended, a "Not an order number"
  const ring = await one(`insert into order_capture.call_events (tenant_id, key_id, phone, event) values ('${tenantId}', '${who}', '9000000009', 'incoming') returning id`);
  await asApp(tenantId, `insert into order_capture.call_events (tenant_id, key_id, phone, event, ring_id) values ('${tenantId}', '${who}', '9000000009', 'missed', '${ring}')`);
  const attended = await one(`insert into order_capture.call_attended (tenant_id, phone, upto, outcome, customer_id, attended_by, attended_by_name)
    values ('${tenantId}', '9000000009', now(), 'known', '${customer}', '${who}', 'Raju') returning id`);
  const ignored = await one(`insert into order_capture.ignored_number_changes (tenant_id, phone, action, label, changed_by, changed_by_name)
    values ('${tenantId}', '9111111111', 'add', 'Brother', '${who}', 'Sujata') returning id`);
  // WhatsApp leads (0035): a lead and a note on it
  const lead = await one(`insert into order_capture.whatsapp_leads (tenant_id, ref_no, key_id, lead_key, phone, name, address, lines, reason, chatted_at)
    values ('${tenantId}', ${refNo}, '${who}', 'ORD-20261209-0001', '9000000008', 'Manish', 'Bijepur', '[{"code":"PV_BM_1","label":"1L Box (12 pcs)","quantity":4}]', 'new_number', now()) returning id`);
  await asApp(tenantId, `insert into order_capture.lead_events (tenant_id, lead_id, kind, text, by_user, by_name) values ('${tenantId}', '${lead}', 'note', 'called, no answer', '${who}', 'Bindu')`);
  // sales ledger (0008): an import, a Zoho contact, a Zoho bill + line, a PlantOps bill, a payment, its allocation, an adjustment
  const imp = await one(`insert into order_capture.zoho_imports (tenant_id, imported_by, imported_by_name) values ('${tenantId}', '${who}', 'Sujata') returning id`);
  const contact = await one(`insert into order_capture.zoho_contacts (tenant_id, zoho_contact_id, name, mobile_typed, mobile, customer_id, import_id)
    values ('${tenantId}', 'zc-${randomUUID()}', 'Sri ram hotel', '+91 ${phone}', '${phone}', '${customer}', '${imp}') returning id`);
  const zohoBill = await one(`insert into order_capture.bills (tenant_id, source, number, zoho_invoice_id, bill_date, due_date, zoho_contact_id, customer_name, sub_total, total, import_id, created_by, created_by_name)
    values ('${tenantId}', 'zoho', 'INV-000001', 'zi-1', '2026-10-01', '2026-10-01', '${contact}', 'Sri ram hotel', 500, 500, '${imp}', '${who}', 'Sujata') returning id`);
  const billLine = await one(`insert into order_capture.bill_lines (tenant_id, bill_id, line_no, sku_code, item_name, quantity, rate, line_total)
    values ('${tenantId}', '${zohoBill}', 1, 'PV_BM_500', '500ml Water Bottle', 5, 100, 500) returning id`);
  const bill = await one(`insert into order_capture.bills (tenant_id, source, number, ref_no, bill_date, customer_id, customer_name, order_id, sub_total, total, created_by, created_by_name)
    values ('${tenantId}', 'plantops', 'B-0001', 1, '2026-11-06', '${customer}', 'Sri ram hotel', '${order}', 510, 510, '${who}', 'Sujata') returning id`);
  const payment = await one(`insert into order_capture.payments (tenant_id, source, number, ref_no, payment_date, customer_id, customer_name, mode, amount, created_by, created_by_name)
    values ('${tenantId}', 'plantops', 'P-0001', 1, '2026-11-06', '${customer}', 'Sri ram hotel', 'cash', 300, '${who}', 'Sujata') returning id`);
  const allocation = await one(`insert into order_capture.payment_allocations (tenant_id, payment_id, bill_id, amount, allocated_on, created_by, created_by_name)
    values ('${tenantId}', '${payment}', '${zohoBill}', 300, '2026-11-06', '${who}', 'Sujata') returning id`);
  const adjustment = await one(`insert into order_capture.bill_adjustments (tenant_id, bill_id, kind, amount, reason, adjusted_on, import_id, created_by, created_by_name)
    values ('${tenantId}', '${zohoBill}', 'zoho_closed', 200, 'Closed in Zoho', '2026-11-05', '${imp}', '${who}', 'Sujata') returning id`);
  await asApp(tenantId, `insert into order_capture.bill_settings (tenant_id, updated_by, updated_by_name) values ('${tenantId}', '${who}', 'Sujata') on conflict do nothing`);
  // Edit bill details (0032)
  await asApp(tenantId, `insert into order_capture.bill_edits (tenant_id, bill_id, changes, reason, created_by, created_by_name)
    values ('${tenantId}', '${zohoBill}', '{"vehicle": {"from": null, "to": "Mini"}}', 'went by mini', '${who}', 'Sujata')`);
  // Promise to pay (0028)
  await asApp(tenantId, `insert into order_capture.payment_promises (tenant_id, customer_id, promised_on, created_by, created_by_name) values ('${tenantId}', '${customer}', '2026-11-30', '${who}', 'Sujata')`);
  // morning report (0029): one report + one Useful tap
  const morning = await one(`insert into order_capture.morning_reports (tenant_id, report_date, actions, facts, summary, prepared_by) values ('${tenantId}', '2026-11-29', '[]', '{}', 'Nothing urgent today', '{"by":"rules"}') returning id`);
  await asApp(tenantId, `insert into order_capture.morning_report_marks (tenant_id, report_id, action_no, mark, user_id, user_name) values ('${tenantId}', '${morning}', 1, 'useful', '${who}', 'Sujata')`);
  // customer page Part 2 (0010): a comment, a contact person, a shop location
  const comment = await one(`insert into order_capture.customer_comments (tenant_id, customer_id, body, by_user, by_name) values ('${tenantId}', '${customer}', 'Pays on Saturdays', '${who}', 'Sujata') returning id`);
  const person = await one(`insert into order_capture.customer_persons (tenant_id, customer_id, name, phone, role, by_user, by_name) values ('${tenantId}', '${customer}', 'Ramesh', '7008011223', 'shop boy', '${who}', 'Sujata') returning id`);
  const location = await one(`insert into order_capture.customer_locations (tenant_id, customer_id, kind, lat, lng, accuracy_m, source, by_user, by_name)
    values ('${tenantId}', '${customer}', 'set', 21.0234, 83.7841, 18, 'phone', '${who}', 'Raju') returning id`);
  // the place list (0033)
  const place = await one(`insert into order_capture.places (tenant_id, name, added_by, added_by_name) values ('${tenantId}', 'Barpali', '${who}', 'Sujata') returning id`);
  // brands the customer buys (0024)
  await asApp(tenantId, `insert into order_capture.customer_brand_changes (tenant_id, customer_id, brands, changed_by, changed_by_name) values ('${tenantId}', '${customer}', '{Bluemins}', '${who}', 'Sujata')`);
  // Drop (0012): switched on, one extra phone, a login code and a session
  await asApp(tenantId, `insert into order_capture.app_access_changes (tenant_id, customer_id, enabled, changed_by, changed_by_name) values ('${tenantId}', '${customer}', true, '${who}', 'Sujata')`);
  await asApp(tenantId, `insert into order_capture.app_phone_changes (tenant_id, customer_id, phone, action, changed_by, changed_by_name) values ('${tenantId}', '${customer}', '7008099887', 'add', '${who}', 'Sujata')`);
  await asApp(tenantId, `insert into order_capture.app_login_codes (tenant_id, customer_id, phone, code_hmac, expires_at) values ('${tenantId}', '${customer}', '${phone}', repeat('a', 64), now() + interval '10 minutes')`);
  const session = await one(`insert into order_capture.app_sessions (tenant_id, customer_id, phone, token_sha256, expires_at) values ('${tenantId}', '${customer}', '${phone}', encode(sha256(gen_random_uuid()::text::bytea), 'hex'), now() + interval '90 days') returning id`);
  const device = await one(`insert into order_capture.app_devices (tenant_id, session_id, fcm_token) values ('${tenantId}', '${session}', 'fcm-' || encode(sha256(gen_random_uuid()::text::bytea), 'hex')) returning id`);
  const push = await one(`insert into order_capture.app_push_outbox (tenant_id, device_id, kind, dedupe_key, title, body, tab) values ('${tenantId}', '${device}', 'order_received', 'order:${order}:received', 'Order received', '1L × 20 box', 'home') returning id`);
  // Connect 0.8 + 0.9 (0039): a damaged-box request with a photo, replaced on the order; a scheme; a sign-up, its profile and check
  const ret = await one(`insert into order_capture.return_requests (tenant_id, ref_no, customer_id, order_id, sku_id, product_name, unit, boxes, reason, session_id)
    values ('${tenantId}', ${refNo}, '${customer}', '${order}', '${sku1l}', '1L', 'box', 1, 'leaking', '${session}') returning id`);
  await asApp(tenantId, `insert into order_capture.return_request_files (tenant_id, request_id, storage_key, content_type, size_bytes, sha256) values ('${tenantId}', '${ret}', 'rk/${randomUUID()}', 'image/jpeg', 100, repeat('b', 64))`);
  await asApp(tenantId, `insert into order_capture.return_decisions (tenant_id, request_id, kind, boxes, by_user, by_name) values ('${tenantId}', '${ret}', 'replace', 1, '${who}', 'Sujata')`);
  await asApp(tenantId, `insert into order_capture.return_replacements (tenant_id, request_id, order_id, version) values ('${tenantId}', '${ret}', '${order}', 1)`);
  await asApp(tenantId, `insert into order_capture.schemes (tenant_id, sku_id, every_qty, free_qty, starts_on, ends_on, customer_types, created_by, created_by_name) values ('${tenantId}', '${sku1l}', 12, 1, '2026-12-01', '2026-12-31', array['shop'], '${who}', 'Sujata')`);
  await asApp(tenantId, `insert into order_capture.app_signups (tenant_id, customer_id) values ('${tenantId}', '${customer}')`);
  await asApp(tenantId, `insert into order_capture.app_profiles (tenant_id, customer_id, session_id, business_type, shop_name, contact_name, place) values ('${tenantId}', '${customer}', '${session}', 'hotel', 'Hotel Sai', 'Ramesh', 'Barpali')`);
  await asApp(tenantId, `insert into order_capture.app_signup_checks (tenant_id, customer_id, kind, by_user, by_name) values ('${tenantId}', '${customer}', 'accepted', '${who}', 'Sujata')`);
  // Drop points (0013): a settings row and a free box asked, on the order
  await asApp(tenantId, `insert into order_capture.points_settings (tenant_id, effective_from, start_date, rewards, changed_by, changed_by_name)
    values ('${tenantId}', '2026-11-01', '2026-11-01', '[{"sku_id": "${sku1l}", "label": "1ltr", "points": 800}]', '${who}', 'Sujata')`);
  const redemption = await one(`insert into order_capture.points_redemptions (tenant_id, customer_id, sku_id, label, points, year_end, asked_by_phone, request_key, order_id, added_by, added_by_name, added_at)
    values ('${tenantId}', '${customer}', '${sku1l}', '1ltr', 800, '2028-01-31', '${phone}', 'rk-${randomUUID()}', '${order}', '${who}', 'Atharv', now()) returning id`);
  await asApp(tenantId, `insert into order_capture.poll_auto_changes (tenant_id, kind, changed_by, changed_by_name) values ('${tenantId}', 'on', '${who}', 'Sujata')`);
  // Drop polls (0014): a poll and the customer's answer
  const poll = await one(`insert into order_capture.polls (tenant_id, question, choices, brands, opens_at, closes_at, created_by, created_by_name)
    values ('${tenantId}', 'Which size sells most?', '{1L,500ml}', '{Bluemins}', now() - interval '1 day', now() + interval '6 days', '${who}', 'Sujata') returning id`);
  const answer = await one(`insert into order_capture.poll_answers (tenant_id, poll_id, customer_id, phone, choice, points, points_reason)
    values ('${tenantId}', '${poll}', '${customer}', '${phone}', 0, 10, 'counted') returning id`);
  // purchases (0016): an import, a vendor, an item, a purchase bill + line, a payment made and what it paid
  const pimp = await one(`insert into order_capture.purchase_imports (tenant_id, imported_by, imported_by_name) values ('${tenantId}', '${who}', 'Sujata') returning id`);
  const vendor = await one(`insert into order_capture.vendors (tenant_id, name, gstin, state, zoho_contact_id, import_id, created_by, created_by_name)
    values ('${tenantId}', 'Balaji Sales Sambalpur', '21AFFPJ6952A1ZY', '21', 'zv-${randomUUID()}', '${pimp}', '${who}', 'Sujata') returning id`);
  const pitem = await one(`insert into order_capture.purchase_items (tenant_id, name, unit, created_by, created_by_name) values ('${tenantId}', 'Preform 18.5 g', 'kg', '${who}', 'Sujata') returning id`);
  const pbill = await one(`insert into order_capture.purchase_bills (tenant_id, source, number, ref_no, vendor_id, vendor_name, bill_date, sub_total, cgst, sgst, tax_total, total, created_by, created_by_name)
    values ('${tenantId}', 'plantops', 'PB-0001', 1, '${vendor}', 'Balaji Sales Sambalpur', '2026-11-01', 1000, 90, 90, 180, 1180, '${who}', 'Sujata') returning id`);
  const pline = await one(`insert into order_capture.purchase_bill_lines (tenant_id, bill_id, line_no, item_id, item_name, quantity, unit, rate, tax_percent, tax_amount, line_total)
    values ('${tenantId}', '${pbill}', 1, '${pitem}', 'Preform 18.5 g', 10, 'kg', 100, 18, 180, 1000) returning id`);
  const pfile = await one(`insert into order_capture.purchase_bill_files (tenant_id, bill_id, storage_key, file_name, content_type, size_bytes, sha256, created_by, created_by_name)
    values ('${tenantId}', '${pbill}', 'tenant/${tenantId}/${randomUUID()}', 'bill.pdf', 'application/pdf', 100, '${"a".repeat(64)}', '${who}', 'Sujata') returning id`);
  const vpay = await one(`insert into order_capture.vendor_payments (tenant_id, source, number, ref_no, vendor_id, vendor_name, payment_date, mode, paid_from, amount, created_by, created_by_name)
    values ('${tenantId}', 'plantops', 'PM-0001', 1, '${vendor}', 'Balaji Sales Sambalpur', '2026-11-02', 'cash', 'Petty Cash', 500, '${who}', 'Sujata') returning id`);
  const valloc = await one(`insert into order_capture.vendor_payment_allocations (tenant_id, payment_id, bill_id, amount, allocated_on, created_by, created_by_name)
    values ('${tenantId}', '${vpay}', '${pbill}', 500, '2026-11-02', '${who}', 'Sujata') returning id`);
  // cash book (0017): an expense type, a vehicle, an expense and the opening close
  const ecat = await one(`insert into order_capture.expense_categories (tenant_id, name, created_by, created_by_name) values ('${tenantId}', 'Diesel', '${who}', 'Sujata') returning id`);
  const van = await one(`insert into order_capture.cash_vehicles (tenant_id, name, created_by, created_by_name) values ('${tenantId}', 'Mini', '${who}', 'Sujata') returning id`);
  const centry = await one(`insert into order_capture.cash_entries (tenant_id, ref_no, cash_date, work_date, kind, direction, amount, category_id, vehicle_id, created_by, created_by_name)
    values ('${tenantId}', 1, '2026-11-09', '2026-11-09', 'expense', 'out', 2000, '${ecat}', '${van}', '${who}', 'Anmol') returning id`);
  const cclose = await one(`insert into order_capture.cash_closes (tenant_id, cash_date, version, opening, counted, expected, difference, created_by, created_by_name)
    values ('${tenantId}', '2026-11-07', 1, true, 14435, 14435, 0, '${who}', 'Sujata') returning id`);
  // 20 L customers and collections (0018): an import, a 20 L mark with its opening bill, a collection entry, a line, its post
  const jimp = await one(`insert into order_capture.jar_imports (tenant_id, file_name, total_due, imported_by, imported_by_name) values ('${tenantId}', 'report.xlsx', 360, '${who}', 'Sujata') returning id`);
  const obill = await one(`insert into order_capture.bills (tenant_id, source, number, bill_date, customer_id, customer_name, sub_total, total, created_by, created_by_name)
    values ('${tenantId}', 'opening', 'OB20-3324', '2026-11-11', '${customer}', 'Sri ram hotel', 360, 360, '${who}', 'Sujata') returning id`);
  const jar = await one(`insert into order_capture.jar_customers (tenant_id, customer_id, source_ref, source_name, group_name, opening_bill_id, opening_due, import_id, created_by, created_by_name)
    values ('${tenantId}', '${customer}', '3324', 'Sri ram hotel Bijepur', 'Bijepur Area', '${obill}', 360, '${jimp}', '${who}', 'Sujata') returning id`);
  const coll = await one(`insert into order_capture.cash_entries (tenant_id, ref_no, cash_date, work_date, kind, direction, amount, created_by, created_by_name)
    values ('${tenantId}', 2, '2026-11-09', '2026-11-09', 'collection', 'in', 50, '${who}', 'Anmol') returning id`);
  const cline = await one(`insert into order_capture.collection_lines (tenant_id, batch_id, line_no, cash_entry_id, customer_id, amount, mode, work_date, created_by, created_by_name)
    values ('${tenantId}', gen_random_uuid(), 1, '${coll}', '${customer}', 50, 'cash', '2026-11-09', '${who}', 'Anmol') returning id`);
  const cpost = await one(`insert into order_capture.collection_posts (tenant_id, line_id, outcome, reason, created_by, created_by_name)
    values ('${tenantId}', '${cline}', 'turned_down', 'test row', '${who}', 'Sujata') returning id`);
  // van reports (0019): a van cash entry, its report, a product line, a "not paid" line and its post
  const ventry = await one(`insert into order_capture.cash_entries (tenant_id, ref_no, cash_date, work_date, kind, direction, amount, vehicle_id, created_by, created_by_name)
    values ('${tenantId}', 3, '2026-11-09', '2026-11-09', 'van', 'in', 1150, '${van}', '${who}', 'bindu') returning id`);
  const vrep = await one(`insert into order_capture.van_reports (tenant_id, cash_entry_id, vehicle_id, work_date, person_name, sales, not_paid, collected_cash, online, expected, handed_in, difference, created_by, created_by_name)
    values ('${tenantId}', '${ventry}', '${van}', '2026-11-09', 'Jay Lal', 12450, 3300, 500, 8500, 1150, 1150, 0, '${who}', 'bindu') returning id`);
  const vline = await one(`insert into order_capture.van_report_lines (tenant_id, report_id, line_no, sku_id, product_name, brand, unit, quantity, rate, amount)
    values ('${tenantId}', '${vrep}', 1, '${sku1l}', 'Bluemins 1L', 'Bluemins', 'box', 83, 150, 12450) returning id`);
  const vcredit = await one(`insert into order_capture.van_credit_lines (tenant_id, report_id, line_no, customer_id, amount) values ('${tenantId}', '${vrep}', 1, '${customer}', 800) returning id`);
  const vpost = await one(`insert into order_capture.van_credit_posts (tenant_id, credit_line_id, outcome, reason, created_by, created_by_name)
    values ('${tenantId}', '${vcredit}', 'turned_down', 'test row', '${who}', 'Sujata') returning id`);
  const asend = await one(`insert into order_capture.attendance_sends (tenant_id, cash_entry_id, action, source_ref, payload) values ('${tenantId}', '${centry}', 'advance', 'C-0001', '{}') returning id`);
  const spend = await one(`insert into order_capture.staff_cash_spends (tenant_id, person_name, spent_on, category_id, amount, created_by, created_by_name)
    values ('${tenantId}', 'Maheshwar', '2026-11-09', '${ecat}', 450, '${who}', 'Sujata') returning id`);
  const jmonth = await one(`insert into order_capture.jar_imports (tenant_id, kind, month, file_name, total_due, imported_by, imported_by_name) values ('${tenantId}', 'month', '2026-11-01', 'nov.xlsx', 0, '${who}', 'Sujata') returning id`);
  const jline = await one(`insert into order_capture.jar_month_lines (tenant_id, import_id, jar_customer_id, customer_id, source_ref, sheet_due, plantops_due, action)
    values ('${tenantId}', '${jmonth}', '${jar}', '${customer}', '3324', 360, 360, 'matches') returning id`);
  // Books F1 (0030): the start date, a repeat expense, its month's other expense, a bill copy
  const bstart = await one(`insert into order_capture.books_settings (tenant_id, start_date, created_by, created_by_name) values ('${tenantId}', '2026-04-01', '${who}', 'Sujata') returning id`);
  const brepeat = await one(`insert into order_capture.repeat_expenses (tenant_id, name, pl_group, amount, paid_from, day_of_month, created_by, created_by_name)
    values ('${tenantId}', 'Rent', 'rent', 20000, 'bank', 5, '${who}', 'Sujata') returning id`);
  const oexp = await one(`insert into order_capture.other_expenses (tenant_id, ref_no, spent_on, pl_group, amount, paid_from, repeat_id, repeat_month, created_by, created_by_name)
    values ('${tenantId}', 1, '2026-11-05', 'rent', 20000, 'bank', '${brepeat}', '2026-11-01', '${who}', 'Sujata') returning id`);
  const ofile = await one(`insert into order_capture.other_expense_files (tenant_id, expense_id, storage_key, file_name, content_type, size_bytes, sha256, created_by, created_by_name)
    values ('${tenantId}', '${oexp}', 'tenant/${tenantId}/${randomUUID()}', 'rent.pdf', 'application/pdf', 100, '${"b".repeat(64)}', '${who}', 'Sujata') returning id`);
  // Books F2 + F3 (0031): a typed stock price, an opening stock figure, a bank account, its balance and a statement copy
  const sprice = await one(`insert into order_capture.stock_prices (tenant_id, stock_item_id, stock_item_name, kind, from_date, amount, created_by, created_by_name)
    values ('${tenantId}', gen_random_uuid(), 'Antiscalant', 'typed', '2026-04-01', 4200, '${who}', 'Sujata') returning id`);
  const ostock = await one(`insert into order_capture.opening_stock (tenant_id, on_date, stock_group, value, created_by, created_by_name)
    values ('${tenantId}', '2026-04-01', 'raw_material', 120000, '${who}', 'Sujata') returning id`);
  const bank = await one(`insert into order_capture.bank_accounts (tenant_id, name, last4, kind, created_by, created_by_name) values ('${tenantId}', 'SBI current', '4417', 'current', '${who}', 'Sujata') returning id`);
  const bbal = await one(`insert into order_capture.bank_balances (tenant_id, account_id, on_date, balance, created_by, created_by_name) values ('${tenantId}', '${bank}', '2026-03-31', 210450, '${who}', 'Sujata') returning id`);
  const bfile = await one(`insert into order_capture.bank_balance_files (tenant_id, balance_id, storage_key, file_name, content_type, size_bytes, sha256, created_by, created_by_name)
    values ('${tenantId}', '${bbal}', 'tenant/${tenantId}/${randomUUID()}', 'march.pdf', 'application/pdf', 100, '${"c".repeat(64)}', '${who}', 'Sujata') returning id`);
  // GST invoices (0034): a series, a format's settings, a signature, a filed month
  const iseries = await one(`insert into order_capture.invoice_series (tenant_id, kind, prefix, next_no, digits, created_by, created_by_name) values ('${tenantId}', 'invoice', 'INV-', 1852, 6, '${who}', 'Sujata') returning id`);
  const iformat = await one(`insert into order_capture.invoice_format_settings (tenant_id, format, jurisdiction, created_by, created_by_name) values ('${tenantId}', 'detailed', 'Bargarh', '${who}', 'Sujata') returning id`);
  const isign = await one(`insert into order_capture.invoice_signatures (tenant_id, storage_key, content_type, size_bytes, sha256, created_by, created_by_name)
    values ('${tenantId}', 'tenant/${tenantId}/${randomUUID()}', 'image/png', 100, '${"d".repeat(64)}', '${who}', 'Sujata') returning id`);
  const gfiled = await one(`insert into order_capture.gst_filed_months (tenant_id, month, created_by, created_by_name) values ('${tenantId}', '2026-10', '${who}', 'Sujata') returning id`);
  return { lead, iseries, iformat, isign, gfiled, place, sprice, ostock, bank, bbal, bfile, bstart, brepeat, oexp, ofile, pfile, jmonth, jline, asend, spend, ventry, vrep, vline, vcredit, vpost, jimp, obill, jar, coll, cline, cpost, ecat, van, centry, cclose, pimp, vendor, pitem, pbill, pline, vpay, valloc, device, push, poll, answer, redemption, who, sku500, sku1l, rate, customer, order, line, event, outbox, message, consent, ring, attended, ignored, imp, contact, zohoBill, billLine, bill, payment, allocation, adjustment, comment, person, location };
}

/** The tables in the order_capture schema (the guard tests compare against this list). */
export const TABLES = [
  "app_access_changes", "app_devices", "app_login_codes", "app_phone_changes", "app_profiles", "app_push_outbox", "app_sessions", "app_signup_checks", "app_signups",
  "attendance_sends", "audit_log", "bank_accounts", "bank_balance_files", "bank_balances", "bill_adjustments", "bill_edits", "bill_lines", "bill_settings", "bills", "books_settings", "call_attended", "call_events", "cash_closes", "cash_entries", "cash_vehicles", "collection_lines", "collection_posts", "customer_brand_changes", "customer_comments", "customer_consents", "customer_locations", "customer_messages", "customer_persons", "customers",
  "expense_categories", "gst_filed_months", "ignored_number_changes", "invoice_format_settings", "invoice_series", "invoice_signatures", "jar_customers", "jar_imports", "jar_month_lines", "lead_events", "morning_report_marks", "morning_reports", "notification_outbox", "opening_stock", "order_events", "order_lines", "orders", "other_expense_files", "other_expenses", "payment_allocations",
  "payment_promises", "payments", "places", "points_redemptions", "points_settings", "poll_answers", "poll_auto_changes", "polls", "product_rates",
  "purchase_bill_files", "purchase_bill_lines", "purchase_bills", "purchase_imports", "purchase_items",
  "reminder_groups", "repeat_expenses", "return_decisions", "return_replacements", "return_request_files", "return_requests", "schemes", "staff_cash_spends", "stock_prices", "support_views", "van_credit_lines", "van_credit_posts", "van_report_lines", "van_reports", "vendor_payment_allocations", "vendor_payments", "vendors", "whatsapp_leads", "zoho_contacts", "zoho_imports",
];

/**
 * Calls an API route as `user` (owner, Order desk, support...), the way the proxy and the kit's session cookie would
 * present them. Restore with the returned function (or vi.restoreAllMocks()).
 */
export function signInAs(user: OcUser) {
  const spy = vi.spyOn(kit, "currentSession");
  spy.mockResolvedValue(
    user.isSupport
      ? ({ kind: "support", support: { tenant_id: user.tenantId, super_admin_id: user.userId, read_only: true, expires_at: Date.now() + 60_000 } } as never)
      : ({ kind: "user", session: { tenant_id: user.tenantId, user_id: user.userId, display_name: user.name, roles: user.roles, enabled_modules: ["order_capture"], login_at: Date.now(), checked_at: Date.now() } } as never),
  );
  return () => spy.mockRestore();
}

/** A JSON request to a route handler. */
export const jsonReq = (method: string, path: string, body?: unknown) =>
  new Request(`http://localhost:3005${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

/** Audit rows of one plant, oldest first. */
export async function auditRows(tenantId: string) {
  return (await asOwner<{ action: string; details: Record<string, unknown> }>("select action, details from order_capture.audit_log where tenant_id = $1 order by id", [tenantId])).rows;
}
