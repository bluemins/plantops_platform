// Nothing in Order Capture is ever deleted; an order's reference, customer copy and saved lines never change (a change
// adds a new version of the lines); the history, audit log and support views are append-only; a customer's phone is
// fixed. Enforced by the database: order_app simply has no permission, whatever the app code does. Plus the database
// checks on what a row may hold.
import { describe, expect, it } from "vitest";
import { asApp, dbError, plant, seedPlant, TABLES } from "./helpers";

const a = plant();
let ids: Awaited<ReturnType<typeof seedPlant>>;
const t = a.tenantId;

describe("append-only for order_app", () => {
  it("setup", async () => {
    ids = await seedPlant(t);
  });

  /** Every statement here must be refused with "permission denied". */
  const refusedStatements = () => {
    const order = `where id = '${ids.order}'`;
    const customer = `where id = '${ids.customer}'`;
    const line = `where id = '${ids.line}'`;
    const event = `where id = '${ids.event}'`;
    return [
      // nothing is ever deleted
      ...TABLES.map((tbl) => `delete from order_capture.${tbl}`),
      ...TABLES.map((tbl) => `truncate order_capture.${tbl}`),
      // purchase bill copies (0026): read + add only
      `update order_capture.purchase_bill_files set storage_key = 'x' where id = '${ids.pfile}'`,
      `update order_capture.purchase_bill_files set bill_id = bill_id where id = '${ids.pfile}'`,
      // consent answers and the pilot's groups are never changed (a new answer is a new row)
      `update order_capture.customer_consents set status = 'withdrawn' where id = '${ids.consent}'`,
      `update order_capture.customer_consents set created_at = now() where id = '${ids.consent}'`,
      `update order_capture.reminder_groups set grp = 'holdout'`,
      // phone calls (0007): read + add only
      `update order_capture.call_events set event = 'missed' where id = '${ids.ring}'`,
      `update order_capture.call_events set phone = '9000000000' where id = '${ids.ring}'`,
      `update order_capture.call_attended set upto = now() where id = '${ids.attended}'`,
      `update order_capture.call_attended set attended_by_name = 'X' where id = '${ids.attended}'`,
      `update order_capture.ignored_number_changes set action = 'remove' where id = '${ids.ignored}'`,
      `update order_capture.customer_messages set kind = 'reorder_reminder' where id = '${ids.message}'`,
      `update order_capture.customer_messages set skip_reason = 'holdout' where id = '${ids.message}'`,
      // an order's reference, customer copy and who entered it are fixed
      `update order_capture.orders set customer_name = 'Someone else' ${order}`,
      `update order_capture.orders set customer_phone = '9000000000' ${order}`,
      `update order_capture.orders set customer_place = 'Elsewhere' ${order}`,
      `update order_capture.orders set customer_id = '${ids.customer}' ${order}`,
      `update order_capture.orders set ref_no = 99 ${order}`,
      `update order_capture.orders set request_key = 'another-key' ${order}`,
      `update order_capture.orders set entered_by = gen_random_uuid() ${order}`,
      `update order_capture.orders set entered_by_name = 'X' ${order}`,
      `update order_capture.orders set created_at = now() ${order}`,
      `update order_capture.orders set tenant_id = gen_random_uuid() ${order}`,
      `update order_capture.orders set order_note = 'changed' ${order}`,
      // who added a customer is fixed (the phone is no longer: the owner may change it with a reason, D3)
      `update order_capture.customers set created_by = gen_random_uuid() ${customer}`,
      `update order_capture.customers set created_by_name = 'X' ${customer}`,
      `update order_capture.customers set created_at = now() ${customer}`,
      `update order_capture.customers set tenant_id = gen_random_uuid() ${customer}`,
      // a rate row stays on its product
      `update order_capture.product_rates set sku_id = gen_random_uuid() where id = '${ids.rate}'`,
      `update order_capture.product_rates set tenant_id = gen_random_uuid() where id = '${ids.rate}'`,
      `update order_capture.product_rates set created_at = now() where id = '${ids.rate}'`,
      // saved lines never change (a change is a new version)
      `update order_capture.order_lines set quantity = 5 ${line}`,
      `update order_capture.order_lines set rate = 1 ${line}`,
      `update order_capture.order_lines set line_total = 1 ${line}`,
      `update order_capture.order_lines set sku_id = gen_random_uuid() ${line}`,
      `update order_capture.order_lines set product_name = 'X' ${line}`,
      `update order_capture.order_lines set unit = 'jar' ${line}`,
      `update order_capture.order_lines set version = 9 ${line}`,
      `update order_capture.order_lines set line_no = 9 ${line}`,
      `update order_capture.order_lines set order_id = '${ids.order}' ${line}`,
      `update order_capture.order_lines set tenant_id = gen_random_uuid() ${line}`,
      // the history never changes
      `update order_capture.order_events set kind = 'cancelled' ${event}`,
      `update order_capture.order_events set version = 9 ${event}`,
      `update order_capture.order_events set text = 'rewritten' ${event}`,
      `update order_capture.order_events set invoice_no = 'X' ${event}`,
      `update order_capture.order_events set created_by = gen_random_uuid() ${event}`,
      `update order_capture.order_events set created_by_name = 'X' ${event}`,
      `update order_capture.order_events set created_at = now() ${event}`,
      `update order_capture.order_events set order_id = '${ids.order}' ${event}`,
      // support views and the audit log never change
      `update order_capture.support_views set path = '/x'`,
      `update order_capture.audit_log set action = 'x'`,
      `update order_capture.audit_log set details = '{}'`,
      // outbox: only the retry columns change
      `update order_capture.notification_outbox set input = '{}' where id = '${ids.outbox}'`,
      `update order_capture.notification_outbox set tenant_id = gen_random_uuid() where id = '${ids.outbox}'`,
      `update order_capture.notification_outbox set created_at = now() where id = '${ids.outbox}'`,
      // WhatsApp thank-you: who, which order and which number are fixed; only the sending columns move
      `update order_capture.customer_messages set to_phone = '9000000000' where id = '${ids.message}'`,
      `update order_capture.customer_messages set order_id = '${ids.order}' where id = '${ids.message}'`,
      `update order_capture.customer_messages set kind = 'delivery_thanks' where id = '${ids.message}'`,
      `update order_capture.customer_messages set requested_by = gen_random_uuid() where id = '${ids.message}'`,
      `update order_capture.customer_messages set requested_by_name = 'X' where id = '${ids.message}'`,
      `update order_capture.customer_messages set created_at = now() where id = '${ids.message}'`,
      `update order_capture.customer_messages set tenant_id = gen_random_uuid() where id = '${ids.message}'`,
      // sales ledger (0008): bills, payments, lines, allocations, adjustments and imports never change, except the
      // link / cancel columns; a Zoho contact only gets its customer link or phone
      `update order_capture.bills set total = 1 where id = '${ids.bill}'`,
      `update order_capture.bills set number = 'B-9999' where id = '${ids.bill}'`,
      `update order_capture.bills set customer_id = null where id = '${ids.bill}'`,
      `update order_capture.bills set bill_date = '2020-01-01' where id = '${ids.bill}'`,
      `update order_capture.bills set created_by_name = 'X' where id = '${ids.bill}'`,
      `update order_capture.bills set zoho_balance = 0 where id = '${ids.zohoBill}'`,
      `update order_capture.bills set tenant_id = gen_random_uuid() where id = '${ids.bill}'`,
      `update order_capture.bill_lines set quantity = 9 where id = '${ids.billLine}'`,
      `update order_capture.bill_lines set line_total = 1 where id = '${ids.billLine}'`,
      `update order_capture.payments set amount = 1 where id = '${ids.payment}'`,
      `update order_capture.payments set payment_date = '2020-01-01' where id = '${ids.payment}'`,
      `update order_capture.payments set mode = 'upi' where id = '${ids.payment}'`,
      `update order_capture.payments set customer_id = null where id = '${ids.payment}'`,
      `update order_capture.payment_allocations set amount = 1 where id = '${ids.allocation}'`,
      `update order_capture.payment_allocations set bill_id = '${ids.bill}' where id = '${ids.allocation}'`,
      `update order_capture.bill_adjustments set amount = 1 where id = '${ids.adjustment}'`,
      `update order_capture.zoho_imports set counts = '{}' where id = '${ids.imp}'`,
      `update order_capture.zoho_contacts set name = 'X' where id = '${ids.contact}'`,
      `update order_capture.zoho_contacts set zoho_contact_id = 'X' where id = '${ids.contact}'`,
      // purchases (0016): bills, lines, payments, allocations and imports never change, except the cancel columns and a
      // payment's mode / "paid from"; a vendor and an item never change who / where they came from
      `update order_capture.purchase_bills set total = 1 where id = '${ids.pbill}'`,
      `update order_capture.purchase_bills set number = 'PB-9999' where id = '${ids.pbill}'`,
      `update order_capture.purchase_bills set vendor_id = vendor_id where id = '${ids.pbill}'`,
      `update order_capture.purchase_bills set bill_date = '2020-01-01' where id = '${ids.pbill}'`,
      `update order_capture.purchase_bills set igst = 1 where id = '${ids.pbill}'`,
      `update order_capture.purchase_bills set tenant_id = gen_random_uuid() where id = '${ids.pbill}'`,
      `update order_capture.purchase_bill_lines set quantity = 9 where id = '${ids.pline}'`,
      `update order_capture.purchase_bill_lines set line_total = 1 where id = '${ids.pline}'`,
      `update order_capture.vendor_payments set amount = 1 where id = '${ids.vpay}'`,
      `update order_capture.vendor_payments set payment_date = '2020-01-01' where id = '${ids.vpay}'`,
      `update order_capture.vendor_payments set vendor_id = vendor_id where id = '${ids.vpay}'`,
      `update order_capture.vendor_payment_allocations set amount = 1 where id = '${ids.valloc}'`,
      `update order_capture.purchase_imports set counts = '{}' where id = '${ids.pimp}'`,
      `update order_capture.vendors set zoho_contact_id = 'X' where id = '${ids.vendor}'`,
      `update order_capture.vendors set created_by_name = 'X' where id = '${ids.vendor}'`,
      `update order_capture.purchase_items set zoho_item_id = 'X' where id = '${ids.pitem}'`,
      // bill fields + GST (0009): a saved bill's GST, terms and extra fields never change; only "sent to Zoho" moves
      `update order_capture.bills set cgst = 1 where id = '${ids.bill}'`,
      `update order_capture.bills set igst = 1 where id = '${ids.bill}'`,
      `update order_capture.bills set needs_gst = true where id = '${ids.bill}'`,
      `update order_capture.bills set gstin = null where id = '${ids.bill}'`,
      `update order_capture.bills set place_of_supply = '22' where id = '${ids.bill}'`,
      `update order_capture.bills set tax_inclusive = false where id = '${ids.bill}'`,
      `update order_capture.bill_lines set taxable = 1 where id = '${ids.billLine}'`,
      `update order_capture.bill_settings set tenant_id = gen_random_uuid()`,
      // customer page Part 2 (0010): comments and locations never change; a contact person only switches on / off; a
      // GST bill's "billed to" copy never changes; a customer's created-by stays
      `update order_capture.customer_comments set body = 'X' where id = '${ids.comment}'`,
      `update order_capture.customer_locations set lat = 1 where id = '${ids.location}'`,
      `update order_capture.customer_locations set kind = 'clear' where id = '${ids.location}'`,
      `update order_capture.customer_persons set name = 'X' where id = '${ids.person}'`,
      `update order_capture.customer_persons set customer_id = gen_random_uuid() where id = '${ids.person}'`,
      `update order_capture.bills set bill_to_name = 'X' where id = '${ids.bill}'`,
      `update order_capture.bills set bill_to_address = 'X' where id = '${ids.bill}'`,
      `update order_capture.bills set gst_treatment = 'consumer' where id = '${ids.bill}'`,
      `update order_capture.customers set created_by_name = 'X' where id = '${ids.customer}'`,
      // Drop (0012): settings and phones are histories; a code's HMAC / phone and a session's token / shop never change
      `update order_capture.app_access_changes set enabled = true`,
      `update order_capture.customer_brand_changes set brands = '{}'`,
      `update order_capture.app_phone_changes set action = 'add'`,
      `update order_capture.app_login_codes set code_hmac = repeat('0', 64)`,
      `update order_capture.app_login_codes set phone = '9000000000'`,
      `update order_capture.app_sessions set token_sha256 = repeat('0', 64)`,
      `update order_capture.app_sessions set customer_id = gen_random_uuid()`,
      // Drop points (0013): settings are a history; a request's shop, reward, points and key never change
      `update order_capture.points_settings set rupees_per_point = 1`,
      `update order_capture.points_settings set start_date = null`,
      `update order_capture.points_redemptions set points = 1`,
      `update order_capture.points_redemptions set customer_id = gen_random_uuid()`,
      `update order_capture.points_redemptions set label = 'X'`,
      `update order_capture.points_redemptions set request_key = 'rk-xxxxxxxx'`,
      // Drop polls (0014): a published poll and an answer never change (only a poll's early close is allowed)
      `update order_capture.polls set question = 'Changed?'`,
      `update order_capture.polls set choices = '{a,b}'`,
      `update order_capture.polls set closes_at = now()`,
      `update order_capture.polls set bank_key = 'size_fast', bank_week = '2026-12-21'`,
      `update order_capture.poll_auto_changes set kind = 'off'`,
      `update order_capture.poll_answers set choice = 1`,
      `update order_capture.poll_answers set points = 0`,
      // Drop push (0015): a phone's token and login never change (only its removal); a push's text never changes
      `update order_capture.app_devices set fcm_token = 'fcm-xxxxxxxxxxxxxxxxxxxx'`,
      `update order_capture.app_devices set session_id = gen_random_uuid()`,
      `update order_capture.app_push_outbox set title = 'Changed'`,
      `update order_capture.app_push_outbox set body = 'Changed'`,
      `update order_capture.app_push_outbox set device_id = gen_random_uuid()`,
      `update order_capture.app_push_outbox set dedupe_key = 'x'`,
      // cash book (0017): an entry never changes except its cancel columns; a close never changes (a correction is a new version)
      `update order_capture.cash_entries set amount = 1`,
      `update order_capture.cash_entries set kind = 'other_in'`,
      `update order_capture.cash_entries set cash_date = '2020-01-01'`,
      `update order_capture.cash_entries set ref_no = 9999`,
      `update order_capture.cash_entries set tenant_id = gen_random_uuid()`,
      `update order_capture.cash_closes set counted = 1`,
      `update order_capture.cash_closes set version = 9`,
      `update order_capture.expense_categories set tenant_id = gen_random_uuid()`,
      `update order_capture.cash_vehicles set created_by = gen_random_uuid()`,
      // 20 L customers and collections (0018): nothing changes, ever (no UPDATE grant at all)
      `update order_capture.jar_imports set total_due = 1`,
      `update order_capture.jar_customers set opening_due = 0, opening_bill_id = null`,
      `update order_capture.jar_customers set customer_id = gen_random_uuid()`,
      `update order_capture.collection_lines set amount = 1`,
      `update order_capture.collection_lines set customer_id = gen_random_uuid()`,
      `update order_capture.collection_lines set mode = 'upi'`,
      `update order_capture.collection_posts set outcome = 'posted'`,
      `update order_capture.collection_posts set payment_id = gen_random_uuid()`,
      // an opening bill's amount and source never change (bills keep only their link / cancel columns)
      `update order_capture.bills set source = 'plantops'`,
      // van reports (0019): nothing changes, ever
      `update order_capture.van_reports set handed_in = 1, difference = 1 - expected`,
      `update order_capture.van_reports set sales = 0`,
      `update order_capture.van_report_lines set quantity = 0, amount = 0`,
      `update order_capture.van_credit_lines set amount = 1`,
      `update order_capture.van_credit_lines set customer_id = gen_random_uuid()`,
      `update order_capture.van_credit_posts set outcome = 'billed'`,
      // staff cash linked to Attendance (0020): a send's entry, action, number and payload never change (only its status /
      // tries); a "spent" never changes except its cancel columns; an entry's returned-for advance never changes
      `update order_capture.attendance_sends set payload = '{}'`,
      `update order_capture.attendance_sends set source_ref = 'C-9999'`,
      `update order_capture.attendance_sends set cash_entry_id = gen_random_uuid()`,
      `update order_capture.attendance_sends set action = 'cancel'`,
      `update order_capture.staff_cash_spends set amount = 1`,
      `update order_capture.staff_cash_spends set person_name = 'X'`,
      `update order_capture.staff_cash_spends set spent_on = '2020-01-01'`,
      `update order_capture.cash_entries set returns_entry_id = gen_random_uuid()`,
      // 20 L month updates (0021): a line never changes; an import's kind and month never change
      `update order_capture.jar_month_lines set action = 'billed'`,
      `update order_capture.jar_month_lines set sheet_due = 1`,
      `update order_capture.jar_imports set kind = 'month', month = '2026-01-01'`,
      // Books F1 (0030): the start date never changes (a new row); an other expense only gets its cancel columns; a
      // repeat keeps who made it; copies never change
      `update order_capture.books_settings set start_date = '2026-01-01' where id = '${ids.bstart}'`,
      `update order_capture.other_expenses set amount = 1 where id = '${ids.oexp}'`,
      `update order_capture.other_expenses set spent_on = '2026-01-01' where id = '${ids.oexp}'`,
      `update order_capture.other_expenses set pl_group = 'other' where id = '${ids.oexp}'`,
      `update order_capture.other_expenses set repeat_month = '2026-12-01' where id = '${ids.oexp}'`,
      `update order_capture.repeat_expenses set created_by_name = 'X' where id = '${ids.brepeat}'`,
      `update order_capture.other_expense_files set storage_key = 'x' where id = '${ids.ofile}'`,
      `update order_capture.purchase_items set name = name, created_by_name = 'X' where id = '${ids.pitem}'`,
      // Books F2 + F3 (0031): typed prices, opening stock and balances never change (a new row wins); an account keeps its number
      `update order_capture.stock_prices set amount = 1 where id = '${ids.sprice}'`,
      `update order_capture.opening_stock set value = 1 where id = '${ids.ostock}'`,
      `update order_capture.bank_balances set balance = 1 where id = '${ids.bbal}'`,
      `update order_capture.bank_balances set on_date = '2026-04-30' where id = '${ids.bbal}'`,
      `update order_capture.bank_balance_files set storage_key = 'x' where id = '${ids.bfile}'`,
      `update order_capture.bank_accounts set last4 = '0000' where id = '${ids.bank}'`,
      `update order_capture.bank_accounts set created_by_name = 'X' where id = '${ids.bank}'`,
      // the place list (0033): only `active` changes; a name is never renamed, nor who added it
      `update order_capture.places set name = 'Barpalli' where id = '${ids.place}'`,
      `update order_capture.places set added_by_name = 'X' where id = '${ids.place}'`,
      // GST invoices (0034): settings rows never change (a newer row wins); a bill's invoice number is never changed
      `update order_capture.invoice_series set next_no = 1 where id = '${ids.iseries}'`,
      `update order_capture.invoice_format_settings set jurisdiction = 'X' where id = '${ids.iformat}'`,
      `update order_capture.invoice_signatures set storage_key = 'x' where id = '${ids.isign}'`,
      `update order_capture.gst_filed_months set month = '2026-09' where id = '${ids.gfiled}'`,
      `update order_capture.bills set invoice_no = 'INV-9' where id = '${ids.bill}'`,
      `update order_capture.bills set invoice_seq = 9, invoice_fy = '2026-27' where id = '${ids.bill}'`,
      // Connect 0.8 + 0.9 (0039): requests, photos, decisions, replacements, sign-ups, profiles and checks never change;
      // a scheme only gets "ended"
      `update order_capture.return_requests set boxes = 9 where tenant_id = '${t}'`,
      `update order_capture.return_request_files set storage_key = 'x' where tenant_id = '${t}'`,
      `update order_capture.return_decisions set kind = 'decline' where tenant_id = '${t}'`,
      `update order_capture.return_replacements set version = 9 where tenant_id = '${t}'`,
      `update order_capture.schemes set every_qty = 1 where tenant_id = '${t}'`,
      `update order_capture.app_signups set created_at = now() where tenant_id = '${t}'`,
      `update order_capture.app_profiles set shop_name = 'X Y' where tenant_id = '${t}'`,
      `update order_capture.app_signup_checks set kind = 'rejected' where tenant_id = '${t}'`,
    ];
  };

  it("refuses every DELETE, TRUNCATE and locked UPDATE (each statement listed)", async () => {
    const list = refusedStatements();
    expect(list.length).toBe(8 + 6 + 2 - 3 + 87 + 14 + 19 + 2 + 11 + 6 + 9 + 8 + 6 + 4 + 6 + 4 + 5 + 4 + 6 + 14 + 16 + 8 + 9 + 8 + 9 + 8 + 6 + 4 + 8 + 2 + 3 + 3 + 4 + 2 + 4 + 8 + 8 + 10 + 7 + 4 + 4 + 16 + 8 + 4); // + poll_auto_changes (delete, truncate), its locked update and the weekly poll columns (0040); + the nine Connect 0.8 + 0.9 tables and 8 locked updates (0039); // + whatsapp_leads, lead_events (delete, truncate) (0035); + the four GST invoice tables (delete, truncate) and 6 locked updates (0034); + places (delete, truncate) and 2 locked updates (0033); + bill_edits (delete, truncate) and 3 bill-detail updates no longer locked (terms, vehicle, salesperson: Edit bill details, 0032); + the five Books F2 + F3 tables (delete, truncate) and 7 locked updates (0031); + the four Books tables (delete, truncate) and 8 locked updates (0030) // + morning_reports, morning_report_marks (delete, truncate) (0029); + purchase_bill_files (delete, truncate) and 2 locked updates (0026); + customer_brand_changes (delete, truncate) and 1 locked update (0024); + jar_month_lines (delete, truncate) and 3 locked updates (0021); + the two Attendance-link tables (delete, truncate) and 8 locked updates (0020); + the four van tables (delete, truncate) and 6 locked updates (0019); + the four 20 L / collection tables (delete, truncate) and 9 locked updates (0018); + the four cash book tables (delete, truncate) and 9 locked cash updates (0017); // + the seven purchase tables (delete, truncate) and 16 locked purchase updates (0016); + the seven ledger tables (delete, truncate) and 19 locked ledger updates (0008); bill_settings (delete, truncate) and 11 locked bill-field updates (0009); the three customer tables (delete, truncate) and 9 locked updates (0010), and the customer's phone is no longer locked (the owner may change it, D3); the four Drop tables (delete, truncate) and 6 locked updates (0012) // + payment_promises: DELETE, TRUNCATE
    for (const stmt of list) expect(await dbError(asApp(t, stmt)), stmt).toMatch(/permission denied/);
  });

  it("allows what the app needs: rates, a customer's name / place / on-off, an order's status / version / total / delivery, the outbox retry columns", async () => {
    expect((await asApp(t, `update order_capture.product_rates set unit = 'case', default_rate = 95.50, updated_by = gen_random_uuid(), updated_at = now() where id = '${ids.rate}'`)).rowCount).toBe(1);
    expect((await asApp(t, `update order_capture.customers set name = 'Sri Ram Hotel', place = 'Bijepur', active = false, updated_at = now() where id = '${ids.customer}'`)).rowCount).toBe(1);
    expect((await asApp(t, `update order_capture.orders set version = 2, total = 600 where id = '${ids.order}'`)).rowCount).toBe(1);
    expect(
      (await asApp(t, `update order_capture.orders set status = 'delivered', status_changed_at = now(), delivered_by = gen_random_uuid(), delivered_by_name = 'Atharv', delivered_at = now(), delivery_note = '80 delivered, 20 next trip', invoice_no = 'INV-000123' where id = '${ids.order}'`)).rowCount,
    ).toBe(1);
    expect(
      (await asApp(t, `update order_capture.orders set status = 'pending', delivered_by = null, delivered_by_name = null, delivered_at = null, delivery_note = null, invoice_no = null where id = '${ids.order}'`)).rowCount,
    ).toBe(1);
    expect((await asApp(t, `update order_capture.notification_outbox set attempts = 1, last_error = 'x', sent_at = now() where id = '${ids.outbox}'`)).rowCount).toBe(1);
    expect((await asApp(t, `update order_capture.customer_messages set status = 'sent', provider_sid = 'SM123', error = null, attempts = 1, sent_at = now() where id = '${ids.message}'`)).rowCount).toBe(1);
  });

  it("customer page Part 2: every customer field and the mobile can change; a contact person switches off", async () => {
    expect(
      (await asApp(t, `update order_capture.customers set legal_name = 'Sri Ram Hotel Pvt Ltd', gst_treatment = 'registered', billing_address = 'Main Road', billing_city = 'Bijepur', billing_pin = '768032', email = 'a@b.in', other_phone = '06642222', customer_type = 'shop', delivery_address = 'Back gate', delivery_landmark = 'Near bus stand', payment_terms = 'net15', phone = '9123400001', phone_typed = '91234 00001' where id = '${ids.customer}'`)).rowCount,
    ).toBe(1);
    expect((await asApp(t, `update order_capture.customers set phone = '9876543210', phone_typed = '+91 9876543210' where id = '${ids.customer}'`)).rowCount).toBe(1); // back, for the tests below
    expect((await asApp(t, `update order_capture.customer_persons set active = false where id = '${ids.person}'`)).rowCount).toBe(1);
    expect(await dbError(asApp(t, `update order_capture.customers set billing_pin = '012345' where id = '${ids.customer}'`))).toMatch(/check constraint/);
    expect(await dbError(asApp(t, `insert into order_capture.customer_locations (tenant_id, customer_id, kind, lat, lng, accuracy_m, source, by_user, by_name) values ('${t}', '${ids.customer}', 'set', 21, 83, 400, 'phone', gen_random_uuid(), 'X')`))).toMatch(/check constraint/);
    expect(await dbError(asApp(t, `insert into order_capture.customer_locations (tenant_id, customer_id, kind, by_user, by_name) values ('${t}', '${ids.customer}', 'clear', gen_random_uuid(), 'X')`))).toMatch(/check constraint/);
    expect(await dbError(asApp(t, `insert into order_capture.bills (tenant_id, source, number, ref_no, bill_date, customer_id, customer_name, sub_total, total, bill_to_name, created_by, created_by_name) values ('${t}', 'plantops', 'B-0077', 77, '2026-11-07', '${ids.customer}', 'x', 1, 1, 'Not a GST bill', gen_random_uuid(), 'S')`))).toMatch(/check constraint/);
  });

  it("ledger: a bill gets its order / GST invoice no. or is cancelled; a payment is cancelled; a contact gets its customer / phone", async () => {
    expect((await asApp(t, `update order_capture.bills set zoho_gst_invoice_no = 'INV-001900' where id = '${ids.bill}'`)).rowCount).toBe(1);
    expect((await asApp(t, `update order_capture.bills set cancelled_at = now(), cancelled_by = gen_random_uuid(), cancelled_by_name = 'Sujata', cancel_reason = 'Wrong rate' where id = '${ids.bill}'`)).rowCount).toBe(1);
    expect((await asApp(t, `update order_capture.bills set order_id = null where id = '${ids.zohoBill}'`)).rowCount).toBe(1);
    expect((await asApp(t, `update order_capture.payments set cancelled_at = now(), cancelled_by = gen_random_uuid(), cancelled_by_name = 'Sujata', cancel_reason = 'Typed twice' where id = '${ids.payment}'`)).rowCount).toBe(1);
    expect((await asApp(t, `update order_capture.zoho_contacts set customer_id = null, mobile = null, mobile_typed = null, updated_at = now() where id = '${ids.contact}'`)).rowCount).toBe(1);
  });
});

describe("database checks on what a row may hold", () => {
  const customer = (over: Record<string, string>) => {
    const v = { name: "'Maa Tarini Store'", phone: "'9123456780'", place: "'Bargarh'", ...over };
    return `insert into order_capture.customers (tenant_id, name, phone_typed, phone, place, created_by, created_by_name) values ('${t}', ${v.name}, 'typed', ${v.phone}, ${v.place}, gen_random_uuid(), 'Atharv')`;
  };
  const order = (over: Record<string, string>) => {
    const v = { ref_no: "50", request_key: `'key-${crypto.randomUUID()}'`, status: "'pending'", total: "0", delivered: "null, null, null", note: "null, null", ...over };
    return `insert into order_capture.orders (tenant_id, ref_no, request_key, customer_id, customer_name, customer_phone, customer_place, status, total, entered_by, entered_by_name, delivered_by, delivered_by_name, delivered_at, delivery_note, invoice_no)
      values ('${t}', ${v.ref_no}, ${v.request_key}, '${ids.customer}', 'Sri ram hotel', '9876543210', 'bijepur', ${v.status}, ${v.total}, gen_random_uuid(), 'Atharv', ${v.delivered}, ${v.note})`;
  };
  const line = (over: Record<string, string>) => {
    const v = { version: "5", line_no: "1", sku: "gen_random_uuid()", quantity: "2", rate: "90", line_total: "180", ...over };
    return `insert into order_capture.order_lines (tenant_id, order_id, version, line_no, sku_id, product_name, unit, quantity, rate, line_total)
      values ('${t}', '${ids.order}', ${v.version}, ${v.line_no}, ${v.sku}, '500ml', 'box', ${v.quantity}, ${v.rate}, ${v.line_total})`;
  };
  const event = (kind: string, text: string | null, invoice: string | null = null) =>
    `insert into order_capture.order_events (tenant_id, order_id, kind, version, text, invoice_no, created_by, created_by_name)
      values ('${t}', '${ids.order}', '${kind}', 1, ${text === null ? "null" : `'${text}'`}, ${invoice === null ? "null" : `'${invoice}'`}, gen_random_uuid(), 'Sujata')`;

  it.each([
    ["a phone that isn't a 10-digit Indian mobile", { phone: "'5876543210'" }],
    ["a phone with +91 still on it", { phone: "'+919123456780'" }],
    ["a one-letter customer name", { name: "'R'" }],
    ["a customer name over 100 characters", { name: `'${"x".repeat(101)}'` }],
    ["a one-letter place", { place: "' X '" }],
  ])("customers: refuses %s", async (_, over) => {
    expect(await dbError(asApp(t, customer(over)))).toMatch(/check constraint/);
  });

  it("one customer per phone per plant; another plant may have the same number", async () => {
    expect(await dbError(asApp(t, customer({ phone: "'9876543210'" })))).toMatch(/unique|duplicate/);
    const b = plant();
    await seedPlant(b.tenantId, 1, "9876543210");
  });

  it("the reference and the request key are unique per plant", async () => {
    expect(await dbError(asApp(t, order({ ref_no: "1" })))).toMatch(/unique|duplicate/);
    expect((await asApp(t, order({ ref_no: "60", request_key: "'same-key-123'" }))).rowCount).toBe(1);
    expect(await dbError(asApp(t, order({ ref_no: "61", request_key: "'same-key-123'" })))).toMatch(/unique|duplicate/);
  });

  it.each([
    ["reference 0", { ref_no: "0" }],
    ["a short request key", { request_key: "'abc'" }],
    ["an unknown status", { status: "'shipped'" }],
    ["a negative total", { total: "-1" }],
    ["delivered without who and when", { status: "'delivered'" }],
    ["who / when on a pending order", { delivered: "gen_random_uuid(), 'Atharv', now()" }],
    ["delivered with when but no who", { status: "'delivered'", delivered: "null, null, now()" }],
    ["a delivery note on a pending order", { note: "'80 delivered', null" }],
    ["an invoice no. on a cancelled order", { status: "'cancelled'", note: "null, 'INV-1'" }],
    ["a delivery note over 300 characters", { status: "'delivered'", delivered: "gen_random_uuid(), 'Atharv', now()", note: `'${"x".repeat(301)}', null` }],
  ])("orders: refuses %s", async (_, over) => {
    expect(await dbError(asApp(t, order(over)))).toMatch(/check constraint/);
  });

  it("orders: a delivered order with who, when, a note and an invoice no. is fine", async () => {
    expect((await asApp(t, order({ ref_no: "70", status: "'delivered'", delivered: "gen_random_uuid(), 'Atharv', now()", note: "'all delivered', 'INV-7'" }))).rowCount).toBe(1);
  });

  it.each([
    ["quantity 0", { quantity: "0", line_total: "0" }],
    ["quantity over 100,000", { quantity: "100001", line_total: "9000090" }],
    ["a negative rate", { rate: "-1", line_total: "-2" }],
    ["a line total that isn't quantity × rate", { line_total: "100" }],
    ["line 0", { line_no: "0" }],
  ])("lines: refuses %s", async (_, over) => {
    expect(await dbError(asApp(t, line(over)))).toMatch(/check constraint/);
  });

  it("lines: whole quantities only; rates with 2 decimals; each product once per version", async () => {
    expect(await dbError(asApp(t, line({ quantity: "'1.5'", line_total: "135" })))).toMatch(/invalid input syntax for type integer/);
    expect((await asApp(t, line({ line_no: "1", sku: `'${ids.sku500}'`, quantity: "3", rate: "33.33", line_total: "99.99" }))).rowCount).toBe(1);
    expect(await dbError(asApp(t, line({ line_no: "2", sku: `'${ids.sku500}'` })))).toMatch(/unique|duplicate/);
    expect(await dbError(asApp(t, line({ line_no: "1" })))).toMatch(/unique|duplicate/);
  });

  it("events: cancelling and undoing Delivered need a reason (3+ characters); an invoice no. only on a delivery", async () => {
    for (const kind of ["cancelled", "undelivered"]) {
      expect(await dbError(asApp(t, event(kind, null))), kind).toMatch(/check constraint/);
      expect(await dbError(asApp(t, event(kind, "  ok "))), kind).toMatch(/check constraint/);
    }
    expect((await asApp(t, event("cancelled", "Customer changed mind"))).rowCount).toBe(1);
    expect(await dbError(asApp(t, event("changed", null, "INV-1")))).toMatch(/check constraint/);
    expect((await asApp(t, event("delivered", "80 delivered, 20 next trip", "INV-000123"))).rowCount).toBe(1);
    expect(await dbError(asApp(t, event("shipped", null)))).toMatch(/check constraint/);
  });

  it("rates: one per product per plant, no negative default, a unit of 1-20 characters", async () => {
    const rate = (sku: string, unit: string, def: string) =>
      `insert into order_capture.product_rates (tenant_id, sku_id, unit, default_rate, updated_by) values ('${t}', ${sku}, ${unit}, ${def}, gen_random_uuid())`;
    expect(await dbError(asApp(t, rate(`'${ids.sku500}'`, "'box'", "100")))).toMatch(/unique|duplicate/);
    expect(await dbError(asApp(t, rate("gen_random_uuid()", "'box'", "-1")))).toMatch(/check constraint/);
    expect(await dbError(asApp(t, rate("gen_random_uuid()", "'  '", "1")))).toMatch(/check constraint/);
    expect((await asApp(t, rate("gen_random_uuid()", "'jar'", "null"))).rowCount).toBe(1); // no default rate: typed on each order
  });
});
