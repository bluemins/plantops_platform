

### 2026-10-24 — WhatsApp reorder reminders (WhatsApp Step 4, v0.31.0)
Design `docs/WHATSAPP_BUILD_PLAN.md` section 9 (owner "build" 2026-10-24); pilot rules: contract checklist 6.
**Order Capture sends the reminder itself** (owner's choice over the delivered-event design of contract 3.5): no event
outbox, no event secret, no 15-minute job.
- **Migration `0005_reminders.sql`** (approved): `customer_consents` (append-only; newest row = the answer; sources
  bot_after_order / staff_phone / whatsapp_stop / whatsapp_start / reminder_button; wording `optin-v1`; kept forever),
  `reminder_groups` (append-only, one per customer), `customer_messages` kind `reorder_reminder`, status `skipped` +
  `skip_reason`. `order_app` SELECT + INSERT on the new tables; `reminder_tenants()`.
- **`src/server/consent.ts`:** newest answer; the same answer twice writes nothing; a stop needs a yes first.
- **Staff tick** (Customers → Edit, owner + Order desk, access row `consent`): consent row `staff_phone` + Recent
  changes line; the list shows a "Reminders" tag.
- **Bot API** `POST /api/bot/v1/consent`: source decides the possible answers; a yes needs the customer switched on;
  START only restores a WhatsApp stop (never a first yes, never a staff untick); unknown phone = `recorded: false`.
  Context answer + `reminders`, `reminders_on`.
- **`src/server/reminders.ts`** + `POST /api/cron/reminders`: orders delivered 15 India days ago (catch-up 2 days, from
  the pilot start); checked in order: pilot over, customer off, no consent, newer order, a reminder in the last 14 days,
  pilot full, holdout (30 %, drawn once), budget. The row is written `pending` before Twilio is called; never retried.
  Template `{{1}}` name, `{{2}}` "5 box Bluemins 1L, …". A Twilio 4xx stops the plant's reminders for this pilot +
  kind `order_capture.reminder_failed` (owners, phone + bell).
- **The thank-you sender only sends thank-yous** (`sendPending` filters on kind).
- **`/reminders` page** (access row `reminder_pilot`: owner, support): settings, groups, due / sent / skipped by reason,
  ordered again within 7 / 14 days per group (the reminded order itself excluded), opt-outs of pilot customers, cost,
  the stop rules.
- **Settings:** `ORDER_REMINDERS`, `REMINDER_PILOT_START`, `REMINDER_PILOT_CUSTOMERS` (100), `REMINDER_COST_PAISE`
  (100), `REMINDER_BUDGET_PAISE` (50000); `reminder_content_sid` in the plant's `TWILIO_WHATSAPP_SENDERS` entry.
- **Made while building:** an unreachable Twilio marks that reminder failed (not retried, as the thank-you's "late is
  worse than none"); the "no open complaint" check is not in the pilot (no module-to-module lookup yet).
- **Tests:** Order Capture 343 (+23: `test/reminders.test.ts`, access rows, append-only and isolation guards).

### 2026-10-25 — Broken WhatsApp / bot settings are loud (v0.31.3)
**Why:** on 2026-10-24 `TWILIO_WHATSAPP_SENDERS` on the live copy was replaced by the fragment
`"reminder_content_sid": "HX…"` (the build plan said "add … to the entry"). `senderFor` returned null, so the thank-you
tick box vanished and reminders were off, with only a log line. Found by the owner 2026-10-25.
- **`src/server/thanks.ts`:** `readSender` reads the plant's entry once and names what is wrong: not JSON / not an
  object, the plant's `from` or `content_sid` missing or invalid, Twilio account missing, `reminder_content_sid` not
  `HX…` (thank-you keeps working), the same template twice. `whatsappProblem(tenant)` for pages,
  `whatsappSettingsProblem()` for every plant (for `/health`). A plant not listed is not a problem (not set up).
- **Order page:** a red note above "Mark delivered" for whoever may deliver: "The WhatsApp thank-you is off: the
  WhatsApp settings are broken" + the reason. **Reminder pilot page:** the same in red; "Not sending" names it.
- **`src/server/bot.ts`:** `botKeysProblem()` for a broken `ORDER_BOT_KEYS`.
- **`/health`:** `warnings: [...]` (both of the above); still 200, since the app itself works. **Check it after any
  Railway variable change** on `order-capture`.
- No migration; platform and SSO token unchanged.
- **Tests:** Order Capture 355 (+12: the exact 24 Oct fragment and each other broken shape, another plant's broken entry
  only in `/health`, the order view, `/health` warnings).

### 2026-11-01 — Brand tags on orders (v0.32.0)
**Asked by the owner 2026-11-01:** all orders are in one list; a tag per order showing the brand (Bluemins / Mr.Charge /
Hemex), set by the owner or guessed. Owner chose: set on Rates (migration approved), plus brand chips and brand totals.
- **Migration `0006_product_brand.sql`** (approved by the owner): `product_rates.brand` (null = guessed, `''` = no brand,
  ≤ 30, trimmed) + UPDATE on that column only. Still no DELETE; nothing else changes.
- **Guess** (`src/lib/brand.ts`): the product name's words before its size ("Mr.Charge 5L" → Mr.Charge, "Bluemins (1 L
  × 12)" → Bluemins); none when the name starts with the size.
- **Rates:** a Brand box under each product, filled with the brand in use (the guess too); the same text back saves
  nothing, an emptied box = no tag. Audited ("brand Jar → Mr.Charge" in Recent changes).
- **Order list:** coloured tags next to the customer name (one per brand in the order's current lines; the same brand
  always has the same colour); chips "All brands · Bluemins · Mr.Charge …" when the plant has 2+ brands (`?brand=`,
  kept by the search and the tabs; Select all / WhatsApp copy work on the filtered list). Everyone who reads the list
  sees tags (a brand is not an amount).
- **Owner's pending summary:** "By brand" table (orders, quantity per unit, amount) above "By product"; "No brand" row
  for products without one; shown only when some product has a brand.
- **CSV:** a `Brand` column at the end (existing columns unchanged).
- The brand belongs to the product, not the order: changing it on Rates changes the tag on old orders too.
- **Not done:** tag on the order page itself and in the WhatsApp copy text.
- **Tests:** Order Capture 367 (+12 `test/brand.test.ts`; list summary / CSV tests updated).

### 2026-11-01 — Dates follow the tab (v0.35.1)
**Reported by the owner 2026-11-01:** Delivered with From = To = today showed only 2 orders. The dates filtered by the
day an order was **entered** on every tab, so orders entered earlier and delivered today were left out.
- Now: Pending by the day entered, Delivered by the day delivered, Cancelled by the day cancelled (India date of
  `status_changed_at`, the same time the list is sorted by). The first date box says which: "Entered from" /
  "Delivered from" / "Cancelled from" (`DATE_LABEL` in `src/server/list.ts`).
- No migration; platform and SSO token unchanged. Tests: Order Capture 368 (+1 in `test/list.test.ts`).

### 2026-11-04 — Phone calls Phase 1: the Delivery staff role (platform side; part of v0.36.0, not deployed)
Plan `docs/CALLS_PHASE_PLAN.md` (owner, 2026-11-04).
- **Platform migration `0021_delivery_staff.sql`:** role `delivery_staff` ("Delivery staff") for Order Capture. No new
  table, no grant change, SSO token unchanged.
- **`packages/types`:** in `ROLE_MODULE` (works in Order Capture only); `NO_ALERT_TICK_ROLES` makes `getsAlertsIn`
  false for it (Order Capture's other alerts carry amounts); `DESK_ROLES.order_capture` (their tile asks for the `desk`
  numbers); kind `order_capture.call` "Customer called" (`roles: ["delivery_staff"]`, `noOwners`; nothing sends it
  until Phase 2). Plant staff rules unchanged.
- **Platform:** label, role button "Order Capture · Calls only", Permissions "Delivery staff · Calls only" with 🔔 (they
  do get "Customer called", like a Supervisor's alerts), no "Gets alerts" tick box (form and API 400), tile line
  "Calls", single-module landing. `kindsFor`: a kind for named roles is now offered to those roles only, so Order desk
  doesn't see "Customer called" (Attendance's two such kinds unchanged).
- **Order Capture guard:** `whoFor` gives `desk` for Order desk only, so a Delivery-staff-only person is refused here
  until Phase 2 adds `Who = "delivery"`.
- **For Phase 2 / 4 to settle:** Delivery staff + Plant staff loses the orders view (`viewOnlyIn` is false once someone
  works in the module); Delivery staff + Order desk gets the `desk` numbers and the "Calls" tile line.
- **Tests:** platform 398 (+4 Delivery staff in `test/order-capture.test.ts`, +2 in `test/permissions.test.ts`), auth
  70 (+3), Order Capture 368 (`whoFor` checks added). Typecheck and both builds pass.

### 2026-11-04 — Phone calls Phase 2: database, phone key, recording calls (part of v0.36.0, not deployed)
Plan `docs/CALLS_PHASE_PLAN.md`. Decided by the owner today: **Delivery staff + Plant staff = Calls only**; **a new
caller's number is shown in the alert** (the only Order Capture alert with a customer number).
- **Migration `0007_calls.sql`** (shown and approved): `call_events`, `call_attended`, `ignored_number_changes`; FORCE
  RLS, `order_app` SELECT + INSERT only; no existing table changed. Extra checks: phone = 10-digit mobile / landline
  digits / `hidden`; a missed marks only a ring of the same plant; new customer needs a customer, wrong number none;
  a listed number needs a label, never `hidden`.
- **`src/server/calls.ts`:** `ORDER_CALL_KEYS` parsed like `botKeys()` (broken → off + `/health` warning); `occ_` keys;
  ring rules (incoming = ring; missed marks the newest unmarked incoming within 3 min, else its own ring; same number
  + event within 60 s = repeat, 200); a listed number is dropped before anything is stored (200 `{ ignored: true }`);
  advisory lock per plant + number. Errors, limits and the plan check reuse the bot's (`bot.ts` now exports
  `BotError`, `errorResponse`, `limit`, `checkPlant`).
- **`POST /api/calls/v1`:** outside the login proxy (matcher `api/calls/v1$`: exactly that address, so Phase 3's
  `/api/calls/*` stay behind the login; `test/proxy.test.ts`). 30 events / minute per key, 10 refused keys / minute per
  address, body ≤ 1 KB.
- **"Customer called"** (`callNotification` / `sendCallAlert` in `notify.ts`): Delivery staff from `kit.contacts` (not
  owners), `also_user_ids` + `only_listed`; first ring of a waiting number, again only 10 min after the last alerting
  ring ("· rang N times"), worked out from stored rings. Platform unreachable → outbox. If the contact list can't be read
  at all (no cached copy), the alert is skipped and logged.
- **Access:** `Who = "delivery"` (also with Plant staff / Order viewer; Order desk and owner win); `calls_view`,
  `calls_attend`, `calls_numbers`; every order / customer action refuses them ("Delivery staff work in Calls only.").
  `/` still says "no access" for them until the Calls page (Phase 3).
- **Key script:** `pnpm --filter order-capture call:key <plant uuid> [label]` prints the key once and the complete
  `ORDER_CALL_KEYS` value (adds to the current value when it is set in the shell).
- **Found while checking:** an Odisha landline (`0674 …`) reads as a mobile under the shared `normalisePhone` rule
  (area codes 06xx); tel:+91… still dials it. Left as is (shared with the customer list).
- **Verified on `pnpm dev`** (plant 002 with Order Capture on only for the check, a temporary Delivery staff person, a
  test key in the process environment only; all removed): 401 without / with a wrong key, 201 incoming, 200 repeat,
  missed joined its ring, hidden number, 400 unknown field, `/api/calls/attend` still 401 (login), a listed number
  stored nothing; the Delivery staff person's bell had both alerts, nobody else got one. Phase 1 seen working here too.
- **Tests:** Order Capture 421 (+53: `test/calls.test.ts`, `test/proxy.test.ts`, access table, RLS / append-only
  guards with the three tables).

### 2026-11-04 — Phone calls Phase 3: Calls tab, Attended, "Not an order number" (part of v0.36.0, not deployed)
Plan `docs/CALLS_PHASE_PLAN.md`, mock-up screen 4. **No migration**, no grant change, SSO token unchanged.
- **`src/server/calls-tab.ts`:** `callsTab` (waiting numbers oldest first, max 200; rings in India time with missed
  marked; known customer or "New number"; last delivered order as products × quantities, no rates or amounts; Attended
  today with rings covered, who and when; today's calls / numbers), `attendCall`, `ignoredList`, `setIgnored`,
  `waitingCount`.
- **Attended:** covers that number's waiting rings up to the newest one (worked out on the server, so the page sends
  only the number); a later ring is waiting again. Known customer → never renamed; new Indian mobile → name + place
  through `insertCustomer` (new, shared with the customer list: `on conflict do nothing`, so a phone added meanwhile is
  linked, never a second customer); "Wrong number, don't save"; landline / hidden → Attended only. Nothing waiting any
  more → 409 "Already attended by Raju at 10:33". Uses the phone address's per-number lock (`lockNumber`).
- **"Not an order number":** `/calls/ignored` (owner writes, support reads: `calls_ignore`, `view_ignored`), the card's
  "Not a customer, never show again" (owner only), numbers in any spelling, hidden refused, label 1–40; listed numbers
  and their earlier rings left out of the Calls tab and counts until Remove. "This is customer …" warning.
- **Audit:** `call.attended`, `call.attended_new_customer`, `call.wrong_number` are kept out of Recent changes (one per
  call); a saved caller is its `customer.add` line ("… from a phone call"); `ignored.add` / `ignored.remove` are shown.
- **Screens:** `/calls` (30 s refresh with `router.refresh()`, typed names kept), "Orders | 📞 Calls" switch with the
  waiting count for owner, Order desk and support; Delivery staff: `/` → `/calls`, no switch, other pages send them
  back to Calls. Support access names "Calls" / "Not an order number".
- **Verified on `pnpm dev`** (plant 002 with Order Capture on only for the check; temporary owner, Order desk, Delivery
  staff and customer; test key; Order Capture session cookies signed with its own key, re-checked by the live
  platform; headless Chromium at 390 px, no sideways scroll; all removed after): Raju's `/` → `/calls`; a known
  customer's incoming + missed as one missed ring; new number with name + place saved as customer; landline and
  hidden; owner's switch and "never show again" (landline gone from Calls and counts, on the list page); two taps at
  once → one saved, the other 409; Order desk refused on the list, Raju refused adding a customer. Fixed while checking:
  the hidden-number card's button now spans the card (no 📞 to call).
- **Tests:** Order Capture 443 (+22: `test/calls-tab.test.ts` and access rows for the two new actions). Typecheck and build pass.

### 2026-11-04 — Phone calls Phase 4: calls numbers, tiles, support (part of v0.36.0, not deployed)
Plan `docs/CALLS_PHASE_PLAN.md`, mock-up screen 5. **No migration**, platform and SSO token unchanged.
- **`/calls/numbers`** (`src/server/calls-numbers.ts`, owner + support, `calls_numbers`): Today / This week (from
  Monday) / this month / picked dates (≤ 92 days; anything wrong = today), India days. Calls, missed, numbers,
  attended, waiting (attended = an Attended covers the number's last ring in the period, so attended + waiting =
  numbers), new; by day; Rang most (top 10); Attended by (different numbers per person). Definitions on the page.
  Listed numbers left out. Linked from the Calls tab ("Calls numbers").
- **Tiles (`summaryFor`):** owner "N calls today · N waiting" (warn when waiting) instead of "N new today", **only once
  the plant has any call** (plants without the phone keep "N new today"); Delivery staff (`desk`) "N waiting" /
  "Nobody waiting" + "N calls today"; Order desk and viewers unchanged.
- **Support:** Calls, numbers and the list read-only, views logged ("Calls numbers" in `describeView`).
- **Verified on `pnpm dev`** (plant 002, temporary owner / Order desk / Delivery staff with platform sessions, test key,
  calls by curl; dev's Order Capture address pointed at localhost for the check and put back; all removed): tiles
  through the platform's `/api/launcher/summary/order_capture` — owner "No pending orders · 3 calls today · 3
  waiting", Delivery staff "3 waiting · 3 calls today", Order desk "No pending orders"; the numbers page at 390 and 1280
  px (no sideways page scroll; the by-day table scrolls inside its box on a phone).
- **Tests:** Order Capture 455 (+12: `test/calls-numbers.test.ts` with the mock-up's worked day, `test/summary.test.ts`).

### 2026-11-06 — Sales ledger tables + Import from Zoho (L2 + L3, v0.38.0)
Plan and decisions: `docs/ZOHO_IMPORT_PHASE_PLAN.md`. Migration `0008_ledger.sql` (approved): `zoho_imports`,
`zoho_contacts`, `bills`, `bill_lines`, `payments`, `payment_allocations`, `bill_adjustments`; FORCE RLS; `order_app`
SELECT + INSERT, UPDATE only on `zoho_contacts (customer_id, mobile, mobile_typed, updated_at)`, `bills (order_id,
zoho_gst_invoice_no, cancel columns)`, `payments (cancel columns)`; no DELETE. One open bill per order (partial unique
index); numbers unique per plant; a bill / payment belongs to exactly one customer or Zoho contact.
- **Money rules:** `src/lib/ledger.ts` (paise): `billDue`, `billStatus`, `paymentUnused`, `ledgerTotals`,
  `allocatePayment` (ticked bills or oldest first, rest = advance), `useAdvances`, `orderLedgerStatus` (Closed),
  `statement` (running balance, opening before a range). Nothing stored.
- **Import:** `src/lib/zoho-import.ts` (readers + `planImport`), `src/server/zoho-import.ts` (preview / confirm,
  fingerprint, refuses unless every due matches Zoho), `POST /api/zoho-import/{preview,confirm}`, page
  `/customers/zoho` (owner; access row `zoho_import`). Imported bills always point at the Zoho contact; the contact
  points at the customer (so adding a phone later moves its bills). Zoho bills keep Zoho's invoice id as
  `zoho_invoice_id`; an opening balance uses `ob:<contact id>` and number `OB-<contact id>`.
- **Made while building:** contacts' **opening balances** (12 at plant 001, ₹20,936; 11 payments "Customer opening
  balance") become bills, not found in the plan before; place from the brackets in the Zoho name (Zoho has no billing
  city for plant 001); order matching window 1 day before to 3 days after delivery (no delivered order at plant 001 has
  a typed invoice no.); Zoho's leading apostrophe on mobiles stripped; the Zoho rate is **not** imported to Rates.
- **Plant 001 (real files, dry run against live data, read-only):** billed ₹33,97,724.12 (incl. ₹20,936 opening
  balances), received ₹32,93,400.02 (2 drafts, ₹1,500, skipped), due ₹1,04,896.26 = Zoho, 0 mismatches, 33
  adjustments ₹6,892.84; 262 contacts linked, 382 new customers, 460 no phone yet; 42 of 86 delivered orders linked, 44
  to check. Real files through the real import into the test database: preview 0.1 s, confirm 0.8 s (2 MB request).
- **Changed the same day (owner: "I can do the match ... do not miss anything"):** the import never creates customers;
  it links a contact only when exactly one Zoho contact has a mobile already in the customer list (plant 001: 224
  linked, 880 to match). **Match screen** `/customers/match` (`src/server/zoho-match.ts`, `src/lib/name-match.ts`,
  `POST /api/zoho-match`; access row `zoho_match`, owner): To match / Linked / Your customers without Zoho, name
  suggestions (titles and punctuation dropped, place in brackets compared separately, score ≥ 0.5), link / unlink /
  new customer (409 when the mobile is already a customer). Mock-ups: https://claude.ai/artifact/31f4BLeKyxsT6azMdE62CQ
- Tests: Order Capture `ledger.test.ts`, `ledger-db.test.ts`, `zoho-import.test.ts`, `zoho-match.test.ts`, guards.

### 2026-11-06 — Bills and payments in daily use (L4 + L5, v0.39.0)
`src/server/ledger.ts` (account, lists, bill, makeBill, receivePayment, cancelBill / cancelPayment with reversing
allocation rows, setGstInvoice, CSV rows, `openBillNumber` for the Undo-delivered guard); pages `/bills`, `/bills/[id]`,
`/payments`, `/customers/[id]`, `/customers/z/[id]` (shared `src/app/account-view.tsx`), forms in
`src/app/ledger-forms.tsx`; order page bill box + Make bill; Delivered list "Closed" (`ListRow.closed`, only for people
who see amounts). Access rows `ledger_view` (owner, desk, support), `bill_make` / `payment_receive` (owner, desk),
`bill_cancel` / `payment_cancel` / `ledger_export` (owner). Notifications `order_capture.payment`,
`order_capture.bill_cancelled`, `order_capture.payment_cancelled` (bell). Tests `ledger-actions.test.ts` (12).
- **Made while building:** a bill's date is the day it is made; due date defaults to the same day (owner can pick later);
  bills keep the order's lines at its current version (HSN from the product); an advance is used by the next bill
  automatically, oldest payment first; a cancelled bill frees its payments as advance (it is not re-applied to other
  bills automatically: the next payment / bill does that).
- **Next Zoho Books features (owner to order):** credit notes; receivables aging (0–30 / 31–60 / 61–90 / 90+ days) and
  sales by customer / product; payment reminders (WhatsApp / bell for overdue bills); a bill without an order (walk-in);
  recurring bills; sending bills to Zoho for GST (send queue, decision 4.9).
- **v0.39.1 (owner, same day):** the plant's totals (Bills "Still due / Overdue", Payments "Received") are owner +
  support only (`ledger_totals`); `billsList().summary` / `paymentsList().total` are null for Order desk.

### 2026-11-06 — Accounts role (v0.40.0)
Owner: only people with **Accounts** see the Bills section. Platform migration `0025_accounts_role.sql`; `accounts` in
`ROLE_IDS` / `ROLE_MODULE` (works in Order Capture, so it can be ticked for its alerts). Order Capture: `Who` gains
`accounts`; `OcUser.also` carries Accounts for someone who is also Order desk (`can()` checks both). Access:
`read`, `see_amounts`, `view_customers`, `ledger_view`, `bill_make`, `payment_receive` for Accounts; Order desk loses
`ledger_view`, `bill_make`, `payment_receive` (plain refusal "Bills and payments need the Accounts role. Ask the owner.").

### 2026-11-07 — Make bill with Zoho-like fields, GST bills, GST invoices to make (B2–B4, v0.42.0)
Owner 2026-11-07 (plan + mock-ups: `docs/BILL_FIELDS_PHASE_PLAN.md`). Migration `0009_bill_fields.sql` (approved):
bills gain terms, salesperson_id, vehicle, reference_no, private_note, needs_gst, gstin, place_of_supply,
tax_inclusive, cgst / sgst / igst (= tax_total for PlantOps bills), sent_to_zoho_at / by / by_name (the only new
UPDATE); bill_lines.taxable; customers.gstin / state_code (UPDATE); new `bill_settings` (one row per plant, FORCE RLS,
no DELETE). Code: `src/server/bill-make.ts` (form data, makeBill, settings, gstQueue, zohoCsvRows); money rules
`billAmounts` / `dueFromTerms` in `src/lib/ledger.ts`.
- **Decided by the owner:** salesperson and vehicle are separate fields on the main form (no "delivered by"); GST tick
  on by itself when the customer has a GSTIN; rates include GST by default, changeable per bill; product GST rates set
  by hand on PlantOps Products (never from Zoho items); one screen for the ticked bills, then export.
- **Made while building:** salespeople = owners + people with an Order Capture role (the alert-contacts list; no
  platform change), stored as id + name; the bill's discount is shared over the lines before GST (Zoho's "discount
  before tax"), the last line taking left-over paise; inclusive GST: taxable = amount ÷ (1 + rate) rounded, CGST
  rounded, SGST = the rest; bill date between the delivery and today; the customer's GSTIN / state follow their latest
  GST bill; the Zoho file's rows are drafts with Invoice Number = the B-number and Subject "PlantOps B-…"; "new" marks
  bills sent once (who / when), "again" re-downloads sent ones; support sees the list, can't download; Order desk
  sees nothing (Bills are Accounts + owner since v0.40.0); private note shown only to people who make bills.
- Tests: Order Capture 626 (+23: `bill-amounts.test.ts` 13, `bill-make.test.ts` 10; guards extended for the new table
  and 11 locked bill columns).
- **Not yet verified:** on screen; a real Zoho import of the file (Invoice Number column and other states' codes).

### 2026-11-07 — Reports: Sales by Item / Customer (v0.43.0)
Owner 2026-11-07 (`docs/REPORTS_PHASE_PLAN.md`, mock-ups linked there). `/reports` (sections; Sales now) and
`/reports/sales/item|customer` with one filter bar (period, break down by month / quarter, salesperson, place,
vehicle, group by, before / with GST), CSV `/api/reports/sales/<kind>?…` and print. Rules: `src/lib/report.ts` (pure);
data: `src/server/reports.ts` (bill lines of the period; PlantOps + Zoho bills; cancelled and `ob:` bills left out;
row per `sku_id`, else Zoho's name). Access row `reports` = owner + support. Summary view `reports` = the owner's
dashboard card (last month's sales, change on the month before).
- **Made while building:** salesperson names compared without case or spaces ("Anmol " = "anmol"), first spelling
  shown; "Not mentioned" / "No …" groups first, then by name, like Zoho; rows biggest first; quarters are Indian FY
  quarters (Q1 Apr–Jun); a month without sales shows 0; group by customer isn't offered on Sales by Customer; place =
  the PlantOps customer's place (an unmatched Zoho contact: "No place (Zoho contact not matched)"); "with GST" = the
  line before GST + its GST; a salesperson name on Sales by Customer (grouped by salesperson) opens Sales by Item.
- Tests: Order Capture 651 (+21: `report-lib.test.ts` 16, `reports.test.ts` 4, access row 1), platform 424.
- **Not yet verified:** on screen; the owner's check against Zoho's Oct 2026 Sales by Item by salesperson.

### 2026-11-07 — Customer page like Zoho + owner's Customers card (Part 1, v0.44.0)
Plan `docs/CUSTOMER_PAGE_PHASE_PLAN.md`; mock-up https://claude.ai/artifact/NcJtuLX74cmspbpZU5vgzx.
- `src/app/account-view.tsx`: tabs Overview / Transactions / Orders / Statement (`pickTab` in `src/lib/customer-page.ts`;
  old `bills` / `payments` links → Transactions; no tab → Overview). Same page for an unmatched Zoho contact.
- `account()` (`src/server/ledger.ts`) also returns the customer's GSTIN / state / added by, the linked Zoho contacts'
  details, `billed_6m`, each payment's `for_bills` and `timeline` (bills, Zoho invoices dated by their bill date,
  payments, cancellations, `customer.add/update/reminders`, `zoho.match/unmatch` audit rows; newest 50).
- Transactions filters are links (`bs` = all / due / paid / cancelled, `ps` = all / received / cancelled); "Due" = due,
  partly paid and overdue. Tables on PC, the old cards on phones (payment Cancel stays on both).
- Statement quick ranges: this month, previous month, this quarter (Apr–Jun …); plant name + GSTIN from branding (the
  plant's address isn't in the branding answer yet).
- Summary view `customers` (`src/server/summary.ts`): active customers · due (> 0) and how many owe (a Zoho contact
  counts with its customer) · Zoho contacts not matched.
- **Made while building:** Contact box shows the mobile as text (the tap-to-call is in the heading); the card says
  "Zoho contacts to match" rather than "no phone yet" (unmatched contacts are what the owner can act on).
- Verified on `pnpm dev` (plant 002 with Sales switched on for the check, one example customer with two Zoho invoices +
  payments and one PlantOps bill; headless Chromium at 390 / 1280 px; all removed afterwards): Overview, Transactions,
  Statement, the dashboard's Customers card with live numbers.

### 2026-11-07 — Customer page Part 2 + GST details (v0.45.0)
Migration `0010_customer_details.sql` (owner approved): customers + 11 optional columns (GST details, contact, delivery,
terms) with column UPDATE (+ `phone`, `phone_typed`, D3); bills + `bill_to_name` / `bill_to_address` / `gst_treatment`
(GST bills only, check; no UPDATE); `customer_comments`, `customer_persons` (UPDATE `active` only), `customer_locations`
(set / clear rows; accuracy ≤ 150 m; source phone / map_link / field_visit).
- `src/server/customer-details.ts`: Edit (`updateCustomerDetails`: a GSTIN fills the state + "registered" when empty; new
  mobile needs a reason, 409 if another customer has it), comments, persons, `saveLocation` / `clearLocation`,
  `shopSearch` / `shopView`. Access rows: `customer_edit`, `customer_comment` (owner); `location_view` / `location_save`
  (owner, Order desk, Accounts, Delivery staff; support views); `location_clear` (owner, Order desk).
- A pasted Maps link: numbers, `?q=` / `query=` / `ll=`, `@lat,lng`, `!3d!4d` (`parseMapPosition`); a
  `maps.app.goo.gl` / `goo.gl` short link is opened by the server (redirect header only, 3 s, those hosts only).
- Make bill (`bill-make.ts`): GST details from the form or the customer (else the linked Zoho contact's name, one with a
  GSTIN first); registered business = GSTIN; needs address, city, PIN; saved back on the customer; bill-to copy on the
  bill (address on lines: street / city / PIN). Zoho CSV: Customer Name = bill-to name (older bills: calling name),
  billing columns at the end.
- `/shops`, `/shops/[id]` for Order desk / Accounts / Delivery staff (Calls → Shop locations; customer list "📍 Location"
  for Order desk). Delivery staff still can't open the customer page (redirect to Calls).
- **Made while building:** the Edit form spans the full width above the Overview boxes; the comment count on the tab;
  changed-field names in the timeline in the form's order; validation errors from these functions are plain 400s.
- **Not yet confirmed:** that Zoho's invoice import takes the Billing columns (check with one import; Zoho also keeps the
  address on its contact).
- Verified on `pnpm dev` (plant 002 with Sales on for the check; a customer linked to a Zoho contact and a delivered
  order; headless Chromium with a faked GPS fix; all removed afterwards): Edit + save, Save my location here (±18 m),
  Comments, Make bill's GST details filled from the customer, Delivery staff's Shop locations at 390 px and refused on
  the customer page.

## 2026-11-07 — v0.45.1: link all Zoho contacts with no mobile to one customer
- Owner: staff can't take a payment on an unlinked Zoho contact (Receive payment is per customer). Plant 001's contacts
  without a usable mobile (~346) all go to "Retail Customer" 7999293831.
- `link_no_mobile` in `src/server/zoho-match.ts` (access `zoho_match`, owner): `insertCustomer` finds the customer by
  mobile or adds it; one UPDATE links every contact with `customer_id` and `mobile` both null; one `zoho.match` audit
  row per contact (`no_mobile_bulk: true`) so the customer timeline lists each and each can be unlinked alone.
  Contacts with a mobile (incl. shared mobiles) are left to match by hand. No migration.
- Card on Match → To match with a confirm. Not plant-specific: the owner types the mobile / name / place.
- Tests: `test/zoho-match.test.ts` (+1: owner only, bad mobile, new then reused customer, only no-mobile unlinked).

## 2026-11-07 — v0.45.2: "Link by mobile" on the Match screen
- Owner: "build the Link by mobile button" (unmatched contacts block payments). `link_by_mobile` in
  `src/server/zoho-match.ts`; the rule in `src/lib/by-mobile.ts` (`byMobilePlan`, used by the card's counts and the
  server): mobile = a customer's → link; mobile on only this one unmatched contact → `insertCustomer` (`customerName`,
  `placeFromName`) + link; mobiles shared by several unmatched contacts stay. One `zoho.match` audit row per contact
  (`by_mobile_bulk: true`). No migration.
- Plant 001 before the press (live, read-only): 525 to match = 102 + 343 + 80 shared.
- Tests: Sales 695 (+1).

## 2026-11-07 — v0.45.3: Link by mobile takes shared mobiles too
- Owner: "first take all to PlantOps and then have a strategy to merge the contacts". `linkByMobile` links every
  unmatched contact with a mobile, newest bill first (`newestFirst` in `src/lib/by-mobile.ts`): the first contact of a
  mobile no customer has becomes the customer (its name, place from the brackets), the rest with that mobile are linked
  to it. `byMobilePlan` now counts toCustomer / toNew / sharedContacts / sharedMobiles for the confirm box.
- Plant 001 (live, read-only, before the press): 80 contacts on 34 mobiles (71 billed; e.g. DM Sanskruti / DM Sankruti
  (Pada), Mohini / Maheswari Hotel on one phone). Merge strategy still to agree with the owner.
- Tests: Sales 696.

## 2026-11-07 — v0.45.4: WhatsApp thank-you only for chosen brands
Owner 2026-11-07: no "Send a WhatsApp thank-you" tick for Mr.Charge orders, only Bluemins (1 L / 500 ml / 250 ml).
Generic, config only (no migration, no plant name in code): the plant's `TWILIO_WHATSAPP_SENDERS` entry takes an
optional `"thanks_brands": ["Bluemins"]`. The tick box shows only when at least one product of the order's current
lines has one of those brands (the brand on Rates, else guessed from the name; any letter case), so a mixed
Bluemins + Mr.Charge order still gets it. Other orders show "No WhatsApp thank-you for this order: it is sent only
for Bluemins orders."; `send_thanks` on them is refused (400). Left out = every order (as before). A broken list
(not a list of brand names) turns the thank-you off for every order and is named on the order page and `/health`.
Reminders are unchanged. Tests: `test/thanks.test.ts` (+4).

## 2026-11-07 — v0.46.0: Marketing staff
Owner 2026-11-07: Marketing staff see customers with amounts and edit their details (the mobile too, after "allow the
marketing staff to update the mobile number"); GST details and payment terms stay owner-only; no orders.
- Platform migration `0027_marketing_staff.sql`; `marketing_staff` in `ROLE_MODULE` and `NO_ALERT_TICK_ROLES`.
- Access table: `Who = "marketing"`; new actions `account_view` (one customer's / Zoho contact's page, a bill's page,
  statement CSV; `ledger_view` is now only the Bills section) and `customer_details` (every field but GST details and
  payment terms, incl. the mobile; contact persons); `customer_edit` (owner) = GST details, payment terms, pasted Maps link.
  `updateCustomerDetails` refuses a changed owner-only field (403) and accepts it sent back unchanged.
- `whoFor`: owner > Order desk > Accounts > Marketing staff > Delivery staff > viewers; `also` adds marketing to Order
  desk / Accounts and delivery to Marketing staff. Marketing staff + Order viewer sees no orders.
- `account()` returns no orders to anyone without `read`; the Orders tab and order links are hidden for them.
- Home `/` redirects Marketing staff to `/customers` (with a Shop locations link); a bill's back link goes to the customer.
- Tile: summary view `marketing` (`summaryViewFor` on the platform when they hold no order role): customers, added in 7
  days, without a saved shop location. Not `customers`: that has the plant's money due (plant totals are owner-only).
- Made while building: Marketing staff can't tick "Agreed to WhatsApp reminders" (consent stays owner / Order desk).
- Tests: access (+ Marketing staff), customer-details (+5), summary (+1); platform permissions / tile view.

## 2026-11-07 — v0.47.0: "Buying & paying" on a customer's page
Owner 2026-11-07 (plan agreed in chat; bill value for the chart; "Due to reorder" list = next release). A card at the top
of a customer's (and an unmatched Zoho contact's) Overview tab. Rules in `src/lib/customer-insights.ts` (pure, worked out
when the page opens, nothing stored); facts gathered by `buyingAndPaying` in `src/server/ledger.ts`; card
`src/app/buying-paying.tsx`. No migration; SSO token unchanged.
- **Pays in:** average days from bill date to the day allocations + adjustments reach the bill's total (an undone
  payment re-opens it), last 12 months (all time with fewer than 3), "usually within" = 80th percentile; paid after the
  due date count; oldest unpaid bill (opening balances count there). **Paying slower / faster:** the last 3 bills (paid,
  or unpaid for longer than usual) against the others: ≥ 7 days and ≥ 1.5× (slower) / ≤ 0.67× (faster).
- **Orders every:** a purchase = a day with a bill or an order not billed yet; the middle gap of the last 13. **Next
  order** = last + gap (needs 3): ahead / due (within max(2, 30 %)) / late / "may have stopped" (> max(60, 3 × gap)).
- **Usual order:** products in at least half of the last 5 purchases, middle quantity. **Stopped buying:** in ≥ 3 and
  ≥ 40 % of the 10 purchases before the last 3, none in the last 3. Zoho lines without a product link count as the
  product with the same name.
- **Bills per month** April–March with last year's pale bars and a year picker (`?fy=2025`); this FY so far vs the same
  days last year; customer since; average bill (whole rupees, last 12 months).
- Left out everywhere: cancelled bills, Zoho opening balances (OB-…), ₹0 bills. Marketing staff: only bills count (they
  never see orders).
- Phones: the three boxes, the trend and the chart show; the rest is under "More". On a PC it's all open.
- Tests: `test/customer-insights.test.ts` (13 new); new checks in ledger-actions (days to pay) and customer-details (Marketing staff: bills only). Checked on `pnpm dev` (plant
  002 with Sales switched on for the check, a temporary customer with 77 sample bills; headless Chrome at 390 / 1280 px;
  all removed afterwards). Not yet seen with plant 001's real Zoho history.

## 2026-11-08 — v0.48.0: free boxes on the order (scheme, "12 + 1 free")
Owner 2026-11-08 ("build it"; plan + mock-ups `docs/FREE_BOXES_PHASE_PLAN.md`). Found on O-0100 (Bikash Kirana): the free
box could only go in the note, so the bill, the Zoho file and every box count said 12 when 13 left the plant.
- **Migration `0011_free_lines.sql`** (approved): `order_lines.free` + `bill_lines.free` (default false, so every saved
  row reads as paid). Order lines: free → `line_total = 0`, else `quantity × rate` (`order_lines_total_check`); unique
  per (order, version, product, free) (`order_lines_product_once`), so a product can be once paid and once free. Bill
  lines: free → `line_total = 0`. No grant change (both SELECT + INSERT).
- **Order form / Change** (`src/app/lines-editor.tsx`): "+ Add free boxes" below the products; a green FREE card with
  a quantity only; the total bar says "+ 1 box free". A free line's rate is what the boxes are worth: the paid line's
  rate for the same product, else the rate it started with, else 0. Any product, the same as a paid one or another.
  At least one paid line (`LinesInput`). Bot orders never send `free`.
- **Shown:** order page (FREE tag, "Boxes to load: 13 box …"), list cards and notifications ("… 1 box free"), history
  ("added … 1 box free", "(free): 1 box → 2 box"), versions, Calls tab's last order, WhatsApp copy ("1 box FREE"; the
  load totals count free boxes), owner's pending summary ("+ 1 free" under the paid quantity; rates and brand units from
  paid lines), order CSV ("Free" column at the end).
- **Make bill:** the free line comes over as is: quantity, rate = worth, discount = quantity × worth, amount 0,
  description "Free" unless typed; no line discount and no share of the bill discount; no GST. Bill page shows it with
  FREE. The Zoho file: its own row (Item Price = worth, Discount Amount = the same).
- **Reports → Sales by Item:** a "Free" column (screen and CSV) only when the period has free boxes; sold quantity and
  amounts unchanged.
- **Left out of:** the customer's last rates, "Buying & paying" (usual order, stopped buying), the bot's "repeat last
  order", the reminder text.
- Old orders unchanged: O-0025, O-0059, O-0063, O-0100, O-0105 have the free box only in the note. O-0100 (delivered,
  no open bill): Undo delivered → Change (+ 1 free Bluemins 1L) → Mark delivered → Make bill.
- Tests: `test/free-lines.test.ts` (15 new); list / brand tests updated for the CSV's Free column and `free_quantity`.

## 2026-11-08 — v0.49.0: Drop Phase 1 (switch, extra phones, login)
Owner 2026-11-08 (plan `docs/CUSTOMER_APP_PHASE_PLAN.md`, mock-ups https://claude.ai/artifact/N3Mz1ucytpBxbJqbje8ypE).
The server side of the Drop customer app's login, plus the staff screens to switch shops on. No app yet (Phase 3).
- **Migration `0012_drop_access.sql`** (approved): `app_access_changes` (Can use Drop + brands, newest row wins),
  `app_phone_changes` (extra phones, newest row per phone wins), `app_login_codes` (HMAC only; UPDATE attempts / used_at),
  `app_sessions` (token SHA-256 only; UPDATE last_seen_at / ended_at / end_reason). FORCE RLS, no DELETE. Two triggers
  (`app_phone_check`) refuse a phone on two shops (extra vs main / extra), with a transaction lock per (plant, phone).
- **Settings** (`src/server/drop/config.ts`): `DROP_APPS` = `{"<app id>": {"tenant_id", "brand"}}` (the app id → plant
  and the brand every shop sees; brands stay data), `DROP_CODE_SECRET` (≥ 32), and `"login_content_sid"` in the plant's
  `TWILIO_WHATSAPP_SENDERS` entry (`thanks.ts` reads it; a bad or reused one is named and only the login goes off).
  Broken settings switch the customer API off and show under `/health` warnings.
- **Staff:** Drop card on the customer's Overview (owner, support) and at `/customers/[id]/drop` (also Order desk, linked
  "Drop phones" on the customer list): Can use Drop, brands (Rates brands minus the main one), main + extra phones with
  last login, Add / Remove (owner + Order desk), Make main (owner: swaps with the customer's mobile, reason, audited as
  `customer.details` + `drop.make_main`; nobody logged out). Customers → **Drop shops** (owner, support): switched-on
  shops and the three pilot numbers. Access rows `drop_view`, `drop_manage`, `drop_phones`, `drop_shops`.
- **An extra phone is the same shop everywhere:** `findByPhone` = main phone, else active extra phone (bot, Calls, New
  order, customer list); `insertCustomer` returns the shop; the upload refuses such a row; the mobile Edit refuses
  another shop's extra phone (and points to Make main for this shop's own).
- **Customer API** (`/api/app/v1/*`, outside the login proxy; header `x-drop-app`): `login/start` (same answer for every
  number; a code only for an active switched-on shop's phone; 3 per 15 min / 10 a day per phone from the database; 20
  per connection an hour; the WhatsApp message goes after the answer), `login/verify` (10 min, single use, 5 wrong tries;
  90-day token `dpt_…`), `logout`, `session` (shop name, phone, brands). A session ends (with the reason) when the shop
  is switched off, the phone removed or the customer switched off. Errors `{ error: { code, message } }`, no-store.
  Logins / codes are audit rows `app.*`, kept out of Recent changes; `drop.*` shown.
- Made while building: the Drop card page for Order desk (the account page shows money, which Order desk doesn't see);
  the main brand in `DROP_APPS` (not in code); Zoho match needed no change (it goes through `insertCustomer`).
- Tests: `test/drop-access.test.ts` (9), `test/drop-login.test.ts` (11); guard lists (rls, append-only, access) and the
  thank-you settings test updated; `calls-tab.test.ts` times kept inside today's India date (failed just after midnight).
- Checked on `pnpm dev` (2026-11-09, plant 002 with Sales switched on for the check, two temporary customers, a fake
  Twilio; headless Chromium at 390 px; all rows removed and plant 002 switched back afterwards): owner switch on, Order
  desk refused the switch (403) but added an extra phone, a clash named ("already the main phone of …"); login start gave
  the same answer for the shop's extra phone, an unknown number and a shop not switched on, with one WhatsApp message
  (login template) to the first; wrong code 401, right code a 90-day token, same code again 401; session showed the
  shop; switching the shop off ended it (401). Screens matched the mock-ups (card on Overview, Add / Make main forms,
  Order desk's card page without Make main, Drop shops with the three numbers, "Drop phones" on Order desk's list).
  Found and fixed: the Drop card ran its four reads at once on one transaction (pg's "already executing" warning); now
  one after another. Dev note: `.env`'s `PLATFORM_URL` is an old LAN address (192.168.1.2); the check used localhost.

## 2026-11-09 — v0.50.0: Drop Phase 2 (customer API for Home)
Owner 2026-11-09 (plan `docs/CUSTOMER_APP_PHASE_PLAN.md` Phase 2). `GET /api/app/v1/home` (Drop session; 30 a minute per
session, 120 per connection; `no-store`), built in `src/server/drop/home.ts` field by field. **No migration, no new
setting; platform and SSO token unchanged.** Nothing calls it until the app (Phase 5).
- **Answer:** `shop { name }`, `orders` (pending = "received" with its date, delivered today with the time; per product
  `{ product, size, unit, qty, free }`, only the shop's brands; an order with none of them left out; `[]` = nothing on the
  way), `dues` (one per brand the shop sees, paise), `boxes` (`{ <main brand>: this_month / last_month with sizes,
  this_year + last_year_same_days }` or null), `support { phone, hours }` (Business details) or null, `news: null`.
  Never rates, order / bill amounts, refs, notes, history or staff names (a test searches the answer).
- **Which product a line is** (`lineMatcher` in `src/lib/brand.ts`): its product link; else (old Zoho lines) the one
  product with the same SKU code, name, or name without its brand words in front (Zoho "1L Water Bottle" → "Bluemins
  1L Water Bottle"); two fitting = none. Brand = Rates brand or the guess, as everywhere. Size from `volume_ml`.
- **Due per brand** (`src/lib/brand-due.ts`, D3): the account page's bills (`partyFacts`, now exported from
  `src/server/ledger.ts`); each bill's due split by the brands' share of its line values with GST (like Reports),
  leftover paisa to the largest share; **a bill with no line value (a Zoho opening balance) goes to the main brand**
  (owner, 2026-11-09); lines with no brand stay "Other" (never sent); the unused advance is not taken off.
- **Box totals** (`src/lib/box-totals.ts`, 18.5 / 20.3 / D4): non-cancelled bills (no opening balances) by bill date +
  delivered orders without a live bill by delivery date, each box once, free lines never; the main brand only (so
  "Bluemins 20L", Mr.Charge, Hemex don't count); this year against the same days last year (as "Buying & paying");
  null when the shop bought none of the main brand in the last 12 months.
- Made while building: `orders` is a list (`[]` for none) instead of `order | null` (a shop can have two on the way);
  the 12-month window and month / year edges use India dates.
- **Found in the live check (2026-11-09):** 38 of plant 001's orders delivered up to 5 Nov (1,429 boxes) have no bill here
  because Zoho invoiced them (not linked). They were counted twice; now a delivered order without a bill counts only
  after the plant's last Zoho invoice date (no plant or date in code). After the fix, plant 001 up to 7 Nov: 500 ml 8,576
  and 250 ml 817 = the owner's 8 Nov list exactly, no shop above the list; 1 L 17,311 vs 19,553 because the list's 1 L
  column also holds Mr.Charge / Hemex 1-litre boxes (Drop counts Bluemins only, 18.5). Every live bill line has a product
  link; nothing lands in "Other" except 20 L, connection and empties. Due per brand = the account's due for both shops.
- Tests: `test/brand-due.test.ts` (8), `test/box-totals.test.ts` (4), `test/drop-home.test.ts` (7).

## 2026-11-09 — v0.51.0: Drop Phase 3 (points)
Owner 2026-11-09 (plan `docs/CUSTOMER_APP_PHASE_PLAN.md` Phase 3, "Points tab"). **Points are completely separate from
normal billing** (owner): nothing writes to orders, order lines or bills.
- **Migration `0013_drop_points.sql`** (approved): `points_settings` (dated history; start date, ₹ per point, late days,
  poll points, redeem months, rewards) and `points_redemptions` (free boxes asked; the order link and a staff
  cancellation each set once, trigger `points_redemptions_set_once`; UPDATE only on those columns). FORCE RLS, no DELETE.
  No existing table changed.
- **Rules** (`src/lib/points.ts`, pure): PlantOps bills from the start date (never Zoho), the main brand's value before
  GST after discounts (GST bills: `taxable`; others: line totals × (sub-total − discount) ÷ sub-total); each allocation of
  a payment earns allocation × value ÷ bill total ÷ ₹ per point (hundredths, shown rounded down); **no points when the
  payment's date is more than `late_days` (5) after the delivery** (owner: bills take 2–3 days; a bill without an order:
  its bill date); earned on the allocation date (₹ per point and points year of that day); cancelled payments / bills
  earn nothing. Points year 1 Feb – 31 Jan, the first to the first 31 Jan at least 6 months after the start (Nov 2026 →
  31 Jan 2028). Days before the first settings row use the first row. A request's state comes from its order: asked → on
  the way (order pending) → delivered (spent) | returned (order cancelled or staff cancel); undo delivered puts it back.
- **Staff:** Customers → **Drop points settings** `/customers/drop/points` (owner; support reads; history) and **Free
  boxes asked** `/customers/drop/rewards` (owner + Order desk: cancel with a reason). New order shows "🎁 Free box asked"
  with a tick (attached in the order's own transaction); the order page has "Add to this order"; the order page, list
  cards and WhatsApp copy (and its load totals) show "Points reward: … × 1 free"; never on Make bill or a bill. Balance
  and the open request on the Drop card. Access rows `drop_points_view`, `drop_points_settings`, `drop_rewards_view`,
  `drop_rewards`. Recent changes `drop.points_settings`, `drop.reward_add`, `drop.reward_cancel`.
- **App:** `GET /api/app/v1/points` (balance, ends on, rewards with can-use / why not, open request, monthly record:
  purchases, polls, each free box; never bills or amounts), `POST /api/app/v1/points/redeem` `{ reward, request_key }`
  (per-shop lock; repeated key = same request; 409 with a plain reason). Home gains `points { balance, next }` (null
  while off). Kind `order_capture.drop_redeem` (owners + ticked Order desk, push) in `packages/types`: **the platform
  needs deploying with this release.**
- Made while building: the screens live under Customers (next to Drop shops); error codes `not_offered` / `not_allowed`;
  the pending summary is unchanged (rewards have no value).
- Tests: `test/points-lib.test.ts` (10, a hand-worked year), `test/drop-points.test.ts` (7); guard lists updated. Sales
  989, platform 426. Checked on `pnpm dev` (plant 002, temporary shop with a paid ₹2,000 bill, all removed after):
  settings saved, 2,000 points, ask → 1,200 + the owner's bell, New order offered it, order saved at ₹300 with the
  reward beside it, order page / list / both staff pages, delivered = spent.

## 2026-11-09 — v0.52.0: Drop Phase 4 (polls)
Owner 2026-11-09 (plan `docs/CUSTOMER_APP_PHASE_PLAN.md` Phase 4, "Polls tab").
- **Migration `0014_drop_polls.sql`** (approved): `polls` (question, 2–6 choices, Other box, brands, open / close
  times; UPDATE only on the early close, set once by trigger `polls_closed_once`) and `poll_answers` (one per shop per
  poll, never changed; choice −1 = Other with its text; points and reason decided when saved). FORCE RLS, no DELETE.
- **Rules** (`src/lib/polls.ts`): open from opens_at to closes_at unless closed early; poll points = the settings' poll
  points only when points are on, it is the shop's first counted answer this week (Monday–Sunday, India) and the shop had
  an order delivered in the last 30 days; else 0 with `week_used` / `no_recent_order` / `points_off`. **Buying size**
  (owner, 2026-11-09): main-brand boxes in the 3 months before the poll opened, small < 10, medium 10–49, large 50+.
- **Owner:** Customers → **Drop polls** `/customers/drop/polls` (list, + New poll: opens on a day (today = now), closes at
  the end of a day, brands from Rates) and a poll's page (bars per choice, Other texts, by buying size, by place, Close
  now, CSV: one row per answer with the shop's real main-brand boxes per product). Support reads; Order desk none.
  Access rows `drop_polls_view`, `drop_polls`; Recent changes `drop.poll_add`, `drop.poll_close`, `export.poll_csv`.
- **App:** `GET /api/app/v1/polls` (points each, this week counted, open unanswered polls of the shop's brands, answered
  count / points; never results) and `POST /api/app/v1/polls/:id/answer` `{ choice, other? }` (per-shop lock; 201 with
  the points and a thank-you text). Poll points now count in the Points tab, Home and the Drop card.
- Shared: `src/server/drop/boxes.ts` (plant-wide boxes per shop like Home; `zohoUntil` now shared with Home).
- Tests: `test/polls-lib.test.ts` (5), `test/drop-polls.test.ts` (6); guard lists updated.

### 2026-11-09 — Drop Phase 5: the app's look + logo (v0.54.0)
- `GET /api/app/v1/look` (app id only, no login: plant name, brand colour if a valid `#rrggbb`, has logo, customer
  support phone / hours from Business details; 60 a minute per address) and `GET /api/app/v1/logo` (the plant's logo
  image, 404 without one; cached 1 h). `src/server/drop/look.ts`; tests `test/drop-look.test.ts`.
- The app itself is `apps/drop` (Drop 0.2.0, debug APK): Login, Home, Points, Polls; polls crash on tab switch fixed
  (effect returned `scrollTo`'s Promise); Drop launcher icon, round and themed icon, splash.
- `.dockerignore` leaves `apps/drop/android` out of every server image.

### 2026-11-09 — Drop Phase 6: push notifications (v0.55.0, built, not deployed)
- Migration `0015_drop_push.sql` (approved by the owner 2026-11-09): `app_devices` (a phone per login + Firebase token;
  removed, never deleted) and `app_push_outbox` (one row per phone and event; retry columns only); FORCE RLS, SELECT +
  INSERT; `app_push_tenants()`.
- `src/server/drop/fcm.ts`: FCM HTTP v1 without an SDK (service-account JWT signed with Node crypto, token cached);
  `FCM_SERVICE_ACCOUNT` (broken = listed by `/health`, pushes off). `src/server/drop/push.ts`: order received / delivered
  (only lines of the shop's Drop brands, sizes and boxes, never money), free box on an order, new poll (open, the
  shop's brands, not answered), points ending (1 Dec, 15 Jan, daily job). Sent after the answer and by
  `POST /api/cron/drop-push` (cron-job.org every 5 minutes; 200 per plant per run; growing wait; given up after 3 days;
  Firebase "gone" removes the phone). Key refused for an hour → `order_capture.drop_push_failed` (bell).
- `POST /api/app/v1/devices`; logout removes the session's phones; an ended / expired session gets nothing.
- Owner decisions 2026-11-09: push for every order (staff and bot), job every 5 minutes.
- Tests: `test/drop-push.test.ts` (10); guards updated. Sales 1028, platform 426.
- Drop 0.3.0: `@capacitor/push-notifications` 8.1.3 (asks after login, tap opens the tab, channel `drop`, small icon
  `ic_stat_drop`); the product look (owner: mock-up https://claude.ai/artifact/WAxBV11GadnCSzAgm8KED8, icon B, brand
  colour #2a3a9a in Business details): sky-blue water tints from the plant's colour, the square ribbed bottle in three
  sizes (1 L / 500 ml / ≤ 300 ml), icon with the water wave, splash with the wave. `google-services.json` is not in git.

### 2026-11-10 — Reports: Receivables (v0.56.0)
- Four reports in the Receivables section (`docs/REPORTS_PHASE_PLAN.md` section 6): Customer Balances, Aging Summary,
  Aging Details, Bill Details, with filters like Sales by Item. Rules in `src/lib/receivables.ts`; one `RecTable` drawn
  by the page and written by the CSV.
- Owner decisions 2026-11-10: all four; age by due date by default; a cancelled bill / payment is left out completely,
  even looking back before it was cancelled (its reversing allocation rows too).
- Made while building: Customer Balances has a period (opening / billed / received / closing), not only "as of";
  "Received" includes Zoho-closed adjustments; a minus balance = advance (green); Aging shows unused advances apart.
- Zoho-closed adjustments count from the bill's date (the import dated them 6 Nov; the export has no date).
- The report table is wider than the page column on a PC (up to 1,200 px); "—" for nothing owed; a swipe hint on phones.
- Checked against Zoho's AR Aging Summary as of 05/11/2026 on a copy of plant 001's rows (plan section 6): equal except
  three changes made in PlantOps after the import (Deepak dhaba INV-001844, Hotel 10Mail INV-001763, Sahu Family Dhaba
  INV-001669) and one opening balance Zoho's aging leaves out.
- No migration. Tests: `test/receivables-lib.test.ts` (9, hand-worked), `test/reports.test.ts` (+4 on real rows).

### 2026-11-10 — Reports: Order to Payment (v0.57.0)
- Reports → Sales → Order to Payment, Board and List (`docs/REPORTS_PHASE_PLAN.md` section 7; mock-up approved).
- Owner decisions 2026-11-10: Board + List; no dragging; Paid folded to the last 7 days on the Board; **Zoho and
  PlantOps bills are one ledger, no difference shown** (so unlinked Zoho-era orders show as "Delivered, not billed").
- Made while building: salesperson = the bill's, else who delivered; at most 60 cards a column (the rest in the List);
  "Received" includes adjustments (like Receivables); a column header opens the List at that stage.
- No migration. Tests: `test/order-flow-lib.test.ts` (10), `test/reports.test.ts` (+3). Sales 1054.

### 2026-11-10 — Link bills to orders (v0.58.0)
- `/bills/link` + order page panel + Unlink (`docs/REPORTS_PHASE_PLAN.md` section 8). Owner only; support reads the list.
- Made while building: only Zoho-imported bills are linked / unlinked (a PlantOps bill is made from its order); the sure
  matches are re-checked on the server and only still-sure pairs are linked; the bill's date can't be changed (the test
  found the grant refuses it, as it should).
- No migration. Tests: `test/bill-link.test.ts` (7), access table +2 rows.

### 2026-11-10 — Reports → Sales → Order flow check (v0.59.0)
- Asked by the owner 2026-11-10: the order measures of `docs/ORDER_FLOW_LEAN_ANALYSIS.md` (sections 2 and 4.5) on a page
  in Reports, so they can repeat the check themselves for any dates. `/reports/flow-check`; rules
  `src/lib/flow-check.ts`, reads `src/server/flow-check.ts`. Owner only (support reads), the `reports` access row.
- Shows: the four measures with target and the first check's number (same / next day, pending over 2 days now, changed
  after saving, delivered with a bill or Zoho invoice no.); every pending order oldest first; entered → delivered
  (median, average, 8 in 10, longest, over 4 days); week by week; who entered / delivered; time of day in / out;
  changes, "undo delivered", quick cancels (within 1 h) and reasons; places with "maybe the same place typed
  differently".
- Made while building: dates = when the order was entered (default last 14 days); "Pending now" ignores the dates (it is
  today's to-do list); "late" = over 48 h; place = the customer's place as typed today. Stock measures belong to
  Reports → Stock (Floor Stock), not here.
- No migration; SSO token unchanged. Tests: `test/flow-check.test.ts` (11). Sales 1088.

### 2026-11-10 — Purchases P1: Zoho import + read-only Purchases tab (v0.60.0)
- Asked by the owner 2026-11-10 ("add all the purchases to PlantOps"); plan `docs/PURCHASES_PHASE_PLAN.md`. Owner
  decisions: Vendors + Bills + Payments Made (+ Expenses, Vendor Credits later, both empty in Zoho); import now, enter
  new ones in PlantOps from 1 Nov 2026 (P2); a Purchases section inside Sales; owner + Accounts with amounts, support
  reads; Store keepers left out until P5; payments imported as Zoho has them (all Cash / Petty Cash), the owner corrects
  the mode later; Zoho's bill numbers 1–46 → PB-0001…PB-0046, new ones continue from PB-0047; payments PM-….
- **Migration `0016_purchases.sql` (approved by the owner 2026-11-10):** seven new tables (`purchase_imports`, `vendors`,
  `purchase_items`, `purchase_bills`, `purchase_bill_lines`, `vendor_payments`, `vendor_payment_allocations`), FORCE
  RLS, SELECT + INSERT, no DELETE. UPDATE only: vendor / item details and on-off (for P2), the cancel columns, and a
  payment's `mode` / `paid_from`. No existing table changes.
- Import: `/purchases/import` (owner), the four CSVs read in the browser (`src/lib/purchase-import.ts`), preview →
  must match every bill's Zoho balance → confirm (`src/server/purchases.ts`, fingerprint like the sales import);
  again = nothing new. Vendors by Zoho Contact ID; bills / payments find their vendor by name (Zoho's Bill export has no
  vendor id); items: purchase-only ones plus any a bill uses (the 10 sold products stay PlantOps products).
- Screens: a **Purchases** tab beside Bills (`SectionTabs`), with Purchase bills (bought / still to pay, filters,
  search incl. item and PO), Payments made, Vendors (bought, you owe), a vendor's page (Bills / Payments / What we
  buy, same-state vs other-state GST note) and a purchase bill's page (lines, CGST / SGST / IGST, rounding, payments).
- Access rows `purchases_view` (owner, Accounts, support) and `purchase_import` (owner).
- Plant 001's real files checked by a test (`test/purchases.test.ts`, skipped when the files aren't on the computer):
  16 vendors, 50 items, 46 bills = ₹22,02,844.00 (GST ₹3,33,393.27), 46 payments, ₹0 owed, every bill matches Zoho.
- Tests: `test/purchases.test.ts` (20), RLS / append-only guards for the 7 tables (+30 refused statements), access +2
  rows. Sales 1123. **Not yet:** on screen; deployed.

### 2026-11-10 — Purchases P2: entering purchases (v0.61.0)
- Owner 2026-11-10: "start building it. The account guy will add the data" (no mock-ups first). Owner + **Accounts**
  (`purchase_enter`): add / edit a vendor (`/purchases/vendors/new`, `…/[id]/edit`; GSTIN checked, the state from the
  GSTIN or picked; one name per plant; switched-off vendors take no new bills), **Record purchase bill**
  (`/purchases/bills/new`: items picked from the purchase items or typed new (added to the list), quantity, unit, rate,
  GST %, HSN; live totals; rounding; "Paid now" in full with mode / paid from / reference), **Pay vendor** on a vendor's
  page (oldest open bills first or the ticked ones; the rest is an advance), **Change mode** on a payment (the imported
  Cash / Petty Cash ones). Owner only (`purchase_cancel`): cancel a purchase bill or a payment with a reason.
- Rules (`src/lib/purchase-amounts.ts`, used by the screen and the server): line = quantity × rate rounded to the paisa;
  GST on top; CGST + SGST when the vendor's state is the plant's (or either isn't known), IGST otherwise. Numbers PB- /
  PM- continue after the highest (imported 46 / 48 → PB-0047, PM-0049). A vendor's invoice no. only once (not
  cancelled). A vendor's advance pays the next bill first (like Make bill). Cancels add reversing allocation rows.
- Bells (bell only; owners + ticked people, never whoever did it; sent after the answer): `order_capture.purchase_bill`,
  `order_capture.vendor_payment`, `order_capture.purchase_cancelled` (platform catalogue +3; no platform migration).
- **No migration** (P1's grants already cover it). Tests: `test/purchase-entry.test.ts` (15), access +2 rows.
- Made while building: due date defaults to the bill date ("Due on Receipt", as every Zoho vendor has); no line
  discounts (Zoho's 46 bills had none); "Paid now" is dated the bill date.

### 2026-11-10 — Purchases P3 + P5: Payables, Reports → Purchases, Store keepers' "Purchases received" (v0.62.0)
- Owner 2026-11-10: "start working on P3, P4 and P5 together", then decided (questions answered the same day):
  **Expenses live in the Cash book only** (`docs/CASHBOOK_PHASE_PLAN.md`; Purchases reports use them once it is live);
  **vendor credits later**, when the first one happens (none in 9 months of Zoho; meanwhile cancel the bill and record
  the corrected one); **Store keepers get a "Purchases received" page in Sales** (a permission change, approved);
  **the Floor Stock link waits** for the module-to-module design (with the batch lookup). So P4 = nothing yet.
- **P3 Payables** `/purchases/payables` (owner, Accounts, support; access row `payables`): what is owed per vendor today,
  split by days late after the due date (not due, 1–15, 16–30, 31–45, over 45), less advances, each vendor's open bills
  oldest first, print. **Reports → Purchases** (owner, support; the `reports` row): Purchases by Item (quantity per unit,
  average rate when bought in one unit, vendors, last bought), by Vendor (before GST, GST, total, paid, to pay), GST paid
  per month (CGST / SGST / IGST, for GSTR-2B), period filter + print; Payables listed there too. Rules
  `src/lib/purchase-report.ts`; reads `src/server/purchase-reports.ts`.
- **P5 Purchases received** `/purchases/received` (owner, Accounts, **Store keeper**, support; row `purchases_received`):
  date, vendor, item, quantity, unit, bill no.; never rates, amounts, GST or payments (no money field leaves the
  server); last 30 days by default, search. Shared rule `PAGE_VIEW_ROLES` / `pageViewIn` in `packages/types`
  (`canAccessModule` in `packages/auth` allows it); Sales `Who = "store"` (`whoFor`), lands on the page from `/`; a
  Store keeper who also holds Order desk / Plant staff / Accounts keeps it (`also: ["store"]`). Never Sales alerts
  (roleWorksIn false). Platform: tile line "Purchases received", summary view **`purchases`** (counts only: "N
  purchases this week", "Last: vendor, date"), Permissions screen cell "Purchases received (no prices)", role hint.
- No migration; SSO token unchanged. **Deploy Sales before the platform** (the platform starts asking for the new
  `purchases` tile view; Sales must know it first).
- Tests: `test/purchase-reports.test.ts` (10), access +2 rows, the old "store keeper has no Sales rights" tests changed
  to the new rule (access, session); platform `test/order-capture.test.ts` (+2), `test/permissions.test.ts`.

## 2026-11-11 — Cash book C1 (v0.63.0)
Plan: `docs/CASHBOOK_PHASE_PLAN.md` (section 7a = what C1 built). Files: `db/migrations/0017_cash_book.sql`,
`src/lib/cash.ts` (rules: expected = last close + entries after it; book days carry the count, else the expected cash),
`src/server/cash.ts`, `src/server/cash-notify.ts`, `src/server/cash-tenants.ts`, pages `src/app/cash/**`, routes
`src/app/api/cash/**`, `test/cash.test.ts`. Access rows `cash_view`, `cash_enter`, `cash_close`, `cash_owner`. A **Cash**
tab (`cash` prop on `SectionTabs`) for owner, Accounts, support. Made while building: entries only on days after the last
close; closing a day rolls earlier unclosed days into it; only the last close is corrected; staff cash to yourself is
refused (by user id or the same name); alert limits fixed in code (₹100, ₹2,000).

## 2026-11-11 — Cash book C2 (v0.64.0): 20 L customers and collections
Plan: `docs/CASHBOOK_PHASE_PLAN.md` (section 6b = what C2 built). Files: `db/migrations/0018_jar_customers.sql`,
`src/lib/jar-import.ts` (reading the 20 L pending report + the import plan), `src/server/collections.ts` (import,
collections, post / turn down, 20 L list, search), pages `src/app/cash/jar/**`, `src/app/cash/post/page.tsx`,
`src/app/cash/collect-forms.tsx`, routes `src/app/api/cash/jar/**`, `src/app/api/cash/collections/**`,
`src/app/api/collections/[id]/**`, `test/collections.test.ts`. New dependency: `xlsx` (SheetJS 0.20.3, the same tarball
as the platform's Bank remarks), read in the browser only.
- **Owner, 2026-11-11:** a collection never changes a customer's bills by itself. Cash → cash book at once; each line
  waits in **To post** until the owner / Accounts posts it (`receiveInTx`, Receive payment's own code) or turns it down.
- Opening balances: `bills.source = 'opening'`, number `OB20-<ref>`; test with `isOpeningBill` / `OPENING_SQL`
  (`src/lib/ledger.ts`) everywhere a Zoho `ob:` bill was left out before.
- Made while building: placeholder mobiles (not 6-9 + 9 digits) count as "no mobile"; one place for all new customers
  (default = the word most names end with, "Bijepur"); a collection with only online lines gets no C-number; a collection
  entry can't be cancelled while a line is posted; a posted line whose payment is cancelled waits again; the payment's
  date is the day collected (work day).

## 2026-11-11 — Cash book C3 (v0.65.0): van report
Plan: `docs/CASHBOOK_PHASE_PLAN.md` (section 6c = what C3 built). Files: `db/migrations/0019_van_reports.sql`,
`src/lib/van.ts` (cash to hand in, by brand, WhatsApp text), `src/server/van.ts` (form, save, report, list, "not paid"
bill / turn down), pages `src/app/cash/van/**`, To post's "Not paid" section, routes `src/app/api/cash/van`,
`src/app/api/van-credits/[id]/**`, `test/van.test.ts`.
- Owner 2026-11-11: "not paid" lines wait in To post like collections; posting makes the bill (B-number, one line, no GST).
- Made while building: only products with a brand on Rates show on the form; the rate pre-fills from the last van report,
  else Rates; cash handed in must be > ₹0 (a trip with no cash goes in as + Collection); meal / tiffin / diesel / toll stay
  on the report, not as cash book lines; a van ₹100+ off uses the existing `cash_short` alert; the van entry can't be
  cancelled while a line is billed / posted (`cancelEntry` checks both).
- **v0.65.1 (owner, 2026-11-11, while testing live):** the van form has **one "Total sales on the trip" field** instead of
  products × rates ("only one field for total sales"); sold is optional (customers already in Sales go in Not paid /
  Collected; a new customer is entered as a Sales order first, the form links New order). The server still takes product
  lines (`sales_total` is used when none are sent; both given and different = refused); the report page shows "Sold by
  product" only when lines exist. No migration.

## 2026-11-11 — Calls tab hidden from the top bar (v0.65.2)
Owner 2026-11-11: "remove the Calls on the top from the UI for now". `SHOW_CALLS_TAB = false` in `src/app/parts.tsx`
(`SectionTabs`); set it back to `true` to show the tab again. `/calls` itself, the calls API (MacroDroid), "Customer
called" alerts and Delivery staff landing in Calls are unchanged. No migration.

## 2026-11-12 — Cash book C4 (v0.67.0): staff cash linked to Attendance + With staff
Plan: `docs/CASHBOOK_PHASE_PLAN.md` section 9 (C4). Owner 2026-11-12: migrations `0020` (here) and Attendance `0013` and
the key approved "as described"; cash advances go in the cash book only; cash brought back for an advance whose month is
paid is refused; advances typed before the link stay as they are (not sent, no button).
Files: `db/migrations/0020_staff_cash_link.sql`, `src/server/attendance-link.ts` (settings, one call, deliver, Send again,
daily retry), `src/server/cash.ts` (`addEntry`, `cancelEntry`, `openAdvances`, entry status), `src/server/staff-cash.ts`
(With staff, "spent"), pages `src/app/cash/staff/**`, the staff cash form and day sheet rows, routes
`src/app/api/cash/entries/[id]/send`, `src/app/api/cash/spends/**`, `test/staff-cash-link.test.ts`.
- **Settings on order-capture:** `ATTEND_CASHBOOK_KEYS` = `{"<plant tenant uuid>": "atc_…"}` and `ATTEND_URL`. Both from
  `pnpm --filter attendance-salary cashbook:key <plant>` (it prints Attendance's value too). A plant without a key: the
  cash book works as before (typed names, nothing sent). Broken settings show under `/health` `warnings`.
- **Advance against salary** (with the link): the person is picked from the plant's employees (Plant staff), never typed;
  saved first, then sent (5 s). Attendance's answer: sent ✓ / refused with its reason (red, bell
  `order_capture.cash_advance_failed` to owners, **Send again** for owner / Accounts) / unreachable → waiting, the daily
  job (`runDaily` → `retrySends`, ≤ 30 tries) sends it.
- **Took back → For an advance:** names the advance (only those with something left); the person is the advance's; never
  more than is left; the advance must already be in Attendance; Attendance is asked first (`check: true`) and a refusal
  (month paid, or Attendance down) saves nothing. **Took back → Plant spending** lowers what is open with the person.
- **Cancel:** an advance in Attendance sends `C-0123/cancel` (Attendance corrects what is left); one that never got there
  is marked "Cancelled in the cash book before it reached Attendance". Cash brought back that is in Attendance can't be
  cancelled (a correction can't be undone: give the cash again as a new advance).
- **With staff** (`/cash/staff`, owner + Accounts, support reads): plant-spending cash per person, given − brought back −
  spent; **+ Spent from this cash** (`staff_cash_spends`, never moves the box, never more than is open, never your own);
  the owner cancels a wrong one with a reason. Open advances with their Attendance status.
- Made while building: `staff_in` may carry purpose `advance` / `plant` (old rows: none); Attendance stores the cash
  book's number as `source_ref` (the same send twice = one row); the payload sends the entry's **work day** as the
  advance date; the advance is "by <name> (cash book)" in Attendance.

## 2026-11-12 — Cash book C5 (v0.68.0): 20 L month update
Plan: `docs/CASHBOOK_PHASE_PLAN.md` section 9 (C5). Owner 2026-11-12: "I will import customer remaining each month";
the other app also records the payments collected in PlantOps (so its Remaining is the true balance); migration `0021`
approved "as described"; customers who also buy boxes are **always left for the owner**; a month bill is **due the same
day**. Files: `db/migrations/0021_jar_months.sql`, `jarMonthPlan` / `monthNumber` / `monthEnd` in `src/lib/jar-import.ts`,
`src/server/jar-month.ts`, pages `src/app/cash/jar/month/**`, routes `src/app/api/cash/jar/month/**`,
`test/jar-month.test.ts`.
- **Cash → 20 L → Month update** (owner only): pick the month (default last month), upload the same Remaining Payment
  report. Per 20 L ref: PlantOps' 20 L due = unpaid on its OB20 opening bill + earlier month bills. Report higher → a
  bill `J20-<ref>-<YYYY-MM>` for the difference (source `jar_month`, no lines / GST / B-number, dated the month's last
  day or today if earlier, due the same day); same → nothing; lower or negative → flagged, nothing saved; **also buys
  boxes** (any other bill not cancelled, incl. Zoho) or **shares the Sales customer with another 20 L ref** → left for
  the owner, who may type that month's amount (billed, reason `typed`). The owner may also "Leave" any billed row.
- New refs in the file are listed (Import list adds them from the same file, as before); refs not in the file are
  listed, nothing changes for them. The file's Total row must equal its rows (negatives included).
- **Once per month:** a month with a month bill not cancelled is refused; **Undo <month>** (owner, reason) cancels its
  month bills, refused while any has a payment; the next import of that month numbers `…-2`.
- Month bills count in Receivables, statements, the customer's due and Sales by Customer (not "opening"); no points.
  Shown as "20 L month bill" on bill lists, bill pages, the account and the CSV. The 20 L list's due already counts them.
- Made while building: the month page lists every month brought in (billed / match / flagged / left, undone) and a page
  per month with each customer; only first imports show in the 20 L page's "Imported:" line.

## 2026-11-13 — One pending order per customer (v0.68.1)
Owner 2026-11-13: "it should not be allowed" (a second order for a customer who already has one pending).
- **Staff only** (owner's choice): owner and Order desk can't save a new order for a customer with a pending order;
  409 "<name> already has order O-0123 pending (12 Nov). Change that order instead of entering a new one." **No
  override**, not even the owner (owner's choice). Delivered or cancelled orders don't count.
- **The WhatsApp bot is unchanged:** it may still add a second order, with its own "You already have an order waiting;
  this will be another order." line.
- Checked inside `saveOrder`'s per-plant lock (staff `customer` step in `createOrder`), so two phones saving at once
  can't both get through; a repeated request key (double tap) still returns its order. Extra Drop phones are the same
  customer, so they count too.
- New order screen: the customer lookup answers `pending_order`; an amber box "Order O-0123 is still pending" with a
  **Change O-0123** button (`/o/<id>/change`), and Save says why.
- Orders already pending twice on the live copy stay as they are.
- No migration; platform and SSO token unchanged. Tests: Sales 1,286 (+5; older tests that entered two pending orders
  for one shop now deliver / cancel the first or use another shop).

## 2026-11-13 — Accounts may undo a delivery and cancel bills / payments (v0.68.2)
Owner 2026-11-13 (Anmol, Accounts at plant 001, couldn't undo a delivered order).
- `undo_delivered`, `bill_cancel`, `payment_cancel` in `src/server/access.ts`: owner **and Accounts** (were owner only).
  Order desk alone still can't; Order desk + Accounts can.
- Undo delivered is still refused while the order has a bill that isn't cancelled ("Cancel the bill first, then undo the
  delivery."); a reason is still required for all three. The cancel bells go to the owners (not whoever cancelled).
- No migration; platform and SSO token unchanged. Tests: Sales 1,286 (access table + ledger tests updated).

## 2026-11-13 — Zoho GST invoices file fixed (B-26, v0.69.0)
Owner 2026-11-13: the "Download for Zoho" file stopped at Zoho's Map Fields step (Invoice Date not matched).
- **No BOM in the Zoho file** (`zohoCsvText` in `src/server/bill-make.ts`): the hidden UTF-8 mark our other CSVs carry
  for Excel was glued to the first column name, so Zoho read "﻿Invoice Date" and left the required field unmapped.
- **"Salesperson"** (Zoho's import field name) instead of "Sales person" (its export's), so Zoho maps it.
- **Invoice Date = the day the file is made** (= the day it goes into Zoho; owner), not the bill date; Due Date follows
  the bill's terms from that day. The bill itself keeps its own date and due date.
- **Salesperson on GST invoices** (owner: "Dillip"): Rates → Bill settings, owner; every row of the Zoho file carries it;
  empty = each bill's own salesperson. Must match a salesperson in Zoho. Sales migration `0022_gst_salesperson.sql`
  (approved: one column on `bill_settings` + its UPDATE grant).
- Invoice numbers stay the B-number; Zoho's import auto-generates its INV number (owner: option B, already set so).
- Platform and SSO token unchanged. Tests: Sales 1,287 (+1; the Zoho file test checks the new columns too).

## 2026-11-14 — Field day log Phase 1: Attendance's lookup + 📍 Map on orders (v0.71.0)
Owner 2026-11-14 (`docs/FIELD_DAY_PHASE_PLAN.md`, mock-ups approved). Sales half of the field day log; Attendance's
screens come in Phases 2–3.
- **Two endpoints for Attendance, outside the login** (`api/plantops/` was already outside the proxy), each needing a
  60-second **platform lookup ticket** (`verifyLookupRequest`, `packages/auth`) for one plant and one scope:
  - `GET /api/plantops/customers?q=` (scope `customers`): switched-on customers by name / place, or phone with 6+ digits;
    up to 20, A–Z; answers `{ id, name, place, location: { at, by, source } | null }`. **Never the phone** (also for a
    phone search), orders, amounts or the position.
  - `POST /api/plantops/customers/:id/location` (scope `customer_location`): `{ lat, lng, accuracy_m ≤ 150, visit_id,
    set_by_user_id, set_by_name }`; saves `source 'field_visit'` once per visit (`{ saved, already }`); another plant's
    or a switched-off customer → 404. Audited `customer.location` under the field staff's own id and name.
  - Code: `src/server/plantops-lookup.ts`.
- **Sales migration `0023_field_visit_location.sql`** (approved 2026-11-14): `customer_locations.visit_id` + unique per
  plant; a field visit must have a visit id and an accuracy, nothing else may have a visit id. No grant change.
- **📍 Map** on the order page (with "Shop location saved … by … (field visit) ±8 m") and a `📍 <link>` line per shop in
  "Copy as WhatsApp message", for everyone who sees the order (plant staff and viewers too). `latestLocations()` in
  `src/server/customer-details.ts` reads many customers' locations in one query (list rows' `map`).
- **Recent changes** now words location saves / clears ("Shop location saved for Sai Stores (field visit, ±8 m)"); before
  this they showed the raw action name.
- Not done: the plan's customer CSV columns (Sales has no customer CSV).
- Also: `bot.test.ts` "no rates or amounts" no longer fails when a random id contains "137".
- Platform: `POST /api/m/tenants/:tid/lookup-ticket`; SSO token unchanged. Tests: Sales 1,296 (+9), platform 442 (+5),
  auth 96 (+6).

## 2026-11-15 — Brands a customer buys + simpler product picker (v0.72.0)
Asked by the owner 2026-11-15 (mock-up https://claude.ai/artifact/JWrek4DzXeTiHb62Xa1JD1, "build").
- **Product picker** on New order, Change order and "+ Add free boxes" (`src/app/lines-editor.tsx`,
  `src/lib/product-picker.ts`): products grouped by their brand on Rates (A–Z, "Other" = no brand, last), two small
  buttons per row, the name without the brand in front and without the "(1 L × 12)" note (the pack shows under it).
  A **"Bought before"** box at the top: the customer's products from earlier not-cancelled orders, with the last rate.
- **Brands they buy** (customer Overview card, and `/customers/[id]/brands` for Order desk, linked "Brands" from their
  customer list): tap brands on / off, Save. New order and Change order then list only those brands for the customer;
  **"Show all brands (N more)"** for a one-off (doesn't change the setting). None ticked = every brand (every existing
  customer until set). '' = the products with no brand ("Other"). "From past orders: …" + "Use these".
  Owner and Order desk change it (`brands_set`); Accounts, Marketing staff, support read (`brands_view`). A saved brand
  renamed away on Rates stays tickable until removed; when nothing matches, the picker shows all.
- **Sales migration `0024_customer_brands.sql`** (approved by the owner 2026-11-15): `customer_brand_changes`, newest row =
  current, FORCE RLS, `order_app` SELECT + INSERT only. Audited `customer.brands` ("Brands Shree Stores buys: Bluemins,
  Mr.Charge"). `lookupCustomer` answers `brands`. Code: `src/server/customer-brands.ts`.
- Separate from Drop's brands (what a shop sees in the customer app). Platform and SSO token unchanged.

## 2026-11-15 — Customer list: compact rows + what each customer owes (v0.74.0)
Asked by the owner 2026-11-15 (mock-up https://claude.ai/artifact/HNdcc6s2cmdrs8js4inGoH approved: "build").
- **Two lines per customer:** name (a link to the Account page for those who see accounts) | place on the right; Edit |
  phone + Account › (or 📍 Location / Brands / Drop phones) on the right. About 10 customers per phone screen (was ~4).
- **Owner only: the balance under the place:** "Due ₹4,250" (amber), "Advance ₹500" (green), "No due" (grey). Same
  figure as the Account page (`ledgerTotals` balance: billed − received − adjusted, linked Zoho contacts included,
  cancelled rows left out), worked out by `listBalances` in `src/server/ledger.ts` in four grouped queries for the
  customers on the page. Right `ledger_totals` (owner; support read-only); `listCustomers` answers `balances: null` for
  everyone else, so Accounts, Order desk and Marketing staff never receive the amounts.
- **Switch off moved inside Edit**, behind an "Are you sure?" question; a switched-off customer keeps "Switch on" on its row.
- No migration; platform and SSO token unchanged. Tests: Sales +3 (`test/ledger-actions.test.ts`).

## 2026-11-15 — Customer list: letter filter (v0.74.1)
Asked by the owner 2026-11-15 (mock-up https://claude.ai/artifact/8FbuyrPndBxpWq3ysuAmVJ approved: "build").
- **All · A–Z · #** under "+ Add customer" on Sales → Customers: one row of chips that scrolls sideways on a phone. A
  letter shows only names starting with it (any case, leading spaces ignored); **#** = every name not starting with
  A–Z (numbers, Odia, signs). Letters with no customer are greyed (worked out with the search box and "Show
  switched-off", not the picked letter). The letter is in the address (`?l=S`), so it works with search /
  switched-off and stays on Back. Each letter shows up to 200 customers, so it also replaces "type in the search box".
- `LETTERS` / `asLetter` in `src/lib/letters.ts`; `listCustomers({ letter })` answers `letters` (`src/server/customers.ts`).
- No migration; platform and SSO token unchanged. Tests: Sales +1 (`test/customers.test.ts`).

## 2026-11-15 — Customer list: brand labels + rows rearranged (v0.74.2)
Asked by the owner 2026-11-15 (mock-up https://claude.ai/artifact/F4xKTCKEAfjioGbsadR3gr approved: "build it").
- **Row:** line 1 = name + brand labels | **Account ›** (📍 Location for people without accounts); line 2 = place + the
  owner's Due / Advance / No due | **Edit** + phone (+ Brands / Drop phones for Order desk). Still two lines.
- **Brand labels** for everyone who sees the list (no money in them): the customer's ticked "Brands they buy", else the
  brands of the products on their earlier (not cancelled) orders, as on the Brands card; none = no label; "Other (no
  brand)" is never a label. Customers with only Zoho bills and no orders show none until ticked.
  `listBrandLabels` in `src/server/customer-brands.ts` (two queries for the whole page).
- **Each brand its own colour:** `brandPalette()` in `src/lib/brand.ts` gives the plant's Rates brands (A–Z) the colours
  in turn (the old name hash gave Bluemins and Mr.Charge the same pink). Used on the customer list, order cards, the
  pending summary and Rates (`plantPalette` in `src/server/rates.ts`), so a brand looks the same everywhere.
- No migration; platform and SSO token unchanged. Tests: Sales 1,331 (+3).

## 2026-11-16 — Reports → Business Overview + Business charts (v0.76.0)
Asked by the owner 2026-11-16 ("a sales chart, an expense chart (value and time) and other possible analysis charts";
Zoho's Reports Center and Home dashboard as the reference). Plan `docs/REPORTS_PHASE_PLAN.md` section 9; mock-up
https://claude.ai/artifact/2Aa4wMGUFDgPb6CjexjjrF approved ("go").
- **Reports → Business Overview** (new first section, the page's default): customers owe you / you owe vendors (not due
  yet + overdue), cash flow (money in − out, running total from the period's start: not a bank balance), income and
  expense per month (By bill / By payment), top expenses. Last 12 months or this FY.
- **Business charts** `/reports/business/charts`: period (last 12 months … custom), show by month / week / day (day up
  to 62 days, week up to 400, else the next bigger), brand, before / with GST; sales by period with last year dashed,
  sales by brand (top 4, other brands, no brand, van sales), orders a day by weekday, top 10 customers, expenses by
  group, where the money went, sales vs expenses, money in vs out, customers owe at each period end. Hover / tap a bar
  for its amount; "Table" under each chart; CSV `/api/reports/business`; print.
- **Meanings:** sales = bill lines (cancelled, `OB-` left out) + van cash sales (sales − not paid; cancelled van reports
  left out). Expenses = purchase lines by item (before GST; the bill's discount / adjustment as "Purchases: discount /
  rounding") + cash-book expenses + staff-cash "spent" + van diesel / meal / tiffin / toll. Money in = customer
  payments + van cash sales; out = vendor payments + the cash expenses. Staff advances, owner in / out, bank deposits
  are not expenses. **Salary is release 2** (needs the owner's yes to a Sales → Attendance lookup).
- Charts are drawn on the server (`src/app/reports/business/charts.tsx`: HTML bars + one SVG line, no chart library),
  colours in the validated categorical order. Rules `src/lib/business.ts`, reads `src/server/business.ts`
  (`receivablesData` in `src/server/reports.ts` is now exported). Owner only (support reads), the `reports` row.
- No migration; platform and SSO token unchanged. Tests: `test/business-lib.test.ts` (9), `test/business.test.ts` (3).

## 2026-11-16 — Business charts release 2: salary from Attendance (v0.77.0)
Owner 2026-11-16 ("Start working on the salary (release 2)": the yes to the read between modules, totals only).
- **How:** `src/server/salary-link.ts` asks the platform for a 60-second lookup ticket (`order_capture → attendance_salary`,
  scope `salary_totals`, `LOOKUPS` in `packages/types`) and calls Attendance's `GET /api/plantops/salary-totals?from&to`
  (5 s). Totals only: per salary month the cost of paid months, per day salary paid and advances. Never stored.
- **In the charts** (`addSalary` in `src/server/business.ts`): each paid month's cost = an expense "Salary" on the
  month's last day (cut to the period); salary paid (paid-on day) and advances (their day, less corrections / cash
  brought back) = money out. Advances in the cash book are not counted again (Attendance holds every advance; staff cash
  is never an expense here). A month counts once it is marked paid.
- **Missing salary is said, never ₹0:** "not switched on" (Attendance off for the plant) or "Attendance didn't answer"
  (`salaryNote` in `src/app/reports/business/charts.tsx`), under Expenses by month, the KPI and Income and Expense.
- No migration; SSO token unchanged. Tests: `test/business.test.ts` (+1).

## 2026-11-16 — Reports → Day report + 9 pm notification (v0.79.0)
Owner 2026-11-16 (mock-up https://claude.ai/artifact/EenMuXKx7ffECUk2wQ41Fv; full notes `docs/REPORTS_PHASE_PLAN.md`
section 10). `/reports/day?d=` (owner, support reads; `reports` access row): Needs you, four headline numbers, sections
for Sales' own day (orders by brand, delivered, pending now, cancelled, calls; bills made, delivered with no bill,
payments, GST invoices waiting, customers owe; cash book close / difference / expenses / advances / vans / To post;
purchases) and the parts of Floor Stock, Attendance, Complaint Box and Job applications (lookup ticket, scope
`day_report`). Job `POST /api/cron/day-report` 21:00 IST → kind `order_capture.day_report` (push) to the plant's owners
only (`only_listed` + owner ids). No migration; SSO token unchanged.
**Made while building:** "sales" = bills (with GST, opening balances left out) + van cash sales, as the Business charts;
"Pending now" is today's pending list whatever date is shown; payables only on today's page; the job covers plants with
a cash book (`cash_tenants()`); a module that doesn't answer is shown as missing (never as zero).

## 2026-11-16 — GST tag on the bill lists + "GST bill" tick on purchase bills (v0.80.0)
Owner 2026-11-16 ("by looking at the list itself I want to understand it's a GST bill, because we do not show everything
on the tax system"; mock-up https://claude.ai/artifact/YKz2FrpVFtu49SprDaW2Fo).
- **GST tag** (`GstTag` in `src/app/parts.tsx`) after the name on Sales → Bills and Purchases → Purchase bills rows.
- **Sales bill** = GST when made with the "Needs GST invoice" tick, taxed in Zoho (`tax_total > 0`) or a Zoho GST invoice
  no. typed on it (`billsList` in `src/server/ledger.ts`). Nothing to tick: a sales bill's GST tick changes its amounts,
  so a wrong one is cancelled and made again (owner told 2026-11-16).
- **Purchase bill** = GST only when the new **GST bill** tick is on (owner: not from the GST amounts). Migration
  `0025_purchase_gst_tick.sql` (approved): `purchase_bills.gst_bill` default false + UPDATE on that column only. Existing
  bills start unticked (owner). On "+ Purchase bill" the tick starts on when the vendor has a GSTIN (changing the vendor
  resets it). On a saved, not-cancelled bill the owner or Accounts tick / untick it (`POST /api/purchases/bills/:id/gst`,
  `setPurchaseBillGst`, saved at once, audit `purchase.bill_gst` in Recent changes; `purchase.bill` audit carries
  `gst_bill`). A label only: no amount or payment changes. Support reads.
- SSO token and platform unchanged. Tests: `test/purchase-entry.test.ts` (+1).

## 2026-11-16 — Customer list: brand filter (v0.81.0)
Asked by the owner 2026-11-16 (mock-up https://claude.ai/artifact/Xe7FYe8DnR4APvLu8RzxXy, Option A approved: "build").
- A **Brand** row above the letters on Sales → Customers: All · each brand with its number of customers (in that brand's
  colour; the picked one gets a ring) · **No brand yet** (dashed). A customer is under a brand when it is one of their
  labels on the list (ticked "Brands they buy", else the brands of earlier orders), so a two-brand customer is under
  both; no label = No brand yet. Counts follow "Show switched-off", not the search or letter.
- Brand + letter + search work together; the brand is in the address (`?b=bluemins 20l`, `?b=_` = No brand yet; unknown
  values are ignored); the letters grey out within the picked brand; "✕ Clear" drops brand, letter and search.
- `customerBrandIndex` / `pickBrand` / `NO_BRAND` in `src/server/customer-brands.ts` (two queries for the whole plant,
  then `listCustomers({ onlyIds })`); only the shown customers' labels go to the page. Everyone who sees the list may
  use it; no money in it.
- No migration; platform and SSO token unchanged. Tests: Sales 1,363 (+2, `test/customer-brands.test.ts`).

## 2026-11-20 — Bill copy on purchase bills (v0.82.0)
Asked by the owner 2026-11-20 ("staff shall be able to add the soft copy"); choices "go as recommended", mock-up
https://claude.ai/artifact/Ep8fsTZwj4rzcECa4yiKs5 approved ("OK").
- **+ Purchase bill** gets an optional **Bill copy** box: Take photo / Choose PDF / photo; one PDF ≤ 10 MB or up to 3
  photos (shrunk on the phone, `shrink()` from module-kit). The bill is saved first, then each file is sent
  (`POST /api/purchases/bills/:id/files?name=`, raw body); a failed send lands on the bill's page with `?copy=failed`
  ("add it again here"), the bill is never lost.
- **A bill's page**: Bill copy section (photos as thumbnails, PDFs with Open / Save, who added each and when) and
  **+ Add bill copy** for later, Zoho-imported bills too. Not on a cancelled bill (409); its copies stay readable.
  Purchase bills list: 📎 after the number when a bill has a copy.
- **Who:** add = `purchase_enter` (owner, Accounts); read = `purchases_view` (owner, Accounts, support; each support
  file view logged as `/purchase-bill-files/<id>`). Store keepers, Order desk, plant staff, marketing: never (prices).
- **Never deleted:** a wrong file stays; add the right one next to it. Cap 20 files per bill (safety only).
- Type by the file's bytes (`sniffType`: PDF / JPEG / PNG / WebP), ≤ 10 MB, the plan's **Sales storage (MB)**
  (`limits.modules.order_capture.storage_mb`, new field on the platform's plan screen; blank = unlimited). No storage
  warnings / notification kind yet (the upload is refused with "Storage full" at the limit).
- Migration `0026_purchase_bill_files.sql` (approved): one table, FORCE RLS, `order_app` SELECT + INSERT only. Audit
  `purchase.bill_copy` in Recent changes.
- **Storage (first files Sales stores):** `src/server/storage.ts`, `ORDER_STORAGE_DIR` (Railway: volume at `/data`,
  `ORDER_STORAGE_DIR=/data/sales`, `RAILWAY_RUN_UID=0` like the other file modules) or `ORDER_STORAGE_BUCKET`.
  Nightly backup `POST /api/cron/backup` + `backup.yml` step "Sales files" (on with GitHub variable
  `ORDER_BACKUP_FILES=on` once `order-capture` has the five `BACKUP_*` variables).
- SSO token unchanged. Tests: `test/purchase-files.test.ts` (8), RLS / append-only lists updated.

## 2026-11-20 — Write off dues, batch no. on delivery, Business Overview by month (v0.83.0)
Owner 2026-11-20 (mock-ups https://claude.ai/artifact/YcBpa2f8NdCh4GxTeHhCMt, https://claude.ai/artifact/HwDgeAgGF1k1KwkwprzFwr).
- **Write off** (`writeOff` in `src/server/ledger.ts`, `POST /api/customers/[id]/write-off`, access `write_off` = owner
  only): one `bill_adjustments` row (`kind 'write_off'`, existing since `0008`) per ticked bill for all it still owes,
  under the payment lock; date ≤ today and ≥ each bill's date; audit `customer.write_off` on the customer (timeline +
  Recent changes). `billStatus(…, writtenOff)` gives `written_off` when a settled bill has a write-off; statement rows
  `kind 'write_off'`. Bills list filter `written_off` (Paid leaves them out). `writtenOffBy` feeds the owner's customer
  list tag and the New order warning (`lookupCustomer().written_off`). Report `/reports/receivables/written-off` (+ CSV
  route), `writeOffsReport`. **Decisions (owner):** owner only, warn not block, no undo (would need a migration).
  **Made while building:** a later payment can't pay a written-off bill (its due is 0), so it stays as advance; the
  Receivables Bill Details report still calls a written-off bill "Paid" (its settles don't carry the kind).
- **Batch no.** (migration `0027_delivery_batch.sql`: `orders.batch_no` + UPDATE grant, `order_events.batch_no`, format
  check `^[A-Z0-9][A-Z0-9 ,/-]*$` ≤ 40, only on delivered orders / delivery events). `DeliverInput.batch_no` (trimmed,
  capitals); the Mark delivered panel no longer asks for the Zoho invoice no. (the input stays accepted for old screens).
  Undo delivered clears the order's batch; the delivery event keeps it. Order page, History, Delivered list card, bill
  page, CSV last column "Batch". `0027` was applied on the shared copy on 2026-11-20 by v0.82.0's migrate run.
- **Business Overview month:** `?period=month&month=YYYY-MM` (`readOverviewParams`, `overviewMonths`); `buildOverview`
  takes `by: "day"`. A future or bad month falls back to this month; this month ends today.
- Tests: `test/write-off-batch.test.ts` (15); Sales 1,394 pass.

## 2026-11-20 — Change many customers at once + brand tags from bills (v0.84.0)
Owner 2026-11-20 (762 customers "No brand yet"; mock-up https://claude.ai/artifact/5qiMi1ZN47SAHKMiUNK8mz, "build as
recommended").
- **Select** on Sales → Customers (`src/app/customers/bulk.tsx`, `src/server/customer-bulk.ts`,
  `POST /api/customers/bulk`, access `customers_bulk` = **owner only**, owner's decision, even for fields Order desk /
  Marketing staff change one at a time). Tick customers (or "Select all N shown", which follows the brand / letter /
  search filters), **Change…**, ONE change per save: Brands they buy (**Add**, which keeps their saved brands or else the
  tags from orders / bills, or **Replace**), Place (chips of places in use, most used first), Payment terms (or Not
  set), Drop app on / off (+ extra Drop brands; none ticked = each shop keeps its own; hidden without a Drop app).
- Each customer goes through the one-customer function (`setBrands`, `updateCustomerDetails`, `setDrop`): same checks,
  same Recent changes row, own transaction. A 4xx for one customer skips it with the reason; the answer is changed /
  already like that / skipped. At most 500 per save (`BULK_MAX`; the list shows at most 200 anyway). Another plant's id
  = skipped "Not found".
- **Brand tags from bills** (`labelsOf` in `src/server/customer-brands.ts`): the list's tags and brand filter also use
  the products on a customer's not-cancelled, non-free bill lines, Zoho bills through the matched Zoho contact
  (`coalesce(b.customer_id, zc.customer_id)`). The Brands card's "from orders" line is unchanged.
- No migration; platform and SSO token unchanged. Tests: `test/customer-bulk.test.ts` (7); Sales 1,401 pass.

## 2026-11-23 — Accounts desk (v0.86.0)
Owner 2026-11-23. `/accounts`, `/accounts/stage/<stage>`, `/accounts/dues`; access row `accounts_desk` (owner, Accounts,
support reads). Rules in `src/lib/accounts-desk.ts`, over the same data as Order to Payment (`flowData`) and Receivables
(`receivablesData`), so the numbers match the owner's reports. Overdue orders overlap Billed / Part paid. "Paid this month"
= fully paid in the current calendar month. No plant ₹ total, no CSV. No migration. Tests: `test/accounts-desk.test.ts`.
**Next:** Promise to pay (one new append-only table, approved by the owner 2026-11-23).

## 2026-11-23 — Promise to pay (v0.87.0)
Migration `0028_payment_promises.sql` (approved by the owner): append-only, customer or Zoho contact, FORCE RLS. Access row
`payment_promise` (owner, Accounts). Rules in `src/lib/promises.ts`: no amount = any payment meets it; a new date on or before
the old day = "Date changed", not counted; money after the day = "Paid late", not kept. Tests: `test/promises.test.ts`.

## 2026-11-24 — Plant answers Phase 1 (v0.88.0)
Plan `docs/MORNING_REPORT_PHASE_PLAN.md`. No migration. Card list `src/lib/answers/cards.ts` (27 questions; fields with a
privacy label only once a card is built); facts kept apart from wording (`facts.ts`, `word.ts`); Copy from `shareable` facts
only, with a last guard against ₹ / phones (`copy.ts`); `rank.ts` is a type only until Phase 5. Server entry point
`src/server/answers.ts` (`runCard`: switch `PLANT_ANSWERS_PLANTS`, access, built card, then facts). Access rows `answers`
(owner, support), `answers_private`, `answers_copy` (owner). M2 = `openBillsAsOf` (now exported from
`src/lib/receivables.ts`), age > 30 by due date. Pages `/reports/answers`, `/reports/answers/[id]`; the Reports page shows
the section only when the plant is on. Tests: `test/answers-lib.test.ts`, `test/answers.test.ts`.

## 2026-11-28 — Plant answers Phases 2 + 3 (v0.89.0)
Owner 2026-11-28: Phase 2 "start", Phase 3 "go ahead", M6 added, P2-a…f as recommended, a note beside every number; the
Floor Stock lookup approved. Mock-up https://claude.ai/artifact/G2h1tbTPDDNX4jmmUHtPJi. No migration; SSO token unchanged.
- **Card format:** every `FieldDef` has a `note` (what the number is; tests require one); an answer may give a fuller one
  per total (`Facts.notes`, `noteOf`). Extra tables per card (`CardDef.lists`, `Facts.lists`; `copy: false` keeps one out
  of the message), `rowsTitle` / `rowsNote`, kind `percent`, `noCopy` (M4, M6: no Copy for anyone). 28 cards (M6 new).
- **M1** `customerBalances` (owe, as of today) + the customer page's paying rule (`customerInsights` trend) per customer;
  **M3** payments + van cash sales, Monday to today vs the same days last week, waiting collections apart (P2-a, P2-b);
  **M4** the last close vs the close before, entries between them biggest first, marks (cancelled after the close, van
  short, ₹2,000+, staff cash, for an earlier day); **M5** `saleFacts` before GST, this month so far vs the same days last
  month, 1st–3rd = last month vs the one before (P2-f), last year only with full records; **M6** the day sheet's cash
  (counted / expected) + the Day report's sold rule (`salesOnDays`, moved out of `src/server/day-report.ts`).
- **O1** pending orders ≥ 48 h + Floor Stock's last count (`fetchStock`, scope `stock_levels`); **O2 / O3 / O5**
  `plantBuying` = every customer's Buying & paying as the customer page reads it; **O4** orders by place (case and
  spaces folded, look-alikes from `lookAlikePlaces`). Pickers on the card page (O3 product, O4 period, O5 search).
- Code: `src/lib/answers/money-cards.ts`, `order-cards.ts`, `src/server/answers-data.ts`; `saleFacts` / `recordsFrom`
  exported from `src/server/business.ts`. Tests: `test/answers-cards.test.ts` (each card against its report on the same
  rows), `test/answers-rules.test.ts`.

## 2026-11-28 — Plant answers Phases 4 + 5: stock cards + the 8:30 morning report (v0.90.0)
Owner 2026-11-28: plan approved (P4-a…e, P5-a…d as recommended), mock-up OK (https://claude.ai/artifact/TLZ4DyBSEDRjPQsczoLMNw),
migration `0029` approved. SSO token unchanged.
- **S1–S4** (`src/lib/answers/stock-cards.ts`) from Floor Stock's facts through a new lookup scope `stock_answers`
  (`fetchStockAnswers` in `src/server/answers-data.ts`; `StockAnswers` in `packages/types`): **S1** pending demand −
  last closing per product, "make N", capped by Floor Stock's Can make (names the material that runs out first); **S2**
  materials by days left (production × recipe over 28 days, "about", rounded down); **S3** last night's count (who,
  when, materials not updated) + today's; **S4** items over 60 days of stock, top 10, no ₹. "Counted by" is `personal`
  (screen only). Source links go through `/sso/start?module=floor_stock` (`CardDef.source.module`). `RULES_VERSION` 3,
  `WORDING_VERSION` 3.
- **Ranking** (`src/lib/answers/rank.ts` `rankRules`): section 3's levels S3 (1) → S1 (2) → S2 ≤ 3 days (1) → O1 with
  stock there (2) → M2 (2) → O2 (1), at most 7, an empty level fills down. Each action: `text` (screen, may hold ₹) and
  `share` (no ₹, no phones, no staff names; checked by `leakIn`, else "See … in PlantOps").
- **Migration `0029_morning_reports.sql`:** `morning_reports` (one per plant per day: actions, the card facts, what
  couldn't be checked, summary, prepared_by) and `morning_report_marks` (Useful / Not useful, append-only, latest per
  person and action counts); FORCE RLS, `order_app` SELECT + INSERT only.
- **Job** `POST /api/cron/morning-report` (`src/server/morning-report-job.ts`; cron-job.org row 15, 08:30 IST): plants in
  `PLANT_ANSWERS_PLANTS`; saves once (`on conflict do nothing`), then `order_capture.morning_report` (push) to the owners
  only, dedupe `morning_report:<date>`. A card that fails or a module that doesn't answer is listed in `missing`.
- **Page** `/reports/answers/morning?d=` (owner; support reads, logged, no Copy / buttons): actions with level tags and
  links, Useful / Not useful (`POST /api/answers/morning/mark`, owner only), Copy as WhatsApp, the last 14 mornings.
  Button on Plant answers.
- Tests: `test/answers-stock.test.ts` (8), `test/morning-report.test.ts` (10); guard tests count the two tables. Sales 1,531.

## 2026-11-28 — Books F1: other expenses, sorting costs, Profit & Loss (v0.91.0)
Owner 2026-11-28: F1 mock-up OK (https://claude.ai/artifact/QLq6ztGnmjQ7WMVxs477wc), F1-a…F1-j as recommended, migration
`0030` approved. Plan: `docs/FINANCIALS_PHASE_PLAN.md` section 3 "F1 in detail". SSO token, platform and lookups unchanged.
- **Who (D3):** owner only (`books_view` / `books_edit` in `src/server/access.ts`); PlantOps support reads, page and file
  views logged. Accounts, Order desk, plant staff, Store keepers: 403.
- **Migration `0030_books_f1.sql`:** `pl_group` on `purchase_items` and `expense_categories` (+ UPDATE on that column);
  new `books_settings` (start date, latest row wins), `repeat_expenses` (UPDATE on its fields + `active`),
  `other_expenses` (OE-0001…, cancel columns only; unique index = one entry per repeat per month), `other_expense_files`;
  FORCE RLS, `order_app` SELECT + INSERT, no DELETE.
- **Cost groups** (`src/lib/pl-groups.ts`): one list everywhere; starter guess from a name (`guessGroup`, machines before
  bottles, membranes before chemicals). A guess counts only once the owner presses Save all on Books → Sort your costs.
  Zoho purchase lines without an item can't be sorted, so the name's guess counts for them (said on the P&L).
- **Books** (`/books`, `src/server/books.ts`): start date; Due this month (repeat expenses, Confirm with the amount
  changeable); + Other expense (cash refused → cash book; not before the start date, not in the future; the same amount
  within 3 days in the cash book, a purchase bill or another other expense → 409 "Save anyway?"; "Repeat every month"
  saves the repeat too; bill copy through the purchase-bill copy picker, `/api/books/expenses/:id/copies`, served at
  `/books/files/:id`); month list with group totals and CSV (`/api/books/csv`); cancel with a reason; repeat expenses
  (add / change / switch off). Bill copies count in the plan's Sales storage (`storageUsedBytes`).
- **Profit & Loss** (`/reports/pl`, `src/server/pl.ts` + pure `src/lib/pl.ts`; also on Reports → Business Overview): a
  column per month, clipped to the start date. Sales = `saleFacts`; cost of goods = raw material / packing / consumables
  (a purchase bill's discount / rounding shared over its lines, `shareBillDifference`); running costs = salary
  (Attendance's paid months via `salary_totals`; not paid = blank, never ₹0; Attendance off = left out and said), the
  running groups, Bad debts (write-off adjustments), Not sorted yet; Equipment / Loan EMI below the profit. "Before you
  trust this" lists unsorted costs, months without Power, salary months missing, stock change not counted (F2),
  depreciation / interest / tax later (F4 / F5). CSV `/api/reports/pl`, print.
- **Sales tab bar:** a Books tab for the owner (and support). Business Overview's charts unchanged (F1-i). No
  notifications (F1-j).
- Tests: `test/pl-lib.test.ts` (29), `test/books.test.ts` (18); guard tests count the four new tables. Sales 1,591; typecheck and `next build` pass. Not yet clicked through in a browser.

## 2026-11-28 — Books F2 + F3: stock prices, stock value, bank accounts (v0.92.0)
Owner 2026-11-28: F2 + F3 planned together, mock-up OK (https://claude.ai/artifact/Nh8jvz95zzVsGF2twyhhUH), F2-a…F2-j and
F3-a…F3-f as recommended, migration `0031` and lookup scope `stock_quantities` approved. Plan: `docs/FINANCIALS_PHASE_PLAN.md`
section 3. SSO token unchanged. Owner only (D3), support reads (logged).
- **Lookup** `stock_quantities` (Sales → Floor Stock, `src/server/stock-link.ts`): items with section kind, unit, Contents,
  recipe (bottles per box), the latest count version on or before each asked date, production in a period. Counts only;
  prices never leave Sales.
- **Rules** (`src/lib/stock-value.ts`): price per counted unit = latest purchase bill line on or before the date (after its
  discount, before GST) × bought units per counted unit (Floor Stock's Contents, e.g. 25 kg a packet; or the owner's
  `stock_factor`); else the owner's typed price; else "made from" (empty bottle ← preform, one step). Finished goods =
  recipe cost per bottle (damage allowance in) × bottles per box + the owner's extra per box. Stock value = counted units
  (loose pieces of the second number in) × price; unpriced items listed, never valued. Groups: finished; materials by the
  linked purchase item's cost group, else the name's guess; returnable jars / dispensers = other.
- **Migration `0031_books_f2_f3.sql`:** `purchase_items.stock_factor` (+ UPDATE); `stock_prices` (typed / extra, from a date,
  latest wins); `opening_stock` (per group on the start date); `bank_accounts` (last 4 digits only; UPDATE name / kind /
  active); `bank_balances` (opening on the day before the start, then month ends; a correction = new row with a reason);
  `bank_balance_files`; `bank_account_id` on other / repeat expenses. FORCE RLS, no DELETE.
- **Screens:** Books → Stock prices (`/books/stock`: link with a name suggestion, "1 bundle = N rolls", typed price, extra
  per box, filter "No price yet"), Stock value (`/books/stock/value?d=`, by group, CSV, opening stock form), Bank accounts
  (`/books/bank`: add, month-end balance with statement copy, correction with a reason, "N months not typed", switch
  off). "Paid from: Bank" on other / repeat expenses picks an account.
- **P&L:** cost of goods = opening + bought − closing for a month with the stock known at both ends (a count at most 6 days
  before the day, or the typed opening stock on the start date); else what was bought, and "Before you trust this" says
  which months; unpriced counted items listed.
- Tests: `test/stock-value-lib.test.ts` (9), `test/books-stock-bank.test.ts` (9); guard tests count the five tables. Sales 1,609, Floor Stock 210, platform 454; typecheck and `next build` pass for all three. Not yet clicked through in a browser.

## 2026-11-29 — Setup checklist, Sales' part (v0.93.0, SC-2)
Owner 2026-11-29 (`docs/SETUP_CHECKLIST_PHASE_PLAN.md`). `GET /api/plantops/setup` (outside the login proxy like the
tile): only the platform's 60-second summary ticket with `view: "setup"` (a tile ticket gets 401). `src/server/setup.ts`
works out each step from Sales' own tables (Books, GST bills, purchase ticks, cash book, 20 L month, delivered orders
without a bill) plus Floor Stock (`stock_quantities`, stock prices) and Attendance (`salary_totals`, paid months). Counts
and yes / no only; labels and links in `SETUP_STEPS` (`packages/types`). A step that doesn't apply is left out; a module
that doesn't answer gives "unknown". `linkedGroups` in `stock.ts` is now exported. No migration.
Tests: `test/setup-checklist.test.ts` (11).

## 2026-12-04 — Shop map SM1 + SM2 + SM3 (v0.94.0)
Owner 2026-12-03/04 (`docs/SHOP_MAP_PHASE_PLAN.md`, D1–D9 "all as recommended", the three phases built together).
No migration; no platform change; SSO token unchanged. One new npm package: `leaflet` 1.9.4 (bundled, no CDN).
- **SM1:** `saveLocation` warns before saving (`pinWarning` in `src/lib/shop-map.ts`): another customer's pin saved by
  the same person within 25 m in the last 30 min, or more than 50 km from the middle of the plant's other pins (≥ 5).
  Answer `{ saved: false, warning }` (200, not an error) until the screen sends `confirm: true`; the location box shows
  "Yes, I'm inside this shop: save". Paste-a-link is checked too. **Field visits from Attendance are not checked**
  (their save is a separate route; the visit is already a chosen shop) — they show on Locations to check instead.
  Customer list: counter "📍 N of M customers have a shop location" + All / Has location / No location (`?loc=`), and
  each row's pin date, for `location_view` roles. **Locations to check** (`/customers/locations-check`, new row
  `locations_check` = owner, Order desk, support): far pins, two shops within 10 m, GPS worse than ±50 m, places spelled
  more than one way (case / spaces / brackets / one letter, names of 5+ letters); Clear pin with a reason.
- **SM2:** `/map` (new row `map_view` = the `location_view` roles): Leaflet + OpenStreetMap tiles (`MAP_TILES_URL`,
  `MAP_TILES_CREDIT` to swap), one dot per pinned active customer coloured by the last order **or bill** (Zoho bills
  through the matched contact; ≤ 30 / 31–90 / over 90 days / never); filters brand / place / last order / has pending
  (pending only for `read` roles). By place (`?view=place`): spellings joined, shops, pinned, ordered 30 d; "Sales 90 d"
  (bills with GST, opening balances out) only with `ledger_totals`. `brandIndexOf` split out of `customerBrandIndex`
  so Delivery staff's map gets brand tags without the customer list right.
- **SM3:** `/route` (new row `route` = owner, desk, viewer, accounts, **delivery** (D5), support): every pending order
  with its current lines (product, unit, quantity, free; never rate or total) and the shop's pin. Tick orders (or come
  from the Pending tab's tick bar "🗺 Plan route for N orders"), start from the phone's location or stop 1; order =
  nearest next + 2-opt (straight lines); ↑ / ↓ to change; Google Maps links 9 stops each; no-pin orders last ("call
  first"); Copy as WhatsApp. Nothing stored.
- **Made while building:** the Map is a link ("🗺 Shop map" on Orders, Customers and Calls), not a new top tab (the
  tab bar is full); the route page has its own order picker (Delivery staff can't tick on the Pending tab).
Tests: `test/shop-map.test.ts` (20), access table rows, the location save test.

### 2026-12-04 — Pending summary for staff, boxes only (v0.94.1)
Owner 2026-12-04 (mock-up https://claude.ai/artifact/L5buNAQkzCyhheFfAeYAoR, "all 17, build it"). The "All pending
orders" card on the Pending tab now also shows for everyone who sees the order list: Order desk, Accounts, Plant staff
(view), Order viewer, support. New access row `pending_quantities`; `pendingSummary` removes the total, rates and
amounts on the server for them (`total: null`), and the card shows the boxes added up ("853 box") instead of ₹, with
Qty columns only. Owner's card unchanged. Plant 001: 17 active people see it. No migration; SSO token unchanged.
Tests: `test/list.test.ts`, `test/access.test.ts`.

## 2026-12-04 — Places: merge look-alike spellings (v0.95.0, G4 step 1)
Owner 2026-12-04 ("build step 1 first"; plan `docs/MORNING_REPORT_PHASE_PLAN.md` "G4", mock-up
https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G screens 1–2). **Customers → Places** (`/customers/places`): every place on
the switched-on customers with its customer count (search, "N customers ›" opens the customer list), and the look-alike
groups ("Barpali (41) · BARPALI (6) · Barpalli (2)") found by the same rule as Locations to check (`placeSpellings`).
**Merge…** (owner only): pick the right spelling or type one; every switched-on customer with the other spellings gets
it through `updateCustomerDetails` (the same change as Select → Place), one Recent changes line each; a refused customer
is skipped with the reason; at most 1,000 customers per merge. Switched-off customers and orders keep their place
(reports use the customer's place). Access rows `places` (owner, support reads, page views logged) and `places_merge`
(owner). Locations to check links to it for the owner. Code `src/server/places.ts`, `POST /api/places/merge`.
**Also fixed:** Recent changes showed "customer.details" as a raw code for every Edit customer / Select → Place /
Payment terms change since v0.45.0; now "Customer X (phone): place A → B" (name / place / mobile with values, other
fields by name). No migration; platform and SSO token unchanged. Tests: `test/places.test.ts` (6), `test/access.test.ts`.
**Next:** G4 step 2 (the place list, Sales migration shown to the owner first).

## 2026-12-05 — v0.95.1: "20 L" filter on Bills
Owner 2026-12-05 ("a filter to identify which are 20 L bills, OB20*"). Sales → Bills gets a second chip row **All bills ·
20 L (OB20 / J20) · Other bills** (`?kind=jar|other`), working with Due / Overdue / Paid / … , search and dates. 20 L =
`bills.source` 'opening' (OB20-…, C2) or 'jar_month' (J20-…, C5). `BILL_KINDS` in `src/server/ledger.ts`; test in
`test/jar-month.test.ts`. No migration; SSO token unchanged.

## 2026-12-05 — v0.96.0: Find a bill (full status from a bill or invoice number)
Owner 2026-12-05 (plan + decisions `docs/FIND_BILL_PHASE_PLAN.md`, mock-up https://claude.ai/artifact/4qgz7dyLJTrqoZCBnShFFW,
"OK, build it"). **Find a bill** box on Accounts desk, Bills and Purchase bills → `/find?q=`: any sales or purchase bill by
part of its number, Zoho GST invoice no. (INV-…), the order's old Zoho invoice no., the bill's reference, PB-number, the
vendor's invoice no. or PO; exactly one exact match (or only one match) opens the bill, else a list with each bill's status.
**Bill pages** (sales and purchase) get a status box ("Part paid · overdue 12 days", Total / Paid / Still due) and a
timeline: order entered → delivered (batch) → bill made / from Zoho / 20 L → sent to Zoho → GST INV no. (from the
`bill.gst_invoice` audit row) → each payment (undone ones with the cancel reason) → settled / written off → due date
passed → fully paid, order closed (status box also shows the customer's open / due-today / broken promise to pay,
Accounts desk readers only); purchase: recorded → bill copy → payments → due → paid. Both hidden when printing.
Readers who can't see orders (Marketing staff) get no order link or products. The Bills search also finds the INV no.
**Copy as WhatsApp message** at the bottom of both bill pages (owner 2026-12-05: "staff only, with names"): bill,
status, Total / Paid / Due, the promise and every step with who did it (`storyMessage`). Access row `find_bill` (owner, Accounts; support reads). Rules `src/lib/bill-story.ts`, queries `src/server/bill-find.ts`,
screens `src/app/bill-story.tsx`, `src/app/find/page.tsx`. No migration; platform and SSO token unchanged. Tests:
`test/find-bill.test.ts` (17), `test/access.test.ts`; Sales 1,715.

## 2026-12-05 — v0.97.0: "Order again" (copy an old order into a new one)
Owner 2026-12-05 ("a way to clone old order of a customer"; mock-up https://claude.ai/artifact/UCX2GoVzD6BXz1ZtdnQK72 approved
with two changes). **↻ Order again** on a pending or delivered order's page and under each such order on a customer's
Orders tab (Owner + Order desk = access row `enter`; never cancelled orders) opens **New order** (`/new?from=<order id>`)
with the customer and the old order's charged products and quantities. Owner's choices and why:
- **Rates are today's** (their last rate, else the Rates default), not the old order's: prices change. The line hint says
  "was ₹120 on O-0123" when today's rate differs.
- **Only products and quantities.** The note box starts with just **"Copied from O-0123"** (owner: "do not copy whole
  stuff"); the old note and the free boxes are not copied. Staff may edit the note before saving, like any note.
- **A product switched off since, or not one of the brands the customer buys, is left out** and named ("Not copied: BM 2L
  (switched off)"), so the form never offers something Save would refuse or the shop doesn't buy.
- Nothing is saved until Save: the copy is an ordinary new order with **its own new O-number**, and every New order rule
  stays (one pending order per customer, switched-off customer, …).
Code `src/server/order-copy.ts`, `src/app/new/{page,form}.tsx`, `src/app/o/[id]/page.tsx`, `src/app/account-view.tsx`.
No migration; platform and SSO token unchanged. Tests: `test/order-copy.test.ts` (4).

### 2026-12-05 — Make bill: salesperson required + better fill-in (v0.97.1)
Owner 2026-12-05: Sales by Item for November showed ₹2,64,233 (100 PlantOps bills) under "Not mentioned" because Make
bill allowed "None" and only copied the salesperson from the **same customer's** last bill.
- **Required:** the Salesperson box has no "None" (a "Pick…" prompt); the server refuses `salesperson_id: null` when the
  plant's people list could be read (a platform outage never stops billing).
- **Fill-in order** (`defaultSalesperson` in `src/server/bill-make.ts`): the customer's last PlantOps bill → who took the
  order (if on the Sales list) → the salesperson this staff member picked on their last bill. The form says which.
  An API call that leaves the field out gets the same fill-in.
No migration; platform and SSO token unchanged. Tests: `test/bill-make.test.ts` (+1).

### 2026-12-05 — Edit bill details, with a reason (v0.98.0)
Owner 2026-12-05 ("Accounts may edit a bill's details, with a reason. Never its amounts"; mock-up
https://claude.ai/artifact/3Yq81xhj5dQktDMYyhumAQ approved, migration approved).
- **Who:** owners and Accounts (access row `bill_edit`); Order desk, staff and support only read (support sees the history).
- **What:** salesperson, vehicle, reference no., terms / due date (new terms move the due date unless one is typed),
  notes, private note. Never products, quantities, rates, discounts, GST or total (cancel and make again). Not on
  cancelled bills, opening balances or 20 L bills. A reason (3–300) every time; only changed fields are saved; nothing
  changed = 400; a page that missed someone else's edit = 409 ("just changed by …").
- **History:** `bill_edits` (one row per bill per save, `changes` = field → { from, to }, reason, who / when, `batch_id`
  for many-at-once). Shown as "Details changed" steps on the bill's timeline (and in its WhatsApp copy); private-note
  words only for owners / Accounts. Audit `bill.edit` in Recent changes. Owners (+ ticked people) get a bell
  `order_capture.bill_edited`, never for their own edit. A GST bill already sent to Zoho shows "change it in Zoho too".
- **Many bills at once:** Bills → **No salesperson · N** (not cancelled, no opening / 20 L): tick bills or "Select all
  shown", then "Use each suggestion" (the customer's other bills' salesperson, else who took the order) or "One
  person", one reason; only bills still without a salesperson change (others skipped and named); one bell per batch.
- **Migration `0032_bill_edits.sql`** (approved): column UPDATE on bills (salesperson, salesperson_id, vehicle,
  reference_no, terms, due_date, notes, private_note) only; new `bill_edits` (FORCE RLS, SELECT + INSERT). Money columns
  still have no UPDATE (test). Platform: one notification kind. SSO token unchanged.
Code `src/server/bill-edit.ts`, `src/app/bills/[id]/edit-details.tsx`, `src/app/bills/bulk-salesperson.tsx`.
Tests: `test/bill-edit.test.ts` (6) + guard tests.

## 2026-12-06 — v0.100.0: the place list (G4 step 2)
Owner 2026-12-06 ("approved": migration `0033_places.sql`; G4-a…d decided 2026-11-28; mock-up
https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G screens 3–4, extra points OK'd 2026-12-04). **Sales migration `0033`**:
`places` (name, active, added_by / _name, created_at; one spelling per plant whatever the capitals, unique
`(tenant_id, lower(name))`; FORCE RLS; `order_app` SELECT + INSERT, UPDATE on `active` only, never DELETE). Customers keep
their place as text (no link column): bot, CSV, Drop, field day and reports unchanged.
- **Place box** (`src/app/place-box.tsx`, `usePlaceBox`) on Add / Edit customer, the owner's / Marketing staff's Edit
  customer, New order's new customer, Calls' new caller and Select → Place: suggests switched-on places containing what's
  typed (starting with it first, then by customers; `suggestPlaces`); a name on the list in other capitals is saved with
  the list's spelling; a name not on it asks once under the box: "Did you mean Barpali?" (same letters ignoring
  spaces / brackets / case → one letter apart → a list name at its start; `closestPlace`) → **Use Barpali** / **Add
  "Barpalli" as a new place** (owner, Order desk, Accounts, Marketing staff; G4-c) / **Keep "Barpalli"** (Delivery staff:
  saved on the customer, shows in "not on the list"). Never refuses (G4-b). Before the list is started, or if it can't be
  loaded, a plain box. Saving an Edit with the place unchanged never asks. The list loads on first focus / Save.
- **Customers → Places** (owner; support reads): "Start the list with N places" once (one per spelling ignoring capitals,
  the most used; refused once started), **Your place list** (customers per place, "added by X, 6 Dec" for places added
  after the start, + Add place, Switch off / on with a confirm), **On customers, not on the list** (Merge… into a listed
  place / Add). A switched-off place isn't suggested; customers keep it; it still counts as on the list. A merge into a
  new spelling puts it on a started list.
- Access rows `places_suggest` (who types a place: owner, desk, accounts, marketing, delivery, support), `places_add`
  (G4-c), `places_manage` (owner). API `GET / POST /api/places`, `POST /api/places/start`, `POST /api/places/[id]`
  `{ active }`. Recent changes: "Place list started with N places", "Place added to the list: X", switched off / on.
- Code `src/lib/place-list.ts` (pure), `src/server/places.ts`. Tests `test/places.test.ts` (+10), guard lists in
  `test/helpers.ts` / `append-only.test.ts`. Platform and SSO token unchanged.
- **Owner after deploy:** Customers → Places → Start the list; switch off "Not set", "Unknown", "UNknown" and landmark
  entries (or merge them first).

## 2026-12-08 — v0.104.0: GST tax invoices made in PlantOps (GI1)
Plan `docs/GST_INVOICE_PHASE_PLAN.md` (owner OK 2026-12-08). Migration `0034_gst_invoices.sql` (approved): `invoice_series`,
`invoice_format_settings`, `invoice_signatures`, `gst_filed_months` (FORCE RLS, SELECT + INSERT only); `bills` +
`invoice_no` / `invoice_series_id` / `invoice_seq` / `invoice_fy` (set only in the insert; unique per plant; only on GST
bills); `bill_settings` + `invoice_format`, `invoice_name` (column UPDATE).
- **Number on save:** once the owner sets a series (Rates → GST invoices), every bill made with the GST tick gets the next
  number inside Make bill's per-plant lock (consecutive under two saves at once, never reused after a cancel, ≤ 16
  characters, optional financial year in the number). Such bills leave the Zoho list. No series = as before (Zoho CSV).
- **Settings** (owner; support reads): series (the next number only goes up), default format, business name, signature
  upload, each format's own bank / signature / footer (+ declaration, jurisdiction for Detailed).
- **Print / PDF** `/bills/[id]/invoice?f=standard|detailed&copy=original|duplicate|triplicate`: Standard like Zoho's
  INV-001850, Detailed like the Tally-style sample (HSN summary, tax in words). Owner, Accounts, Marketing staff, support.
- **Cancel:** refused once the invoice's month is marked filed (409, "make a credit note"; marking filed comes in GI4).
- Platform branding answer gains address / city / state / pincode / phone (types optional).
Code `src/lib/invoice.ts`, `src/server/invoice.ts`, `src/app/rates/invoices/`, `src/app/bills/[id]/invoice/`.
Tests: `test/invoice-lib.test.ts` (12), `test/gst-invoice.test.ts` (13) + access / guard tests. Sales 1,793 pass.

## 2026-12-08 — v0.105.0: GSTR-1 for the CA + Mark month filed (GI4)
Plan `docs/GST_INVOICE_PHASE_PLAN.md` section 7 (owner's answers Q1–Q4 all as recommended; mock-up screens 5–7 OK, "build it").
- **Sales → Bills → GSTR-1** (`/bills/gstr1?m=YYYY-MM`): owner, Accounts, support (logged). The month's PlantOps tax invoices
  (by bill date) in B2B 4A, B2CL 5 (no GSTIN, other state, value over ₹1 lakh), B2CS 7 (by supply type + state + rate),
  HSN 12 split B2B / B2C (Zoho's `002201` read as `2201`; UQC from the unit), documents issued 13 (per series, cancelled
  counted). Cancelled invoices only in 13. Totals; checks (GSTIN check letter, HSN missing / not 4-6-8 digits, no place of
  supply, gaps in the numbers); GST bills of the month that went to Zoho and bills without the GST tick are shown, not in
  the file (owner Q1 / Q2).
- **Downloads** `GET /api/bills/gstr1/file?m=&kind=xlsx|json`: the offline tool's eight sheets (headings on row 4) or the
  portal JSON (`gstin`, `fp`, `b2b`, `b2cl`, `b2cs`, `hsn.hsn_b2b / hsn_b2c`, `doc_issue`; no empty arrays). Audited
  `gst.gstr1_download`. Refused without the plant's GSTIN.
- **Mark <month> as filed** `POST /api/bills/gstr1/filed` (owner only, the month must be over, type the month's name;
  final, owner Q4): a `gst_filed_months` row (table from `0034`), audited `gst.filed`; cancelling that month's invoices is
  then refused (GI1).
- Access rows `gstr1_view` (owner, accounts, support), `gstr1_file` (owner). No migration; platform and SSO token unchanged.
Code `src/lib/gstr1.ts` (pure), `src/server/gstr1.ts`, `src/app/bills/gstr1/`. Tests `test/gstr1-lib.test.ts` (11),
`test/gstr1.test.ts` (9).

## 2026-12-09 — v0.106.0: WhatsApp leads (WL1)
Owner 2026-12-09 (plan + mock-up `docs/WHATSAPP_LEADS_PHASE_PLAN.md`, https://claude.ai/artifact/GYB1fP9daJL3a4QzEiwHaz;
L1–L4, L6, L7 as recommended; L5: start from today, no Sheet import; migration approved).
- **Migration `0035_whatsapp_leads.sql`:** `whatsapp_leads` (L-number, the bot's Sheet id `ORD-…` as `lead_key`, unique
  per plant; phone, name, address, lines `[{code, label, quantity}]`, reason, chat time) and `lead_events` (note / order /
  not_interested / reopen, with who and when; checks tie `order_id` and `reason` to their kinds). FORCE RLS, `order_app`
  SELECT + INSERT only. Nothing stored about status.
- **Bot API** `POST /api/bot/v1/leads` (existing `ocb_…` key; 30 / min per key, 5 / min per phone; a chat time over 7
  days old refused; the same `lead_key` again = the same lead, 200, audit `bot.lead_repeat`; new = 201, audit `bot.lead`).
- **Status worked out when the page opens** (`src/lib/leads.ts`): made from the lead (order not cancelled) → else an order
  for the phone's customer (main or extra phone) within 7 days after the chat → else the newest Not interested / Open
  again. Summary for this India month: leads, became order (%), waiting, not interested, usual time to order.
- **Screens:** Leads tab (orange count of waiting leads), Orders tab link "N WhatsApp leads waiting", lead page (Call,
  WhatsApp, reason in words incl. who switched the customer off, notes, Not interested with quick reasons, Open again,
  history), Make order → New order filled in (phone, name, place, boxes by PlantOps code, note "WhatsApp lead L-0001.
  Deliver to: …"); saving links the order (`lead_id`, audit `lead.order`). Owner-only "Switch customer on and make order".
  Marketing staff reach Leads from Customers.
- **Access:** `leads_view` (owner, Order desk, Marketing staff, support), `leads_work` (owner, Order desk, Marketing staff).
- **Bell + push** `order_capture.lead` (owners + people ticked for Sales alerts): "WhatsApp lead: Name (Place)", body with
  the boxes and reason, never the phone.
- Platform: the kind only (`packages/types`). SSO token unchanged. Tests: Sales 1,880 (`test/leads.test.ts` 11); access table and
  append-only guard updated. Bot side: `order_handoff` 3.6.0.

## 2026-12-09 — v0.106.1: waiting WhatsApp leads on the customer list (WL4, decision L8)
Owner 2026-12-09, after the first live lead: "if they do not order, they should also go to the customer list with a
label: lead, not order yet". Chosen: **shown, not added** (`docs/WHATSAPP_LEADS_PHASE_PLAN.md` L8, with why).
- Sales → Customers, for people who see leads (owner, Order desk, Marketing staff; support reads): a chip row **All
  customers · WhatsApp leads, no order yet N** (`?lead=1` = only the leads) and a box **"Not customers yet: WhatsApp
  leads"** above the customers: name they typed (else "New number"), orange tag "Lead · no order yet", place (up to the
  first comma), boxes, when (red after a day), 📞, **Make order** (`enter`) and the L-number to the lead's page.
- Only **waiting** leads of numbers that are no customer (main or extra phone), one row per phone (the newest). Not
  interested or became an order = gone from the list. The search (name, place, phone digits) and the letter strip work
  on them too; the brand and shop-location filters hide them (leads have neither).
- A waiting lead of an **existing** customer (switched off, size not offered, …) shows the same tag on that customer's
  row, linking the lead.
- Nothing is stored: `customerListLeads` in `src/server/leads.ts` reads the Leads tab's own status rule. The customer is
  made only when the first order is saved (New order's rule), so the bot keeps sending that number's chats as leads.
- Accounts, Delivery staff, plant staff and viewers: no leads on the list (they don't see leads).
- No migration; platform and SSO token unchanged. Tests: `test/leads.test.ts` +1.

## 2026-12-09 — Accounts desk for Marketing staff, view-only (v0.106.2)
Owner 2026-12-09: Kedar and Dillip were taken off Accounts but "need to know the dues"; not all of Accounts. Choices as
recommended: Marketing staff (only Dillip and Kedar at plant 001), with Promise to pay.
- `accounts_desk` and `payment_promise` gain `marketing`. Never Make bill, Receive payment, Bills / Purchases / Cash tabs
  or Find a bill (their own access rows, unchanged).
- Desk home hides "collections to post" (needs `cash_view`), "GST invoices to make" (`ledger_view`) and Find a bill
  (`find_bill`) for people without those rights; the server skips those queries.
- Order stages (and the "to bill" / overdue tiles) only for people who see orders (`read`); `deskStage` refuses others
  on the server. Marketing staff alone: Customer dues only.
- Platform: the launcher's Accounts desk card for Marketing staff too (`extraCards`, `accountsDeskSummaryForUser`).
- No migration; SSO token unchanged. Tests: access, accounts-desk, promises (778), platform launcher (53).

## 2026-12-10 — v0.107.0: unfinished WhatsApp chats + Customers → Never ordered (WU1)
Owner 2026-12-09 (plan `docs/WHATSAPP_LEADS_PHASE_PLAN.md` section 4, U1–U9 decided; mock-up
https://claude.ai/artifact/XW4m4E29pubMsjb2pQYuLa; owner 2026-12-10 "just go and build it").
- **Migration `0036_unfinished_chats.sql`** (approved): `whatsapp_leads.reason` also `unfinished`; `stage` (hi / products /
  details / summary) required for `unfinished` and empty otherwise (a check); `profile_name` (WhatsApp name, ≤ 100). No
  grant change (SELECT + INSERT); existing rows unchanged.
- **Bot API** `POST /api/bot/v1/leads`: `reason: "unfinished"` + `stage`, `lines` may be empty only then; `profile_name`
  for every lead. **U3:** a second unfinished chat of the same phone on the same India day returns the first card
  (`created: false`), checked under the leads' lock (no unique index: the rule is per India day).
- **Bell (U5):** none for "said hi only"; from "picked products" a **bell-level** `order_capture.lead`
  ("Unfinished WhatsApp chat: …"). Made while building: the existing kind is reused (level bell) so the platform needs no
  deploy; muting "WhatsApp lead" also mutes these.
- **Status:** `came_back` (new) when the same phone sent a real lead within 7 days; an order within 7 days = "Came back:
  O-…" (rule L3). Not interested works as for leads.
- **Leads tab:** chip **Unfinished chats N** (waiting ones only); Waiting / Became order / Not interested and the "became
  orders" % count real leads only (U4); All shows both. The chip's own month card: N chats stopped before YES, by step, N
  came back. Card: who (typed name, else customer, else WhatsApp name tagged "WhatsApp name"), stopped time, 4-step bar,
  basket, Make order / 📞 / Not interested. Chat page: "How far they got" steps instead of "Why".
- **Customers → Never ordered** (U8, replaces v0.106.1's "WhatsApp leads, no order yet"): one row per phone that sent a
  lead or a chat and is no Sales customer, kept for good, any state; tag Lead · waiting / Chat · picked products / … ·
  not interested (reason); "Wrong number / test" only with Show switched-off. Customers with a waiting real lead keep the
  "Lead · no order yet" tag. Owner, Order desk, Marketing staff; support reads.
- Lead customers are now looked up in two queries (`customersOfPhones`) instead of one per phone.
- Make order from a "Hi" chat fills the name with the WhatsApp name; note "WhatsApp chat L-…".
- Tests: `test/leads.test.ts` 16 (+4). SSO token and platform unchanged. **Deploy:** migration `0036`, Sales, then bot
  3.7.0 (`BOT_UNFINISHED` defaults to on).

## 2026-12-15 — v0.107.4: Item filter on Sales by Item / Sales by Customer
Asked by the owner 2026-12-15. Reports → Sales by Item and Sales by Customer get an **Item** drop-down (All, or one
product sold in the period) next to Salesperson / Place / Vehicle; works with every other filter, Group by, CSV and print
(`?item=` in the address). One product = its PlantOps product (Zoho's own names for it count as the same item); lines
without a PlantOps product by their Zoho name. On Sales by Customer it answers "who bought this product". The heading
says "item: …". No migration; SSO token and platform unchanged. Tests: `test/reports.test.ts` (+1).

## 2026-12-15 — v0.107.5: tick several items
Owner 2026-12-15 ("select multiple items, maybe check box"). The Item drop-down is now **Items**: a list of tick boxes
(none ticked = all items; the box shows the item's name, or "3 items"); the address carries `?item=…&item=…` (a single
`?item=` from v0.107.4 still works), and the CSV link carries the same ticks. A ticked item not sold in the new dates stays
ticked, shown as "(not sold in this period)". Heading lists the ticked items. No migration.

## 2026-12-15 — v0.107.7: shop map full screen
Owner 2026-12-15 ("how can I see this in a big map"). The map gets a **⛶ Full screen** button (top right): the same map,
dots and filters over the whole screen; tapping a dot shows the shop's card (Directions, Call, Open) at the bottom; **✕
Close** or Esc goes back. On a PC (768 px and wider) the Shop map is 600 px high (phones unchanged, 380 px). Plan route's
map gets the same button. `LeafletMap` props `pcHeight`, `overlay`. No migration; Sales only.

## 2026-12-15 — v0.107.8: full-screen map showed only dots
Owner saw only dots in full screen (v0.107.7). Cause: the map box's className changed with full screen, so React wiped
the classes Leaflet adds (`leaflet-container` …) and the page's `img { max-width: 100% }` squeezed the tiles to nothing.
Fix: the map box's classes never change; only the box around it changes size. No migration.

### 2026-12-18 — Staff screens say "Bluemins Connect" instead of "Drop" (v0.111.1)
Owner 2026-12-18 (`docs/CONNECT_VERSION_PLAN.md` C0 row 6 / C2). The customer app's name on staff screens comes from the
plant's `DROP_APPS` entry: optional `"name"`, empty = `"<brand> Connect"` (plant 001: "Bluemins Connect"; no Railway
change). `appNameOf(tenantId)` in `src/server/drop/config.ts`; the Drop card view and Select's setup carry it. Page titles,
front-page / Customers links, the customer's card, Select say the name; texts shared by every plant (notification kinds in
`packages/types`, Recent changes lines, refusal messages, reward notes, "App phones") say "customer app". Code names,
routes, tables and access rows unchanged. No migration; SSO token unchanged. Tests: Sales 1,893 (wording updated).

### 2026-12-18 — Bluemins Connect C3: Elite customers, Sales side (v0.112.0)
Owner 2026-12-18 (`docs/CONNECT_VERSION_PLAN.md` C3; mock-up https://claude.ai/artifact/UNeh2Tm9B8rWBhWU7ReAH3 OK'd, "keep
the due in the push").
- **Migration `0037_elite.sql`** (shown to the owner): `app_access_changes.tier` ('standard' default / 'elite', in the same
  history as the switch and brands, newest row wins); `poll_answers.points_reason` + 'elite'; `app_push_outbox` kind +
  'payment_received', tab + 'payments'. Grants unchanged.
- **Staff:** the Connect card's **Customer type** (Standard / ★ Elite, owner only, confirm box, "Elite since … by …"; only
  while the shop is switched on; switching off or changing brands keeps the type); audit `drop.tier` in Recent changes /
  Activity log. Connect shops: ★ Elite tag, Elite count, All types / Standard / Elite chips (`?tier=`).
- **Points:** no purchase points for allocations made while Elite (`elitePeriods` / `isEliteOn` in `src/lib/points.ts`,
  from `tierHistory` in `src/server/drop/shops.ts`); poll answers while Elite = 0, reason 'elite', "Elite customers don't
  collect points"; polls list `points_each` 0 for Elite; Home's points line hidden; `AppPoints.elite` for the app.
- **Customer API, Elite only** (403 `not_allowed` for Standard, checked every request; `src/server/drop/elite.ts`):
  `GET /api/app/v1/deliveries` (12 months, every line, bill no. / total / due / paid state), `/payments` (12 months,
  P-number, amount, mode, bills paid; never the reference), `/statement?from&to` (= Sales' Statement rows). `session` and
  `home` carry `tier`; Home's `elite` = balance, last delivery, last payment.
- **Push** `payment_received` to Elite shops after Receive payment and a posted cash-book collection (`pushPayment` in
  `src/server/drop/push.ts`): "Payment received ₹1,250 (P-0012). Thank you. You now owe ₹3,750." (or "Nothing is due
  now." / "You have ₹500 paid in advance.").
- Platform and SSO token unchanged. Tests: `test/drop-elite.test.ts` (10); three older Connect tests now also expect
  `tier` / `elite`.
- **Deploy:** migration `0037` first, then `order-capture`. App 0.6 (the Elite screens) after this is live.

### 2026-12-18 — Bluemins Connect 0.7: order from the app, wanted day, Elite certificates (v0.113.0)
Owner 2026-12-18 (`docs/CONNECT_VERSION_PLAN.md` "Owner's new list"; mock-up https://claude.ai/artifact/WEtFYpwkNzgmF3s8tz7hUF
OK'd, "all three as recommended").
- **Migration `0038_app_orders.sql`** (shown in the plan): `orders.from_app` (default false), `wanted_date`, `wanted_half`
  ('morning' / 'afternoon' / 'any'); both or neither, only on app orders. Grants unchanged (orders are written once).
- **Customer API** (`src/server/drop/orders.ts`): `GET /api/app/v1/order-form` (the shop's brands' active products with
  size / pack / unit, "Order again" boxes of the last delivered order, six days from tomorrow or the day after past the
  cut-off, skipping closed days, its pending order) and `POST /api/app/v1/orders` (request key, 1–20 lines of 1–200 boxes,
  a day offered, half, note ≤ 200). Saved by `saveOrder` at the customer's last rate, else the Rates default; one pending
  order per shop (409 `order_pending`); 10 an hour per shop; audit `app.order`. Never a rate or amount in either answer.
  After the answer: the usual new-order alert with "(Connect)" and "Wants it …", and the shop's "Order received" push.
- **`GET /api/app/v1/certificates`** (Elite only, `src/server/drop/certificates.ts`): Document Store's public list
  (`documents_url` in the plant's `DROP_APPS` entry), field by field, file links absolute, 10-minute cache, the cached copy
  when Document Store is down; `set_up: false` without `documents_url`.
- **`DROP_APPS` entry** gains optional `order_cutoff` ("HH:MM", default "16:00"), `no_delivery_days` (0–6, default [0])
  and `documents_url`.
- **Staff:** "Connect" tag and "Wanted Sat 19 Dec, morning" on the order list cards, "From Bluemins Connect" + "Customer
  wants it …" on the order page, "Wants it: …" in Copy as WhatsApp, CSV columns "From app", "Wanted delivery" at the end.
- Platform and SSO token unchanged. Tests: `test/drop-orders.test.ts` (13); four CSV tests moved to the new last columns.
- **Deploy:** migration `0038`, then `order-capture` (add `documents_url`), then app 0.7.0.

### 2026-12-18 — Bluemins Connect 0.8 + 0.9: schemes, damaged boxes, new shops (v0.114.0)
Owner 2026-12-18 ("let's do 0.8 and 0.9 together"; answers and reasons in `docs/CONNECT_VERSION_PLAN.md` "0.8 + 0.9";
mock-up https://claude.ai/artifact/TbCyDxMN2PwiW8GuoTLr6R; one login screen and the Shop profile decided after it).
- **Migration `0039_returns_schemes_signups.sql`** (to show the owner before deploying): `return_requests` (R-0001…, one
  per product per delivery), `return_request_files` (photos ≤ 5 MB, Sales storage, counted in the plan's limit, in the
  nightly backup), `return_decisions` (replace / decline, once), `return_replacements` (the order the free boxes went
  on), `schemes` (UPDATE only `ended_at`, `ended_by_name`), `app_signups`, `app_profiles` (every save), `app_signup_checks`
  (accepted / rejected, once); `app_login_codes.customer_id` nullable + `for_signup`; customer types + hotel, restaurant,
  banquet, catering, canteen, other; push kind `return_decided` + tab `deliveries`. FORCE RLS, `order_app` SELECT + INSERT.
- **Schemes** (`src/server/schemes.ts`; Rates → Schemes, owner; support reads): every N paid boxes of one product in one
  order → M free (`schemeFree`), only orders from the app of non-Elite shops (`schemeLines` in `appCreateOrder`), worth
  the line's rate; one per product **and customer type** at a time; shown on the app's Home and order screen. Audit
  `scheme.add` (with the types) / `scheme.end`.
- **Per customer type** (owner 2026-12-18): `schemes.customer_types` (≥ 1 of `BUSINESS_TYPES`, `src/lib/business-type.ts`).
  A shop's type = Sales' `customer_type` when it is a business kind (`shopType`); none = no scheme, no free boxes, and Home's
  `scheme_ask` (Standard, a scheme running on its products for any type) shows one-tap chips → `POST
  /api/app/v1/profile/type` (only while Sales holds no business type, else 409 `type_set`; audit `customer.app_type`). The
  Shop profile fills an empty type too; after that the app shows it fixed (`type_locked`) and staff change it in Sales.
  Rates → Schemes: type ticks on the form, "For …" on each scheme, and "By customer type" (running / later schemes and the
  switched-on customers of each type, plus those with no type).
- **Damaged boxes** (`src/server/returns.ts`): Elite `POST /api/app/v1/returns` (a delivered order within 7 days, a charged
  product, ≤ the boxes delivered, 10 a day) + `POST /api/app/v1/returns/<id>/photos` (raw image, 3 within 30 minutes);
  Elite Deliveries carry `ref`, `sku_id` per charged line, `can_report`, `returns`. Staff `/returns` (owner, Order desk
  decide; Accounts, support read; photos at `/return-photos/<id>`, support views logged); Replace adds free lines to the
  pending order now (new version, "changed" + note events) or waits and `saveOrder` adds them to the next order of any
  kind (`withReplacements`); the shop gets a push. Front-page banner "N damaged-box requests waiting"; customer page list.
- **New shops** (`src/server/drop/signup.ts`; off until `"new_shops": true` in `DROP_APPS`, cap `new_shops_per_day`,
  default 30): `login/start` sends a sign-up code to a number that is no customer (same answer for every number);
  `login/verify` makes the customer "New shop 98765 43210" / "Not given yet", access on as Standard (main brand only),
  `app_signups`, a session, and answers `new_shop: true`; staff get `order_capture.app_signup`. `GET/POST
  /api/app/v1/profile` (business kind, name, contact, place, landmark): kept every time; fills the customer while the
  call is still to make. Mark delivered refused until "Accepted after call" (`requireChecked` in `deliverOrder`); "Not a
  real shop" switches the customer and app off, ends sessions, cancels pending orders. Tag "New shop: call first" on the
  order cards; amber card with both buttons on the order page and the customer page; the profile shown there.
- Platform: kinds `order_capture.return_request`, `order_capture.app_signup` (types only). SSO token unchanged.
- Tests: `test/drop-returns.test.ts` (11); inventory tests updated (tables, access rows, answer fields, append-only).
- **Deploy:** migrations `0038` + `0039`, then `order-capture` (`DROP_APPS`: `documents_url`, `new_shops`), then the
  platform, then app 0.9.0 (versionCode 9). Privacy page + Play Data safety first (photos; numbers that aren't customers).

## 2026-12-19 — Bluemins Connect is ON by default (v0.114.1)

Owner 2026-12-19: "make it default ON" (was off until the owner switched each shop on).
- A customer with no saved setting can use the app: Standard, main brand only (`DEFAULT` in `src/server/drop/shops.ts`).
  This covers existing customers never set, as well as new ones. A saved "off" stays off, incl. "Not a real shop".
- Still needed to log in: the customer is active and the phone is theirs (WhatsApp code). Elite stays the owner's choice.
- Connect shops now lists every active customer not switched off. "Change many at once" → off still works.
- No migration; platform and SSO token unchanged. Tests: `test/drop-access.test.ts`.

## 2026-12-19 — Orders from the app were refused (B-27, v0.114.2)

Reported by the owner 2026-12-19. App 0.9.0 sends `lines: [{ sku_id, qty }]`; `AppOrderInput` (`src/server/drop/orders.ts`)
took only `quantity`, so every app order got 400 "Invalid request", Elite and Standard alike.
- Sales takes `qty` or `quantity` (exactly one; whole number 1–200; anything else still 400). Fixed on the server so the
  0.9.0 build already uploaded to Play works as it is. App 0.9.1 sends `quantity` and shows the order buttons first on Home.
- Why the tests missed it: the app's test checked `qty`, Sales' test sent `quantity`. `test/drop-orders.test.ts` now
  sends the body exactly as the app does. The app's other forms were compared with Sales and match.
- No migration; platform and SSO token unchanged.

## 2026-12-19 — Weekly polls open by themselves (v0.115.0)

Owner 2026-12-19; rules, questions and why: `docs/CONNECT_POLLS.md`.
- `src/lib/poll-bank.ts` (pure): the 16 questions, order (least asked, then the list), next Monday, top answer. Never change
  or reuse a `key`: saved polls point to it.
- `src/server/drop/weekly-polls.ts`: `weeklyPolls` (page), `setWeekly` (owner; on / off, skip / use; append-only
  `poll_auto_changes`, newest counts), `openWeeklyPoll` (called by `runPushJob` before the pushes are queued).
- A weekly poll is an ordinary row in `polls` with `bank_key` + `bank_week`; a unique index allows one per plant per week.
- Access: existing `drop_polls` / `drop_polls_view`. Recent changes: switched on / off, skipped / used again, published.
- Migration `0040_weekly_polls.sql`. Tests: `test/weekly-polls.test.ts`.

## 2026-12-19 — Sales by Item: "Avg price" column (v0.115.1)

Owner 2026-12-19. Next to the existing columns, on items, group lines, the total and the CSV: amount ÷ quantity sold
(`avgPrice` in `src/lib/report.ts`). Follows the before / with GST filter; free boxes left out, so a scheme doesn't make
the price look lower; "—" when only free boxes. Sales by Customer unchanged. No migration; platform and SSO token unchanged.

## 2026-12-19 — Receivables: item filter + print on one page (v0.115.2)
Owner 2026-12-19 ("item wise filter", "the PDF should come in one page"). All four Receivables reports: an **Items** tick list
(same as Sales by Item), page + CSV; counts the **whole bill** of every bill that has a ticked item, because payments are
made on a bill, not on an item (opening balances, free boxes and advances drop out; the report says so). **Print** has its
own sheet: one A4 page whenever readable (two columns side by side from about 75 customers, up to about 220; longer
reports run on to more pages, text never smaller).
- Code: `src/lib/receivables.ts` (`RecFilter.items`), `billItems` in `src/server/reports.ts`, `src/app/reports/item-filter.tsx`,
  `src/app/reports/receivables/print-sheet.tsx`, layout rules `src/lib/print-fit.ts`. Aging with two columns cuts long names.
- Checked: PDFs made with headless Chrome from made-up rows (40 / 100 / 199 customers = 1 page, 400 = 3). Not yet on the live copy.
- Tests: `test/print-fit.test.ts`, item cases in `test/receivables-lib.test.ts` and `test/reports.test.ts`.

## 2026-12-19 — Sales by Customer: "Avg price" column (v0.115.3)

Owner 2026-12-19. Same rule as Sales by Item (`avgPrice`), on customers, group lines, the total and the CSV. It is across
every product the customer bought, so a note says to pick one item to compare customers. No migration.

## 2026-12-19 — 20 L tile: 20 L dues apart from the boxes (v0.116.0)

Owner 2026-12-19. Decisions with why, and how it works: `docs/JAR_ACCOUNT_PHASE_PLAN.md`.
- New pages `/jar` (Dues), `/jar/customers`, `/jar/payments`, `/jar/month`, `/jar/import`, `/jar/check` (Buys both),
  `/jar/<customer>`; `src/server/jar-account.ts`, `src/server/jar-sql.ts`. Cash loses its "20 L" tab.
- Sales leaves 20 L out of bills, payments, balances, customer list, Accounts desk, Receivables, day report, answers, CSVs.
- Migration `0041_jar_account.sql`: `payments.account` (+ UPDATE grant on that column only), `collection_lines.account`.
- Access rows `jar_view`, `jar_payments`, `jar_check`, `payment_move`. Audit `payment.move`. Summary view `jar` (platform card).
- Made while building: month update and 20 L money paid ahead (plan, "How it works"); a 20 L payment sends no Connect push;
  "Cancel this due" on the customer's 20 L page (owner, Accounts) replaces cancelling the OB20 / J20 bill.
- Tests: `test/jar-account.test.ts` (9), updated `jar-month`, `collections`, `access`.

## 2026-12-19 — 20 L: view only for everyone but the owner (v0.116.1)

Owner 2026-12-19, because the other 20 L app keeps the transactions. Access row `jar_edit` (owner), checked in `receiveInTx`,
`cancelBill`, `cancelPayment` (also older payments that paid 20 L dues), `postLine` and `turnDownLine`; write-off was already
owner-only. Accounts still save collections on the day sheet; a 20 L line waits for the owner. No migration.
