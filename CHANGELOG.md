# Changelog

One entry per release. Every hosted copy (`docs/deployments/`) runs one of these releases. **Migrations**
lists the new database migrations: run `./scripts/railway-migrate.sh <copy>` for each copy **before**
deploying a release that has any (docs/DEPLOY.md, "Releasing an update").

## v0.111.0 — 2026-12-16 — Document Store: licences and lab reports on bluemins.life

Owner, 2026-12-16 (docs/PUBLIC_DOCUMENTS_PHASE_PLAN.md P1–P3; mock-up https://claude.ai/artifact/Pevt1FSy2mvdp6nXhTQCo9).
**Migration:** Document Store `0003_public_documents.sql` (`public_listings`, `public_views`; FORCE RLS; SELECT + INSERT,
UPDATE on `public_views.views` only). **New variables on `document-store`:** `PUBLIC_SITE_ORIGINS=https://bluemins.life`,
`PUBLIC_SITE_PAGE=https://bluemins.life/certificates.html`. Platform: the plant-by-code lookup also answers Document Store.
SSO token unchanged. **Deploy:** migration, `document-store`, `platform`, then push the website repo.
- **"Show on public website"** on a document's page (owner only; support reads): public name, line, kind; opened count.
- **🌐 Public website** page: the order of the shown documents.
- Public read API `GET /public/<code>/documents.json` and `/public/<code>/files/<id>` (no login, rate-limited, latest
  version only, expired documents shown as "Renewal in progress" without a file).
- bluemins.life `certificates.html` reads the live list and opens the PDF on the page; old `certifications_*.html`
  addresses forward to it.

## v0.103.0 — 2026-12-06 — Attendance: share the Month plan with chosen people

Owner, 2026-12-06 (docs/MONTH_PLAN_PHASE_PLAN.md section 5b, MP9–MP12; mock-up https://claude.ai/artifact/2K2gB5Lv3DxAt8nQv6BHWv).
**Migration:** Attendance `0017_plan_shares.sql` (`plan_shares`, append-only, FORCE RLS). Already applied on the shared copy
by the v0.102.0 migrate run. Platform and SSO token unchanged.
- **Staff → person → "Can see Month plan"** (owner only; nobody ticked at the start).
- A ticked person gets a **Month plan** tab: today and later, view only, no notes, no days gone by.
- The Month plan page tells owners who it is shared with.

## v0.100.0 — 2026-12-06 — Sales: the place list (G4 step 2)

Owner, 2026-12-06 (docs/MORNING_REPORT_PHASE_PLAN.md "G4"; mock-up https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G screens 3–4).
**Migration:** Sales `0033_places.sql` (`places`, FORCE RLS, SELECT + INSERT, UPDATE on `active` only; never DELETE).
Platform and SSO token unchanged.
- **Place box** on Add / Edit customer, New order (new customer), Calls (new caller) and Select → Place: suggests places
  from the plant's list while typing; a name not on the list asks once: "Did you mean Barpali?" → Use it / Add as a new
  place (owner, Order desk, Accounts, Marketing staff) / Keep it (Delivery staff). Never refuses a name.
- **Customers → Places** (owner): start the list once from the places in use, + Add place, switch a place off / on, and
  "On customers, not on the list" (bot, CSV, Drop) with Merge / Add. Customers keep their place as text.

## v0.99.0 — 2026-12-05 — Attendance: Month plan

Owner, 2026-12-05 (docs/MONTH_PLAN_PHASE_PLAN.md, MP1–MP8; mock-up https://claude.ai/artifact/6dNMnGChREw6RCWfzXPmt8).
**Migration:** Attendance `0015_month_plan.sql` (`plan_days`, append-only, FORCE RLS; `plant_settings.min_on_duty` + its
UPDATE grant). Platform and SSO token unchanged.
- **Attendance → Month plan** (owner + Supervisor; support reads): one row per Plant staff person, a box per day:
  Working / Weekly off / Leave (told in advance) / Holiday + note. This month and the next 2, changeable from today on.
- Days gone by show who came; with a plan, "absent, not planned" and "came on a planned day off" stand out.
- "On duty" row, amber below the owner's minimum (Settings, default 7, empty = off). "Copy weekly offs from last month".
- Only for planning: attendance, alerts and salary are unchanged. Staff never see it.

## v0.93.0 — 2026-11-29 — Setup checklist on Business details (SC-1 + SC-2)

Owner, 2026-11-29 (docs/SETUP_CHECKLIST_PHASE_PLAN.md, SC1–SC4 approved; mock-up https://claude.ai/artifact/P6S6mX9abAcQxCTZF8r4do).
**No migration.** SSO token unchanged; the summary request token gains the view `"setup"` (approved). **Deploy Sales before
the platform** (an older Sales answers 404 and its cards say "Couldn't check right now").
- **Business details → Setup checklist** (owners; super_admin reads it on the plant page): one card per feature with
  "done / total", each step Done / In progress / To do / Waiting / Couldn't check, worked out live from the plant's own data
  each time the page opens. Nothing is ticked by hand and nothing is stored. Open steps link to their screen.
- **Platform steps:** address, phone, logo + colour, customer support phone + hours, GSTIN (when products carry GST), a GST
  rate on every product, phone alerts on for every owner (not on super_admin's copy: its login can't read phone
  subscriptions).
- **Sales steps** (`GET /api/plantops/setup`, platform ticket with view "setup" only): Books (start date, sorting, bank
  opening and month-end balances, repeat expenses, electricity every month, stock prices, opening stock, salary paid in
  Attendance), GST bills (salesperson, waiting for the Zoho file), purchase bills from GST vendors ticked, cash book started,
  vehicles, last month's 20 L update, delivered orders without a bill. Counts and yes / no only, never money or names.
- Step labels, reasons and links: `SETUP_STEPS` / `SETUP_FEATURES` in `packages/types`.

## v0.88.0 — 2026-11-24 — Plant answers, Phase 1

Owner, 2026-11-24 (docs/MORNING_REPORT_PHASE_PLAN.md Phase 1, P1-a/b/c as recommended). **No migration.** Sales only;
platform and SSO token unchanged. **New setting** on `order-capture`: `PLANT_ANSWERS_PLANTS` (plant ids; empty = off).
- **Reports → Plant answers** (owner; support reads, logged, no Copy, no private questions): the 27 questions by area, the
  unbuilt ones greyed with their phase.
- **M2 "Which bills are over 30 days? Call these first"**: the Receivables rules (more than 30 days past due, still owing),
  largest first, with Call / WhatsApp. Sentence, as-of time and a link to Receivables → Aging Details.
- **Copy as WhatsApp message** (owner): names, places, bill numbers and days only; a last check refuses any amount or phone
  number; a mobile inside a customer's name is masked (`xxxxxx3831`).
- Every answer records how it was made (rules v1, wording v1), ready for AI later without a rewrite. No AI code.

## v0.87.0 — 2026-11-23 — Promise to pay

Owner, 2026-11-23. **Migration:** Sales `0028_payment_promises.sql` (approved: one new table, FORCE RLS, `order_app` SELECT +
INSERT only). Sales only; platform and SSO token unchanged.
- **Promise to pay** on Accounts desk → Customer dues (owner, Accounts; support reads): date (up to 90 days), optional amount
  (not above the due), note. Never changes a bill, payment or due. A new date is a new row; the old one stays.
- Worked out from payments, never stored: Promised, Due today, Kept, Paid late, Promise broken, Date changed.
- Call order: broken, due today, the usual order, then customers promising a later date. Today's work shows promises due
  today and broken; each card shows "Kept N of M" and the history.

## v0.86.0 — 2026-11-23 — Accounts desk

Owner, 2026-11-23 (mock-up https://claude.ai/artifact/CGpGYjfaZdGYaUeCgwSHG6). **No migration.** Sales + platform (a new
summary view `accounts_desk` in `packages/types`); SSO token unchanged. Deploy Sales with or before the platform: until
Sales has it, the new card says "Numbers unavailable".
- **Accounts desk** (`/accounts`; owner, Accounts; support read-only): Today's work (to bill, customers overdue,
  collections to post, GST invoices to make) and how many orders are at each stage; a stage opens its orders, oldest
  first, with Make bill / Receive payment.
- **Customer dues** (`/accounts/dues`): one card per customer who owes, most overdue first, with due, overdue, oldest
  bill, last payment, advance held, search, place / salesperson / only-overdue filters, and Call, WhatsApp, Receive
  payment, Statement. No plant-wide ₹ total and no CSV (owner).
- Launcher card "Accounts desk" (counts only) for owners and Accounts, and a button on the Sales front page.

## v0.83.0 — 2026-11-20 — Write off dues, batch no. on delivery, Business Overview by month

Owner, 2026-11-20 (mock-ups https://claude.ai/artifact/YcBpa2f8NdCh4GxTeHhCMt and
https://claude.ai/artifact/HwDgeAgGF1k1KwkwprzFwr). **Migration:** Sales `0027_delivery_batch.sql` (already applied on
the shared copy on 2026-11-20 with v0.82.0's run). Sales only; platform and SSO token unchanged. Goes live together
with v0.82.0.
- **Write off dues** (owner only; Accounts and support see them): "Write off dues…" on a customer's page, the unpaid
  bills ticked, date and reason; each bill gets a `write_off` adjustment for what it still owes (no database change:
  `bill_adjustments` had the kind since `0008`). No undo; a later payment stays as the customer's advance. Bills show
  **Written off** (customer page, bill page, Sales → Bills with a new filter); the customer page gets a "Written off ₹…"
  tag and box, a timeline line and "Written off B-…" statement rows; the owner's customer list a red tag; New order a
  warning (never a block); Reports → Receivables → **Written off** (period, CSV, print). Receivables, "Customers owe
  you" and the totals already left adjustments out.
- **Batch no. on Mark delivered** replaces the Zoho invoice no. box (old orders keep theirs): optional, one per order,
  saved in capitals (`PV144`, or `PV144, PV145` for a mixed load). Shown on the order, its History, the Delivered list,
  the bill page and the orders CSV (new last column "Batch").
- **Business Overview:** a Month choice beside "Last 12 months / This financial year": one month, day by day.

## v0.82.0 — 2026-11-20 — Bill copy on purchase bills

Owner, 2026-11-20. **Migrations:** Sales `0026_purchase_bill_files.sql`. SSO token unchanged.
- **+ Purchase bill:** optional Bill copy box: one PDF (≤ 10 MB) or up to 3 photos, made smaller on the phone.
- **A purchase bill's page:** Bill copy section (photos, PDFs to open / save, who added each) and "+ Add bill copy"
  (Zoho-imported bills too). Owner and Accounts add; support reads (logged); Store keepers never. Never deleted.
- Purchase bills list: 📎 on bills with a copy. Plan screen: "Sales storage (MB)".
- **Deploy:** on `order-capture` a volume at `/data`, `ORDER_STORAGE_DIR=/data/sales`, `RAILWAY_RUN_UID=0`, the five
  `BACKUP_*` variables; GitHub variable `ORDER_BACKUP_FILES=on`. Deploy Sales and the platform.

## v0.81.0 — 2026-11-16 — Sales → Customers: brand filter

Owner, 2026-11-16. No migration; platform and SSO token unchanged.
- A **Brand** row above the A–Z letters: All · each brand with its customer count · No brand yet. Works together with
  the letters, search and "Show switched-off"; kept in the address (`?b=`).

## v0.80.0 — 2026-11-16 — GST tag on bill lists + "GST bill" tick on purchase bills

Owner, 2026-11-16. **Migration:** Sales `0025_purchase_gst_tick.sql` (`purchase_bills.gst_bill`, default false, UPDATE on
that column only). Platform and SSO token unchanged.
- Sales → Bills and Purchases → Purchase bills show a blue **GST** tag on GST bills.
- Sales bills: GST tick, Zoho GST, or a Zoho GST invoice no. typed. Purchase bills: the new **GST bill** tick (on the new
  bill form, pre-ticked when the vendor has a GSTIN; owner / Accounts change it on the bill page, audited). Existing
  purchase bills start unticked.

## v0.68.0 — 2026-11-12 — Cash book C5: 20 L month update

Owner, 2026-11-12. **Migration:** Sales `0021_jar_months.sql` (bills may be `jar_month`; `jar_imports.kind` + `month`; new
table `jar_month_lines`, FORCE RLS, SELECT + INSERT only). Platform and SSO token unchanged.
- **Cash → 20 L → Month update** (owner): upload the 20 L app's Remaining report for a month; what it shows more than
  PlantOps becomes that month's 20 L bill (J20-…); lower ones are flagged; customers who also buy boxes are left for the
  owner to type. Undo a month (while none of its bills has a payment) to bring it in again.

## v0.67.0 — 2026-11-12 — Cash book C4: staff advances linked to Attendance + With staff

Owner, 2026-11-12. **Migrations:** Sales `0020_staff_cash_link.sql` (two new tables `attendance_sends`,
`staff_cash_spends`; `cash_entries.returns_entry_id`; "Took back" may say advance / plant spending; FORCE RLS, no DELETE)
and Attendance `0013_cash_book_link.sql` (`salary_advances.source_ref`). Platform: one new alert kind
(`order_capture.cash_advance_failed`). SSO token unchanged.
- **Sales cash book:** an advance against salary goes to a picked employee and reaches Attendance automatically (or shows
  why not, with Send again); "Took back" for an advance; a new **With staff** tab (cash given for plant spending, what
  came back, what was spent).
- **Attendance:** receives those advances (`POST /api/cashbook/v1/advances`, key `atc_…` per plant). New settings:
  `ATTEND_CASHBOOK_KEYS` on attendance-salary and on order-capture, `ATTEND_URL` on order-capture
  (`pnpm --filter attendance-salary cashbook:key <plant>`). Without them nothing is sent (the cash book works as before).

## v0.55.0 — 2026-11-09 — Drop Phase 6: push notifications + the bottle's look

Owner, 2026-11-09. **Migration:** Sales `0015_drop_push.sql` (two new tables, FORCE RLS, SELECT + INSERT, retry /
removal columns only). Platform: one new alert kind (`order_capture.drop_push_failed`). SSO token unchanged.
- Shops' phones get pushes: order received / delivered (sizes and boxes, never money), new poll, free box on its way,
  points ending (1 Dec, 15 Jan). New setting `FCM_SERVICE_ACCOUNT` on `order-capture`; new cron-job.org job
  `POST /api/cron/drop-push` every 5 minutes.
- Drop 0.3.0: pushes, and the look of the bottle label (label blue, sky-blue water, the real bottle shapes, new icon
  and launch screen).

## v0.54.0 — 2026-11-09 — Drop Phase 5: the customer app + its look

Owner, 2026-11-09. **No migration.** Platform and SSO token unchanged.
- **Drop app** (`apps/drop`, Drop 0.2.0, debug-signed APK, Android): login with a WhatsApp code, Home, Points, Polls.
  Fixed: the app crashed on a tab switch (Polls). New Drop icon (round and themed) and launch screen.
- **Sales:** `/api/app/v1/look` (plant name, brand colour, logo yes / no, support phone and hours) and `/api/app/v1/logo`
  for the app's header and login screen.

## v0.53.1 — 2026-11-09 — Sales: Drop polls easier to find, sample poll, close date

Owner, 2026-11-09. **No migration.** Platform and SSO token unchanged.
- **Drop polls** link on the owner's Sales front page (was only under Customers).
- New poll: **Fill in a sample poll** (pre-fills a question and choices; nothing saved until Publish).
- Poll pages show the last day a poll is open ("15 Nov, 11:59 pm") instead of the midnight after it ("16 Nov, 12:00 am").

## v0.53.0 — 2026-11-09 — Attendance: a person's own holiday list

Owner, 2026-11-09, for Ramu at plant 001. **Migration:** Attendance `0012_person_holidays.sql` (one append-only table,
FORCE RLS, SELECT + INSERT). Platform and SSO token unchanged.
- Staff → person → **Holidays** (owner; support reads): paste the holiday sheet from Excel with **Start from**, or add one
  day; mark one festival per choice group as **choice leave**; Remove. Months already marked paid can't change.
- **Rule 24:** a Paid holiday is a paid day; worked, 1 extra day's pay (at most a full day). A choice leave is paid
  when not worked. Other festivals are normal days.
- The month calendar shows Paid holidays ("🎉 Diwali"); choice leave shows on the salary strip, panel, slip and CSV only.
  Attendance CSV "Paid holiday"; salary CSV "Paid holidays", "Choice leave days", "Holiday work pay".

## v0.46.1 — 2026-11-07 — Customers tile for Marketing staff with an order role

Owner, 2026-11-07: Dillip (Order desk + Accounts + Marketing staff) saw only his Sales "Bills" tile. **No migration.**
- Marketing staff who also hold Order desk, Accounts or Delivery staff get a **Customers** card on the launcher (opens
  Sales → Customers): N customers · N added this week · N without shop location. No plant money; never the Reports card.
- Marketing staff only (e.g. Kedar): unchanged, their Sales tile is already "Customers".

## v0.46.0 — 2026-11-07 — New role Marketing staff (Sales customers)

Owner, 2026-11-07: "a role Marketing staff who will have access to Contacts + edit customer details … they see the
amount … because they interact with customers". **Migration:** platform `0027_marketing_staff.sql` (one role row).
SSO token unchanged.
- **Marketing staff** (Sales): the Customers list (lands there), a customer's page with bills, payments and the
  statement (read-only, with amounts), Edit customer for every field **incl. the mobile** (with a reason), add customers,
  comments, contact persons, Shop locations and "📍 Save my location here".
- **Owner only, refused on the server:** GST details (legal name, treatment, GSTIN, state, billing address) and payment
  terms; clearing a pin or pasting a Maps link stays owner / Order desk as before.
- **Never:** orders (no list, no Orders tab, order numbers on bills as plain text), the plant-wide Bills / Payments
  lists, plant totals, Reports, CSV, Rates, Zoho import / match. Never ticked for alerts.
- Tile "Customers": N customers · N added this week · N without shop location (new summary view `marketing`).
- With Order desk or Accounts: both sets of rights; with Delivery staff: Calls too.

## v0.45.3 — 2026-11-07 — "Link by mobile" brings in every contact with a mobile

Owner, 2026-11-07: "first take all to PlantOps, then a strategy to merge". **No migration.**
- Contacts that share a mobile (no customer has it) now become **one new customer per mobile**, named after the contact
  billed most recently; every contact with that mobile is linked to it. So "To match" ends empty of contacts with a
  mobile. Names are merged / tidied later (Edit customer, unlink / link).
- Plant 001: the 80 left by v0.45.2 → 34 customers.

## v0.45.2 — 2026-11-07 — Match Zoho customers: "Link by mobile"

Owner, 2026-11-07: Zoho contacts not tied to a customer can't take payments; the same mobile is the same person.
**No migration.**
- Match Zoho customers → To match: "Link by mobile (N)" (owner only, counts shown and confirmed first). A contact whose
  mobile is a customer's is linked to that customer; a contact with a mobile no customer and no other unmatched contact
  has becomes a new customer (Zoho name, place from the brackets, else "Not set") and is linked. Contacts sharing a
  mobile stay for the owner. One "linked" history row per contact; each can be unlinked later.
- Plant 001 (live, 7 Nov): 102 to existing customers, 343 new customers, 80 left.

## v0.45.1 — 2026-11-07 — Match Zoho customers: link all contacts with no mobile to one customer

Owner, 2026-11-07: staff couldn't take payments on Zoho contacts that aren't linked to a customer; the ~346 Zoho
contacts with no mobile go to one "Retail Customer" (7999293831). **No migration.**
- Match Zoho customers → To match: a card "N contacts to match have no mobile → Link all N to one customer…" (owner
  only). Mobile + name + place; the customer with that mobile is used if there is one (its name kept), else added.
  Only unlinked contacts without a mobile move; each gets its own "linked" history row and can be unlinked later.
- Their bills and payments then sit on that customer's account; on Receive payment tick the bill being paid.

## v0.45.0 — 2026-11-07 — Customer page Part 2: Edit, GST details, comments, contact persons, shop location

Owner, 2026-11-07 (`docs/CUSTOMER_PAGE_PHASE_PLAN.md`, decisions D2–D8). **Migrations:** Sales `0010_customer_details.sql`
(approved by the owner): new optional customer columns, a GST bill's "billed to" copy on bills, and three new tables
(`customer_comments`, `customer_persons`, `customer_locations`; FORCE RLS, no DELETE). Run
`./scripts/railway-migrate.sh shared` before deploying.
- **Calling name vs GST details (D8):** in Sales the name is the calling name everywhere (order form, lists, ordinary
  bills). A separate **GST details** block (legal name, GST treatment, GSTIN, GST state, billing address) is used only
  by GST bills and the Zoho file.
- **Edit customer** (owner only): calling name, place, mobile (with a reason; refused if another customer has the
  number), other phone, email, customer type, payment terms, delivery address + landmark, GST details. Every change in
  the timeline.
- **Comments** tab (owner writes; never changed) and **Contact persons** (switched off, never deleted).
- **Shop location:** "📍 Save my location here" (waits for good GPS; worse than ±150 m refused) for owner, Order desk,
  Accounts and **Delivery staff**; the owner can paste a Google Maps link; Order desk / owner clear a wrong pin with a
  reason. "📍 Open in Google Maps" on the customer page. New **Shop locations** screen (Calls → Shop locations;
  customer list "📍 Location" for Order desk): search, the pin, no money.
- **Make bill → GST:** the GST details block (legal name, address; consumer / unregistered without a GSTIN), filled
  from the customer (else the linked Zoho contact's name); a registered business needs the billing address; saved on
  the customer for the next GST bill; the bill keeps a copy. **Zoho file:** "Customer Name" = the legal name (Zoho
  finds its contact), GST treatment business_gst / business_none / consumer, Billing Address / City / State / Code /
  Country columns.
- Platform: Delivery staff described as "Calls + shop locations". SSO token unchanged.

## v0.44.0 — 2026-11-07 — Customers card + customer page like Zoho (Part 1)

Owner, 2026-11-07: "a customer tile on the main dashboard … customer details visible there", one page per customer
combining Zoho and PlantOps, "Transactions … start with Bills and Payments". Plan and mock-up:
`docs/CUSTOMER_PAGE_PHASE_PLAN.md`.
- **Dashboard → Customers** card, **owners only**, when Sales is on, beside Reports: customers switched on, money due
  (and from how many customers; a Zoho contact counts with its customer), Zoho contacts still to match. Opens Sales →
  Customers.
- **Customer page tabs: Overview / Transactions / Orders / Statement** (was Bills / Orders / Payments / Statement).
  Overview: contact, Billing & GST, the linked Zoho contact(s) and a **timeline** (bills, invoices from Zoho, payments,
  cancellations, details changed, Zoho links; newest 50). Transactions: **Bills** and **Payments** tables like Zoho
  (balance due, status, "for bills", unused; All / Due / Paid / Cancelled filters; totals); cards on phones. Statement:
  This month / Previous month / This quarter, the plant's name and GSTIN on top. New money box "Billed, last 6 months".
  Old `?tab=bills|payments` links open Transactions.
- Sales' own header now says **Sales** (missed by v0.43.1).
- No migration; SSO token unchanged (summary request view `customers`, sent for owners only). Part 2 (owner edits all
  fields, comments, contact persons, shop location, Zoho fill) needs a Sales migration and comes next.

## v0.43.1 — 2026-11-07 — "Order Capture" is now called "Sales"

Owner, 2026-11-07: rename "Order Capture" to "Sales". Only the name people see changes: the dashboard tile, the
module's header and browser tab, the back link, role descriptions on Manage users and Permissions, and on-screen
messages. The module id (`order_capture`), its address `orders.bluemins.life`, data, roles and logins are unchanged;
machine-facing messages (WhatsApp bot and phone-call APIs) keep their wording. No migration; SSO token unchanged.

## v0.43.0 — 2026-11-07 — Reports: Sales by Item and Sales by Customer (B5, R1 + card)

Owner, 2026-11-07: "a report tile on the main dashboard … the sales report first … later different sections";
"monthly / quarterly / salesperson-wise: those are all filters"; "the report tile is only for the owner". Plan and
mock-ups: `docs/REPORTS_PHASE_PLAN.md`.
- **Dashboard → Reports** card, **owners only**, when Order Capture is on: last month's sales and the change on the
  month before. Opens the Reports page (sections on the left: Sales now; Receivables, Payments received, GST, Stock,
  Attendance & salary later).
- **Sales by Item** and **Sales by Customer**, one set of filters on both: period (this / previous month, quarter,
  financial year, custom dates), break down by month or quarter (Indian FY quarters), salesperson, place, vehicle,
  group by (salesperson, customer, place, vehicle, brand), before / with GST. CSV with the same filters; Print / PDF.
- Sales = bills: PlantOps bills + the imported Zoho history; cancelled and opening-balance bills left out; one row per
  PlantOps product (Zoho's different names for one product count as one); amounts before GST like Zoho's report.
- Owner only on both servers (PlantOps support reads, logged). No migration; SSO token unchanged (summary request view
  `reports`, sent for owners only).

## v0.42.0 — 2026-11-07 — Make bill with Zoho-like fields, GST bills and "GST invoices to make" (steps B2–B4)

Owner, 2026-11-07: "capture all the fields like Zoho … a tick mark … so that it will be sent / imported to Zoho … see it
in one screen and then export." Plan and mock-ups: `docs/BILL_FIELDS_PHASE_PLAN.md`.
- **Make bill** (owner, Accounts): bill date, terms (Due on receipt / Net 7 / 15 / 30 / end of month → due date),
  **salesperson** (owners + Order Capture people) and **vehicle** (suggests earlier ones), both filled in from the
  customer's last bill; a description per line; discount. **Show all fields:** reference / PO no., discount per line
  (₹ or %), adjustment (round-off), customer notes, private note, Zoho GST invoice no.
- **Needs GST invoice** tick (on by itself when the customer has a GSTIN): customer GSTIN (checked), place of supply,
  rates include GST or GST on top (the plant's setting, changeable per bill). CGST + SGST in the plant's state, IGST
  for another; the form shows taxable / CGST / SGST / IGST / total live. The owner's L&T invoice gives ₹5,313 exactly
  like Zoho. The customer keeps the GSTIN / state of their latest GST bill.
- **Bills → GST invoices to make:** every ticked bill on one screen (customer, GSTIN, taxable, GST, total, place),
  totals, **Download for Zoho** (a CSV in Zoho Books' invoice-import columns, as drafts; the bills move to "Sent"),
  "Download again", the INV no. typed per bill → Done.
- **Rates → Bill settings** (owner): rates include GST (default yes), usual terms, usual customer notes.
- The bill page shows terms, salesperson, vehicle, reference, GSTIN, place of supply and the GST split.
- **Migrations:** Order Capture `0009_bill_fields.sql` (new bill / line / customer columns, table `bill_settings`; a
  saved bill's amounts still never change; only "sent to Zoho" may be set). Platform unchanged; SSO token unchanged.
- **Not yet checked:** a real Zoho import of the file (do one bill first; Zoho's place-of-supply codes for states other
  than Odisha and the IGST tax type are from Zoho's usual format, not yet seen in this plant's files).

## v0.41.0 — 2026-11-07 — Plant GSTIN and GST rate per product (step B1 of GST bills)

Owner, 2026-11-07: Make bill gets Zoho-like fields and a "Needs GST invoice" tick (plan `docs/BILL_FIELDS_PHASE_PLAN.md`,
mock-ups linked there). This first step adds what GST bills need from the platform:
- **Business details → GSTIN** (optional; spaces / lower case fine). Checked on the server: shape, state code and the
  GSTIN's check character (a one-letter typo is refused). The screen shows the state read from it ("Odisha (21)").
- **Products → GST rate** (Not set / 0 / 5 / 12 / 18 / 28 / 40 %), shown in the list ("GST 5%"). **Set by the owner;
  the Zoho items import never changes it** (owner's choice: Zoho's item rates were out of date).
- Modules get `gst_rate` with the products and `gstin` with the branding (never the purchase rate).
- **Migrations:** platform `0026_gst_fields.sql` (two optional columns, no grant change). SSO token unchanged.
- **After deploying:** owner fills the GSTIN on Business details and sets 5% on each water product.

## v0.40.0 — 2026-11-06 — New role: Accounts (bills and payments after delivery)

Owner, 2026-11-06: "Accounts is the new role … only users with Accounts will see the Bills section."
- **Accounts** (Order Capture): the Bills section (Bills / Payments lists, bill pages, a customer's Account and
  Statement), **Make bill** and **Receive payment**; sees orders and their amounts read-only (no new order, deliver or
  cancel). Plant totals, cancelling a bill / payment and CSV stay owner-only.
- **Order desk no longer sees bills or payments** (orders, delivery and order amounts unchanged). Someone with both
  roles (Order desk + Accounts) gets both; the header says "Order desk + Accounts".
- Manage users: role button "Accounts · Order Capture: bills and payments, after delivery"; Permissions screen; launcher
  tile text "Bills".
- **Migrations:** platform `0025_accounts_role.sql` (one role row). SSO token unchanged. Plant 001's people with Order
  desk lose the Bills section until the owner gives them Accounts.

## v0.39.1 — 2026-11-06 — Plant totals owner only

Owner, 2026-11-06: "Only the owner should be able to see the total." Bills' "Still due / Overdue bills" and Payments'
"Received" are shown to the owner (and PlantOps support, read-only) only; the server doesn't send them to Order desk.
Order desk keeps the lists and each customer's own balance (needed to take a payment). Access row `ledger_totals`.
No migration.

## v0.39.0 — 2026-11-06 — Order Capture: bills and payments in daily use (like Zoho Books)

Steps L4 + L5 of `docs/ZOHO_IMPORT_PHASE_PLAN.md` (owner: "start building it, the complete stuff … similar to Zoho
Books"). No migration (the tables came with v0.38.0); SSO token unchanged.
- **Orders | Bills | Calls** under the header (owner, Order desk, support). **Bills**: still due, overdue count, Due /
  Overdue / Paid / Cancelled / All, search, dates, owner CSV. **Payments**: total received, mode and dates, search, CSV.
- **A bill's page:** lines (with Zoho's tax / HSN when imported), sub-total, discount, tax, adjustment, total, every
  payment on it, "settled in Zoho" lines, still due, its order, the Zoho GST invoice no.; print / save as PDF.
- **A customer's account** (Customers → Account ›; also for a Zoho contact not matched yet): balance due, advance,
  last payment; Bills / Orders / Payments / **Statement** (running balance, any dates, print, CSV).
- **Make bill** on a delivered order (owner, Order desk): its lines and rates, optional discount, due date, Zoho GST
  invoice no.; numbered B-0001…; the customer's advance pays it first. One open bill per order.
- **Receive payment** on the customer's account (owner, Order desk): amount, date, mode (cash / UPI / bank / cheque),
  reference; pays the oldest bills first (Zoho's and PlantOps'), or only the ticked ones; the rest stays as advance;
  numbered P-0001…
- **Cancel** a bill or a payment (owner, with a reason, final): what was paid goes back as advance / the bills are due
  again (reversing rows; nothing is changed or deleted).
- **Closed:** a delivered order whose bill is fully paid shows "Closed" (order page, Delivered list, customer's
  orders). **Undo delivered** is refused while the order has an open bill.
- **Alerts (bell):** payment received, bill cancelled, payment cancelled (owners + ticked; never whoever did it).
  Platform: three `NOTIFICATION_KINDS`.
- Plant staff / viewers / Delivery staff never see bills or amounts.

## v0.38.0 — 2026-11-06 — Order Capture: sales ledger tables, "Import from Zoho" and "Match Zoho customers"

Steps L2 + L3 of the sales ledger (order → bill → payment → closed), asked by the owner 2026-11-06; plan
`docs/ZOHO_IMPORT_PHASE_PLAN.md`.
- **Ledger in the database:** bills (Zoho invoices and, later, PlantOps bills B-0001…), bill lines, payments,
  what each payment paid, adjustments, Zoho contacts and an import log. A bill's due, a payment's unused amount, a
  customer's balance, an order's "Closed" and the statement are worked out from the rows (`src/lib/ledger.ts`), never
  stored. Nothing is deleted; only a contact's link / phone, a bill's order link / GST invoice no. / cancellation and a
  payment's cancellation can change.
- **Customers → Import from Zoho** (owner only): pick Zoho's Contacts, Invoices and Payments Received CSVs (only the
  needed columns are sent; the files are never stored). Preview first: money must match Zoho (billed, received, due per
  invoice) or nothing can be saved; Confirm saves everything in one transaction; importing newer files again adds only
  what is new.
  - Contacts: linked to a customer only when exactly one Zoho contact has a mobile already in the customer list (your
    name for them stays). **No customer is ever created by the import** (owner: "I can do the match ... do not miss
    anything"); every other contact waits on the Match screen.
  - Invoices → bills with Zoho's lines exactly; a contact's opening balance → its own bill `OB-…`.
  - Payments → payments; Cash deposited to a bank account → Bank; drafts skipped.
  - Invoices Zoho shows as settled for more than their payments → "closed in Zoho" adjustments.
  - Delivered orders → linked to their invoice (same mobile, invoice 1 day before to 3 days after delivery, same
    products and quantities); the rest listed to check after the import.
- **Customers → Match Zoho customers** (owner only): three lists that together hold every Zoho contact and every
  customer: To match (suggestions by the same mobile and by name, search any customer, or "+ Add as new customer"),
  Linked (unlink / change), Your customers without Zoho (suggested Zoho contacts). A contact's bills and payments
  follow its link; linking never changes the customer's name or mobile; every link is audited.
- Nothing new on the order screens yet; the customer page with bills / payments / statement is the next step (L4).
- **Migrations:** Order Capture `0008_ledger.sql` (seven new tables, FORCE RLS, no DELETE; no existing table changes).
  Platform and SSO token unchanged.

## v0.37.1 — 2026-11-06 — Zoho items import keeps the owner's edits

Asked by the owner 2026-11-06 after renaming products: "remember my edits so the next import from the same Zoho keeps
them".
- **Each import remembers what Zoho said** per product (name, SKU, HSN, purchase rate, active) and links the product to
  Zoho's Item ID. On the next import a field changes **only if Zoho changed it since**; an edit made in PlantOps stays
  otherwise. A SKU code changed in PlantOps is still found through the link and kept.
- Products imported with v0.37.0 (before links existed) keep their current PlantOps values on the next import, which
  links them. The preview lists **"Your edits kept"** with Zoho's value next to each.
- **Migrations:** platform `0024_zoho_item_links.sql` (one new table, FORCE RLS, SELECT / INSERT / UPDATE, no DELETE).
  SSO token unchanged.

## v0.37.0 — 2026-11-06 — Products: HSN, purchase rate and "Import Zoho items"

First step of the sales ledger (order → bill → payment → closed) and Zoho import, asked by the owner 2026-11-06; plan
`docs/ZOHO_IMPORT_PHASE_PLAN.md` (step L1).
- **Business details → Products** gains **HSN** and **Purchase rate** (both optional). Modules get the HSN with the
  product list; the purchase rate stays on the platform (owner only).
- **"⇩ Import Zoho items (Zoho wins)"** (owner): pick Zoho's Items export (CSV). Only items Zoho sells come in. Matched
  by SKU code; **Zoho wins** on name, SKU code, HSN, purchase rate and active / inactive; **PlantOps keeps** size, pack
  type and units per pack. A Zoho code no product has yet is matched by hand once ("Same as: …" or "New product" with
  its size). Products not in the file are never changed. Preview first, nothing saved until Confirm; Confirm refuses
  if anything changed since the preview (409); running it again changes nothing; one audit row `sku.zoho_import`.
- **Migrations:** platform `0023_sku_hsn_cost.sql` (two optional columns on `tenant_skus`; no grant change). SSO token
  unchanged.

## v0.36.2 — 2026-11-06 — v0.36.1 builds on Railway

v0.36.1's platform build stopped at the type check of a new test (`rows[0]` could be empty), so Railway kept running
v0.36.0. One-line test fix; everything in v0.36.1 goes live with this release. **Migrations:** none (v0.36.1's `0022`
is already applied on the shared copy).

## v0.36.1 — 2026-11-06 — Attendance: how far back Office staff and Supervisors can fix

**What's in it** (asked by the owner 2026-11-06: Office staff could add attendance for others many days back)
- **The owner sets it per person** on Manage users: ticking **Office staff** or **Supervisor** shows "Attendance: can
  fix times up to N days back" (0 = today only, up to 31). No number saved = **2** (today and the 2 days before), so
  everyone who already holds these roles is limited from this release. The user card shows "Attendance: fixes up to N
  days back". Audited with the user change. super_admin can set it too.
- **Attendance refuses older fixes on its own server** (add a time or cancel a mark): "You can fix today and the 2 days
  before. Ask the owner to change 3 Nov." The day page shows that note instead of Fix. Owners: no limit. The paid-month
  lock and "never yourself" are unchanged; "Mark for someone" (always now) is not affected.
- Attendance reads the number from the platform's user re-check (`fix_days_back` in the status answer, sent to
  Attendance only), so a change works within about 5 minutes. **The SSO token is unchanged.**

**Migrations:** platform `0022_fix_days_back.sql` (one new table, one row per person, FORCE RLS; `platform_app` /
`platform_super` SELECT / INSERT / DELETE). No Attendance migration.

**Deploy:** `platform` and `attendance-salary` (both read the new field); the other modules only get the shared
session code, unchanged in behaviour.

## v0.36.0 — 2026-11-04 — Order Capture: phone calls and the Delivery staff role

**What's in it** (agreed with the owner 2026-11-04, `docs/CALLS_PHASE_PLAN.md`)
- **Every call to the order phone is recorded.** MacroDroid on the owner's phone sends each incoming and missed call to
  Order Capture (`POST /api/calls/v1`) with a key that can only add a call. A missed call is one ring (never counted
  twice); a repeat send is ignored. Only the number and time are stored.
- **New role Delivery staff** (Manage users: "Order Capture · Calls only"): the Calls tab only, no orders, customers or
  amounts. A Delivery-staff-only person lands straight on Calls. They get **"Customer called"** on the phone when a number
  starts waiting (again after 10 minutes if still waiting); owners and Order desk don't.
- **Calls tab** (`/calls`, owner, Order desk, Delivery staff): waiting numbers with their rings, "rang N times", the
  customer or "New number", the last delivered order without amounts, 📞 call back and **✓ Attended**. A new mobile is
  saved to the customer list with name + place; "Wrong number, don't save"; landline / hidden numbers Attended only.
  "Orders | Calls" switch for owner and Order desk.
- **"Not an order number"** (owner only, `/calls/ignored` or "Not a customer, never show again" on a card): family,
  supplier and staff numbers are not recorded at all, and their earlier calls drop out of the counts.
- **Calls numbers** (owner, `/calls/numbers`): calls, missed, numbers, attended, waiting, new; by day; who rang most;
  who attended. **Tiles:** owner "N calls today · N waiting" (once the plant has a call; replaces "N new today"),
  Delivery staff "N waiting · N calls today". PlantOps support reads Calls read-only, views logged.

**Migrations:** platform `0021_delivery_staff.sql` (the role); Order Capture `0007_calls.sql` (three new append-only
tables: `call_events`, `call_attended`, `ignored_number_changes`; no existing table changed).

**New setting:** `ORDER_CALL_KEYS` on `order-capture` (made with `pnpm --filter order-capture call:key <plant id>`;
always the complete value). Without it the call address is off; a broken value shows under `/health` `warnings`.

## v0.35.0 — 2026-11-01 — Attendance: "Work starts at"

**What's in it** (asked by the owner 2026-11-01)
- **"Work starts at"** in a person's Salary box (optional). Time at the plant before it isn't counted for salary: an IN
  at 8:50 counts from 9:00, so early scans no longer add work or overtime. An IN after it counts from the IN (a short day
  as before); staying late is still overtime. Empty = work counts from the IN, as before.
- The calendar says "Counted from 09:00"; a day's Work box shows "Before 09:00 (not counted)". Real scan times are
  unchanged everywhere.
- Paid months keep their figures. Set it from November for Anmol, bindu, Gaja and Ramu (October is paid).

**Migrations:** Attendance `0011_work_start.sql` (one column on `salary_settings`, empty for existing rows).

## v0.34.0 — 2026-11-01 — Bank remarks (owner only)

**What's in it** (asked by the owner 2026-11-01)
- **"Bank remarks"** on the owner's dashboard (`/admin/bank-remarks`): open the month's bank statement Excel (as
  downloaded, .xls / .xlsx / .csv), and Remarks and Party are filled in: remembered lines, the payer's name from NEFT /
  UPI / IMPS lines, close guesses (amber) and "To check" for the rest. Fix them on screen, then **Download Excel**: the
  bank's own sheet with only Remarks and Party written (a warning first if some lines have no remark).
- **Teach from old file:** open a month that already has remarks; it learns which line gets which remark and party.
  What you type is remembered for next month; "Remembered" lists the rules (delete, add your own, back up / restore).
- **Owner only**, checked on the server (staff are sent to the dashboard, even with the address). The statement is read
  and written in the browser only, never sent to or stored by PlantOps; remembered remarks stay in that browser.

**Migrations:** none. New dependency: SheetJS `xlsx` 0.20.3 (from cdn.sheetjs.com, the maintained build).

## v0.33.1 — 2026-11-01 — Job applications: "+ Add applicant"

**What's in it** (asked by the owner 2026-11-01)
- **"+ Add applicant"** on the Applications list (owner and HR desk): someone who phoned or walked in. Position (any
  opening, also switched off, or Any job), name, mobile, place, an optional first note, and the tick "They agreed that
  <plant> may keep their details for 12 months". They get the next J-number and appear in the list, notes, status and
  CSV like any application; removed after 12 months like the others.
- **Resume optional:** a PDF or up to 3 photos, on the form or later on the application's page ("Add the resume") when
  a CV arrives. Pages are added, never replaced. A public application with 1-2 photos can also get more pages.
- History says "Added by <name> (phone / walk-in)" and "Resume … added by <name>"; Recent changes lists both; the CSV
  has a new last column "Came in" (Public page / Added by the plant). The others get the "New job application" bell, not
  whoever added it. Same phone for the same position within 30 days: refused with the existing reference.

**Migrations:** none (an application without a resume was already allowed by the database).

## v0.33.0 — 2026-11-01 — Arrange launcher tiles; sort the Salary table

**What's in it** (asked by the owner 2026-11-01)
- **Launcher: "↕ Arrange tiles"** next to "Your modules": move tiles up / down, Done / Cancel / Usual order. Saved to
  the person's account (same order on every phone and PC); each person has their own. Locked tiles stay last; a module
  switched on later comes after the arranged ones.
- **Attendance Salary tab (PC):** tap a column heading to sort (biggest first, then the other way, then the usual
  order). "—" rows go last; a per-day rate sorts as 30 days of it.

**Migrations:** platform `0020_tile_order.sql` (new table `tile_order`, one row per person, FORCE RLS; `platform_app`
SELECT / INSERT / DELETE + UPDATE on `modules`, `updated_at`). Approved by the owner 2026-11-01.

## v0.32.1 — 2026-11-01 — Attendance: paid months locked for Office staff

**What's in it** (asked by the owner 2026-11-01)
- Once a month is marked paid for a person, **Office staff can't add or cancel** that person's times in that month
  (also a night-shift OUT on the 1st morning). Supervisors fixing Office staff: the same. Their day page shows "October
  2026 is marked paid for <name>. Ask the owner to change this day." instead of Fix.
- The owner can still fix a paid month (the difference moves to the next month); Undo paid opens it again.

**Migrations:** none.

## v0.32.0 — 2026-11-01 — Order Capture: brand tags on orders

**What's in it** (asked by the owner 2026-11-01)
- **Brand per product** on Rates (owner): pre-filled with a guess from the product name ("Mr.Charge 5L" → Mr.Charge);
  an empty box = no tag. Audited in Recent changes.
- **Order list:** coloured brand tags next to the customer name; brand chips above the list to show one brand's orders.
- **Owner's pending summary:** a "By brand" table (orders, quantity, amount) above "By product".
- **CSV:** a Brand column at the end (existing columns unchanged).

**Migrations:** Order Capture `0006_product_brand.sql` (`product_rates.brand` + UPDATE on that column only). Approved by
the owner 2026-11-01.

## v0.31.0 — 2026-10-24 — WhatsApp reorder reminders: consent and the 15-day pilot (WhatsApp Step 4)

**What's in it** (design `docs/WHATSAPP_BUILD_PLAN.md` section 9, owner "build" 2026-10-24)
- **Consent:** a customer's answer about WhatsApp reorder reminders is kept for good (every Yes / No / Stop a new row).
  It comes from the bot's question after an order, STOP / START on WhatsApp, the reminder's "Stop reminders" button, or
  staff ticking **"Agreed to WhatsApp reminders"** on Customers → Edit after reading the question out. Customers with a
  Yes show a "Reminders" tag.
- **Reminder job** (`POST /api/cron/reminders`, cron-job.org daily 10:30 IST): one reminder 15 days after a delivery,
  with the approved template, only to customers who said yes and haven't ordered again; 3 in 10 customers are held back
  at random to compare; caps on customers (100), budget (₹500) and length (8 weeks). Anything due but not sent is kept
  with its reason. A Twilio refusal stops the reminders and alerts the owners.
- **Reminder pilot page** (owner, and PlantOps support read-only): who got reminders vs who was held back, who ordered
  again within 7 / 14 days, opt-outs, cost estimate, the stop rules as checks.
- Bot API: `POST /api/bot/v1/consent`; the context answer says the customer's newest answer.
- **Off until set:** `ORDER_REMINDERS=on`, `REMINDER_PILOT_START`, and `reminder_content_sid` in the plant's
  `TWILIO_WHATSAPP_SENDERS` entry. Goes with the bot's release 3.4.0 (deploy Order Capture first).

**Migrations:** Order Capture `0005_reminders.sql` (two new append-only tables `customer_consents`,
`reminder_groups`; `customer_messages` also holds reminders and a skip reason). Approved by the owner 2026-10-24.

## v0.30.0 — 2026-10-24 — WhatsApp orders go into Order Capture (WhatsApp Step 3)

**What's in it** (design `docs/WHATSAPP_BUILD_PLAN.md` section 8, owner "build" 2026-10-24)
- `POST /api/bot/v1/orders`: the WhatsApp bot saves a customer's confirmed order through the **same save as the staff
  form**. Existing switched-on customers only (phone and id must match), the key's products only (active), 1–200 boxes
  each. The rate of each line = Order Capture → Rates default, else ₹0 (staff agree the price by phone and Change the
  order). Note: "WhatsApp order. Price to agree by phone. Deliver to: <landmark>". Entered by **WhatsApp**.
- The same idempotency key = the same order (also two calls at once); `GET /api/bot/v1/orders/by-key/<key>` finds an
  order this key made after a timeout.
- A bot order is like any other: list, order page, "New order" alert ("by WhatsApp"), CSV, tile; one Recent changes
  line "WhatsApp order O-00xx: …".
- Off switch `ORDER_BOT_ORDERS=off` on `order-capture` (new orders refused, reads keep working).
- Goes with the bot's release 3.3.0 (deploy Order Capture first).

**Migrations:** none. No grant, permission or SSO change; the same bot key.

## v0.29.3 — 2026-10-23 — Attendance: three salary types; OFF days are not paid

**What's in it** (owner, 2026-10-23)
- The Salary box starts with **Salary type**, one of three (it replaces the Monthly / Per day switch):
  - **PV_SALARY_DAY_STAFF**: day rate; short days count their hours; overtime per hour; OFF and absent days not paid;
    no paid leave (e.g. Reeta, Damayanti, Joshobanti).
  - **PV_SALARY_MONTHLY_STAFF**: monthly salary ÷ 30 a day; the same short-day and overtime rules; OFF and absent days
    covered by paid leave first (days per person, e.g. Ramu 0, Bindu / Gaja / Anmol 2), the rest cut.
  - **PV_SALARY_FIXED_MONTHLY**: the full monthly salary whatever the attendance; no cuts, no overtime; only advances
    taken off; a joining / leaving month is paid for its days (e.g. Kedar, Dillip, Prakash).
  Existing settings keep their type: per day → DAY_STAFF, monthly → MONTHLY_STAFF. The owner switches the fixed people.
  Shown in the Salary box, on the Salary tab ("fixed" tag + key), the slip and the CSV ("Salary type", "fixed monthly").
- A day the owner marks **OFF** is now a day off **without pay** (it was a paid day off since v0.28.0). Per-day staff
  earn nothing for it; for monthly staff it counts like an absent day: their paid leave covers it first, the rest is
  cut at salary ÷ 30. The calendar still shows it as "day off", separate from "absent". ON is unchanged.
- Every screen says so ("OFF: day off, not paid"). No month had been paid yet, so no frozen figures change.

**Migrations:** Attendance `0010_fixed_monthly.sql` (the pay basis check allows 'fixed': a monthly salary, no day
rate, no leave, no overtime). Attendance only; platform and SSO token unchanged.

## v0.29.2 — 2026-10-23 — Attendance: the salary band has a name

**What's in it** (owner, 2026-10-23)
- The v0.29.1 calculation is named **salary band PV_SALARY_DAY_STAFF**: shown in the Salary box, above the Salary tab
  table, on the slip and in the CSV (new column "Salary band" after "Counted days"), and saved with a paid month. A name
  only: everyone is on it; nothing is worked out differently.

**Migrations:** none (v0.29.1's Attendance `0009` still needed if not yet applied). Attendance only.

## v0.29.1 — 2026-10-23 — Attendance: lunch break and short days (no more half days)

**What's in it** (owner, 2026-10-23, "build as recommended"; apps/attendance-salary/NOTES.md)
- The Salary box has **Work hours a day** (e.g. 8) and a new **Lunch break** (e.g. 1 h): "9 h at plant = 8 h work +
  1 h lunch". Work = time at the plant − lunch (the break is taken off in full from 5 h at the plant; a break marked
  OUT / IN counts towards it).
- A day with less work than the work hours is now a **short day**, not a half day: the month's short-day work ÷ the
  work hours = days paid, exact to the minute (e.g. 61h 57m ÷ 8 = 7.74 days). Overtime unchanged (work over 8 h at the
  person's ₹/h). Monthly staff the same: short time is missing time, paid leave covers it first.
- Calendar shows work hours, amber "short", "+57m" overtime and the rule line; the day page has a **Work for salary**
  box (At plant − Lunch = Work → Full / Short / Absent); Salary tab, checking panel, slip and CSV show short days.
- No IN / OUT time changes. Paid months keep their figures (none paid yet on the shared copy).

**Migrations:** Attendance `0009_lunch_break.sql` (one column, default 0 = no break). Attendance only; platform and
SSO token unchanged. After deploying, the owner sets "8 h work + 1 h lunch" from October in each person's Salary box.

## v0.29.0 — 2026-10-23 — WhatsApp bot reads from Order Capture (WhatsApp Step 2)

**What's in it** (owner-approved plan 2026-10-21; docs/WHATSAPP_CONTRACT.md 3.2, 3.6, 3.11)
- Order Capture has a small **bot API** for the plant's WhatsApp bot, server to server with one key
  (`ORDER_BOT_KEYS` on `order-capture` holds only its SHA-256; the key fixes the plant). Read-only: a customer's
  name / place, the products the bot may offer (label + unit from Rates), the support phone / hours, and the last
  delivered order's quantities. No rates, amounts, notes or staff names. An unknown number gets "not found" only.
- Two new alerts (phone + bell): **"Wants to talk"** when a WhatsApp customer asks for a person, and **"Unhappy
  customer"** for a "Not great" rating. To the owners and whoever entered the customer's last order.
- The platform's branding answer to modules now includes the support phone / hours.
- Without `ORDER_BOT_KEYS` the bot API refuses everything; nothing else changes for staff.

**Migrations:** none. Platform + Order Capture; SSO token unchanged. New variable on `order-capture`:
`ORDER_BOT_KEYS` (docs/DEPLOY.md).

## v0.28.1 — 2026-10-21 — Customer support phone and hours on Business details

**What's in it** (owner, 2026-10-21; docs/WHATSAPP_CONTRACT.md 3.2)
- Business details has two new optional boxes: **Customer support phone** and **Support hours** (free text up to 60
  characters, days included, e.g. "10 am – 6 pm, Mon–Sat"). The owner and PlantOps support can edit them; audited
  like the other fields.
- Not used anywhere yet. From WhatsApp Step 2 the bot tells customers who ask for a person to call this number in
  these hours (until then the bot reads `SUPPORT_PHONE` / `SUPPORT_HOURS` from its own settings).

**Migrations:** platform `0019_support_contact.sql` (two columns on `tenant_profiles`, no grant change). Platform only;
SSO token unchanged.

## v0.28.0 — 2026-10-20 — Mark several days ON / OFF at once (Attendance)

**What's in it** (owner, 2026-10-20)
- On a person's month (Staff → person), the owner taps **Mark days**, taps the days (today or earlier, any day of the
  week, up to 31, across months), then **ON** (present), **OFF** (paid day off) or **Clear** (back to the IN / OUT
  marks) in the bar at the bottom. All the picked days are saved together, or none if something is wrong.
- Each day still gets its own line in Recent changes. A day that already has that mark is skipped.
- For people who don't mark IN / OUT: mark their working days ON and days off OFF from the calendar.

**Migrations:** none. Attendance only; SSO token unchanged.

## v0.27.0 — 2026-10-19 — View-only roles: Stock viewer, Document viewer, Order viewer

**What's in it** (owner, 2026-10-19; docs/VIEW_ROLES_PHASE_PLAN.md)
- Three new roles on Manage users for people who only **look**:
  - **Stock viewer** (Floor Stock): sees the counts, Sold / Used, low stock and history **only of the sections the
    owner ticks for them** (Floor Stock → Sections & items → **Who sees what**). "Can make" shows a product only when
    every section its recipe uses is theirs. Never counts, adds items or opens Sections & items.
  - **Document viewer** (Document Store): sees every document and opens its files; never adds, renews, corrects,
    archives or changes the responsible person, and can't be made responsible.
  - **Order viewer** (Order Capture): the same view Plant staff have (orders, no amounts, no changes), for people who
    aren't Plant staff.
- **Alerts only if ticked:** Stock and Document viewers can be ticked for their module's alerts ("Gets alerts"). A Stock
  viewer's count alert lists only the items in their sections. Order viewers can't be ticked (the alert has the amount).
- The Permissions screen shows them as "View only, chosen sections" / "View only" / "View only, no amounts". A Stock
  viewer's launcher tile shows only whether today is counted.

**Migrations:** platform `0018_view_roles.sql` (three role rows); Floor Stock `0005_viewer_sections.sql` (new table
`viewer_sections`, FORCE RLS, no DELETE). SSO token unchanged. Platform, Floor Stock, Document Store, Order Capture
(tests only) and `packages/types`.

## v0.26.2 — 2026-10-19 — Find the customer by name on New order (Order Capture)

**What's in it** (owner, 2026-10-19)
- The **New order** box is now "Customer name or phone": typing a name, a place or part of a phone number lists up
  to 8 matching customers (name, place, phone; switched-off ones marked). Tapping one fills in the number, and the
  customer card and last rates appear as before. A full mobile number is still looked up at once.
- No match: "For a new customer, type their 10-digit mobile number"; the searched name is filled into the new
  customer's Name box.
- Owner and Order desk only (the people who take orders), never another plant's customers
  (`GET /api/customers/search`).

**Migrations:** none. No database, permission or SSO token change. Order Capture only.

## v0.26.1 — 2026-10-19 — Supervisor marks and fixes the Office staff (Attendance & Salary)

**What's in it** (owner, 2026-10-19)
- **A Supervisor can now mark the Office staff's IN / OUT** on "Mark for someone" (same rules as Office staff: the
  phone's location at the plant, double tap, the server decides the time) and **Fix their times** (add a forgotten IN
  / OUT or cancel a wrong mark, with a reason) from the new **"Office staff"** tab → person → day.
- **Only the Office staff** who are tracked (Office staff + Plant staff), **never the Supervisor themselves** and never
  other workers: those answer "not found" on the server. Their Today board stays read-only except the Office staff's
  names, which open their day.
- Office staff can still scan the QR for themselves; the owner keeps every right as before.
- The owners get the same bell as for an office fix ("Sunil changed Mohan's attendance"); Recent changes says
  "Sunil (supervisor)". A desk mark now reads "IN by Sunil" (was "by … (office)"). The Supervisor role button on
  Manage users says "marks and fixes Office staff".

**Migrations:** none. No database or SSO token change. Attendance + platform (role button text only).

## v0.26.0 — 2026-10-19 — Owner marks a day ON / OFF (Attendance & Salary, STABILITY_PLAN F1)

**What's in it** (owner, 2026-10-19; docs/DAY_MARKS_PLAN.md)
- **Staff → person → a date → "Mark the whole day":** **ON** (counted as present), **OFF** (a paid day off: not
  absent, no paid leave used, paid for per-day people too) or **Clear** (back to the IN / OUT marks). Owner only, no
  times, no reason, today or earlier. Office staff, Supervisors and workers can't; Office staff keep marking with times.
- **Salary (rule 20, `RULES_VERSION` 5):** OFF days are paid, ON days are present; overtime still only from real
  times. Months frozen before stay as they were (no "off" = 0).
- **Shown:** calendar "OFF" / "ON" days and key; the worker's day page; Today board "Day off today" (left out of
  "not marked", the morning alert and the tile); Salary tab Days cell ("4 off") and a "Days off" column under Show all;
  checking panel box, person strip, worker's slip, CSV "Days off"; Recent changes "Marked Sun, 25 Oct OFF for Ramu".

**Migrations:** Attendance `0008_day_marks.sql` (new append-only table `day_marks`, FORCE RLS, `attendance_app`
SELECT + INSERT only; approved by the owner 2026-10-19). Run `./scripts/railway-migrate.sh shared` **before**
deploying. Platform and SSO token unchanged. Attendance only.

## v0.25.6 — 2026-10-19 — Simpler Salary tab (Attendance & Salary)

**What's in it** (owner, 2026-10-19; mock-up https://claude.ai/artifact/VnGsfKjT5WRc4dhvF5EsdM)
- **PC table: 16 columns → 9.** **#** (serial number); **Person** with the "per day" / "TEMP" / "(left)" tags under
  the name, so the column is narrow; Salary; **Days** ("3 present" over "15 absent · 2 leave", half days only when
  there are any); Earned; **Extras** (OT pay + TA + DA + expenses); **Taken** (advances + carried in); Remaining; Paid.
- **"Show all columns"** switch brings back every column as before (plus #); the browser remembers it.
- **Phone list:** a serial number before each name; "₹5,100 earned + ₹415 extras − ₹2,000 taken" over the days line.
- Tapping a person still opens the checking panel with every figure. **No amount changes**: the same monthPay()
  figures, merged on the screen only. CSV, checking panel, Mark paid and the worker's slip are unchanged.

**Migrations:** none. SSO token unchanged. Attendance only.

## v0.25.5 — 2026-10-19 — Error log for super_admin (STABILITY_PLAN B-09, option B)

**What's in it**
- **Every server error is recorded** (platform and all seven modules): when, which app, the address (no query
  string), the error message, the first lines of the code trace, and which plant / user. Never form contents,
  cookies, phone numbers (long digit runs are blanked) or money.
- Modules send theirs to the platform (`POST /api/m/errors`, module credentials; the app name comes from the
  credentials). Sent after the answer, never slows or breaks the request. At most 20 per app per minute are kept.
- **super_admin → Errors** (`/super/errors`): the last 7 days, the same error on the same address grouped with its
  count and plants; "Details" shows the code trace. The plants page shows "Errors (N)" and a red "N errors
  yesterday" card. Plants never see any of it.
- Rows older than 30 days are removed by the platform's daily job.
- `ci.yml`: arrows in a comment replaced with ">" (the editor's checker showed a false error).

**Migrations:** platform `0017_error_log.sql` (new table `platform.error_log` with FORCE RLS and no plant access,
`platform.log_error()`, `platform.purge_old_errors()`; approved by the owner 2026-10-19). Run
`./scripts/railway-migrate.sh shared` **before** deploying. SSO token unchanged. All eight apps (each module gets an
`instrumentation.ts`).

## v0.25.4 — 2026-10-19 — Low-stock alert during a platform outage, total to load, tests on every push (STABILITY_PLAN B-10, B-08)

**What's in it**
- **Floor Stock: the low-stock alert survives a platform outage (B-10).** If PlantOps couldn't be reached at the moment
  a count was saved (e.g. during a deploy), the alert that waited in the outbox said only "Stock count saved". It now
  says "Low stock: N items" with the items, and a correction later that day still doesn't repeat them. Each save's
  audit entry records which items it reported as low.
- **Order Capture: "Total to load" in the WhatsApp message (owner, 2026-10-19).** After the ticked orders, each
  product's quantity added up, A–Z. Quantities only, so plant staff get it too.
- **Tests run on GitHub on every push to `main` (B-08):** `.github/workflows/ci.yml` + `scripts/setup-ci-db.sh`
  (throwaway Postgres 18, same logins as this computer). Docs-only pushes are skipped. Nothing to set up on Railway.
- A platform test that failed about 1 run in 16 (a damaged signature that sometimes still matched) fixed.

**Migrations:** none. SSO token unchanged. Floor Stock, Order Capture. Deployed together with v0.25.1–v0.25.3.

## v0.25.3 — 2026-10-18 — Count after midnight, precise location for attendance (STABILITY_PLAN B-05, B-04)

**What's in it**
- **Floor Stock: a count after midnight goes to the right day (B-05).** Until 5 am India time the home page's main
  card is "Last night's count · 16 Oct", the count page (also the 8 pm reminder's link) opens on last night, and the
  launcher tile reads last night's count. The new calendar day is a small "Count for 17 Oct" switch, with a warning on
  its count page. Saving rules unchanged (today or yesterday).
- **Attendance: the phone waits for a good GPS reading (B-04).** Up to 20 s, stopping early at ±30 m; the button shows
  "Finding your location… ±450 m". A reading rougher than **±150 m** (was ±500 m) is not saved, and the screen shows
  how to turn on precise location (Android: Google Location Accuracy; iPhone: Precise Location). Same for the office
  desk; the owner's "Use my current location" warns when the pin is rougher than ±50 m. **Printed QRs keep working.**
- Dead code removed (no behaviour change): Document Store's unused `nodemailer`, 3 leftover files, unused helpers.

**After deploying:** plant 001 → Attendance → Location & QR: "Use my current location" standing outside at the plant,
circle **300 m**, Save (the QR stays). Check Floor Stock's 16 / 17 Oct day pages and correct if needed.

**Migrations:** none. SSO token unchanged. Floor Stock, Attendance (and Document Store / Lab Records for the clean-up).

## v0.25.2 — 2026-10-18 — Login record, and no double login from a second tap (STABILITY_PLAN B-03)

**What's in it**
- **Every successful plant login is recorded** in the platform audit log (`user.login`): phone (Android / iPhone /
  PC), browser (Chrome / Samsung / Safari / Home Screen app…), installed app or browser tab, where it started (a
  module icon / link with its module, or the login page), and what had happened to the session the phone still sent
  (none, still valid, logged out, expired and how long ago, another person's, another plant's). No IP address and
  nothing about the PIN / password. It shows why people have to log in many times a day; read after two days.
- **Login button:** after a successful login it stays "Logging in..." until the next page has opened, and a second
  tap is ignored, so a slow 4G page load no longer makes a second login (the pairs one second apart). The Back
  button gives a usable login page again.

**Migrations:** none. SSO token unchanged. Platform only.

## v0.25.1 — 2026-10-18 — No email: expiry and low-stock alerts by app notification only (STABILITY_PLAN B-02)

**What's in it**
- **No email anywhere** (owner, 2026-10-17). Brevo never delivered a reminder (it refused Railway's changing
  addresses). Without email settings, Document Store expiry reminders and Floor Stock low-stock rows are now recorded
  as "App notification only (email is off)": nothing waits to be emailed and the daily job retries nothing. The app
  notifications (bell + phone) were already sent and are unchanged.
- **Document Store:** each document's reminder list and the documents table show these reminders as **"sent in the
  app (bell + phone)"** (English, Hindi, Odia). The old Brevo rows keep their real email status as history.
- The mail code stays in `packages/module-kit` (`emailIsOn()`, `EMAIL_OFF`); `add-railway-module.sh`, DEPLOY,
  HANDBOOK and `.env.example` no longer list Brevo.
- Also in this release's docs: the timed jobs are started by cron-job.org (B-01, HANDBOOK section 10).

**Migrations:** none. SSO token unchanged. **Config:** remove `BREVO_API_KEY` and `MAIL_FROM` from the
`document-store` and `floor-stock` services (while they are set, the apps still try Brevo and fail as before).

## v0.25.0 — 2026-10-17 — Job applications (new module)

**What's in it**
- **A public job page** at `jobs.bluemins.life` (plant 001, set by `JOBS_DEFAULT_PLANT`) and `jobs.bluemins.life/<plant
  code>`: the plant's open positions grouped by area, one page per position, and an apply form without a login: name,
  mobile, where they live, the position or "Any job", and a resume (one PDF up to 5 MB or 1–3 photos, shrunk on the
  phone), with a consent tick ("kept for 12 months"). The applicant gets a reference (J-0001…).
- **Spam rules:** a hidden trap field, 20 sends per connection per hour, one application per phone per position per
  30 days, files checked by their contents, and Cloudflare Turnstile once its keys are set.
- **New role HR desk** (Manage users): sees all applications, calls / WhatsApps, changes the status (New, Called,
  Shortlisted, Hired, Not suitable), adds notes. Can be ticked for "Gets Job applications alerts".
- **Owner:** Openings (positions with on / off, order, application counts, the page message, Copy link, a printable QR
  poster), Recent changes, CSV, and **Remove now** with a reason. Plant staff get nothing in this module.
- **Personal data is kept 12 months:** the daily job removes older applications, and their files from storage and the
  backup. The first PlantOps module that ever deletes data, only through two locked-down database functions.
- **Notifications:** "New job application" (bell; owners + ticked HR desk; never the phone number), storage 80 % /
  95 % / full (owners). Tile: "N new", "N this week", "Public page has no openings". Support view read-only and logged.
- **Platform:** the plant code is now in the branding answer modules get (server to server).

**Migrations:** platform `0016_job_applications.sql` (module row + role `hr_desk`); Job applications
`0001_job_applications.sql` (new schema `job_applications`, login `jobs_app`: 9 tables with FORCE row-level security,
SELECT + INSERT and a few column UPDATEs, no DELETE; the removal functions). Run the platform migration first, then
`./scripts/add-railway-module.sh <copy> job_applications jobs_app JOBS 3007 <address>` (docs/DEPLOY.md). SSO token
unchanged.

## v0.24.0 — 2026-10-17 — Attendance & Salary: "Ask for DA" on a field duty

**What's in it**
- The Field duty form has a tick box **"Ask for DA (food allowance) for this day"**, ticked by default. Unticked = TA
  for the km only, no DA that day (e.g. ate at home). Also on the owner's entry for someone. 0 km with no DA is refused.
- DA counts only the approved field-duty days that asked for it. Claim cards show "DA asked" / "no DA"; the owner's
  card "no DA asked"; slip and checking panel "DA N days"; CSV column "DA days"; the "new claim" alert ends ", no DA".

**Migrations:** Attendance `0007_claim_wants_da.sql`: `salary_claims.wants_da` (yes / no on a field duty, empty on an
expense, with a check); every field duty already saved is set to yes, so nothing counted or paid changes. Grants
unchanged (SELECT + INSERT). SSO token unchanged.

## v0.23.0 — 2026-10-17 — Attendance & Salary: Office staff and Supervisor

**What's in it**
- **Two new roles** for Attendance (Manage users): **Office staff** marks IN / OUT for people without a phone ("Mark
  for someone", office phone at the plant), fixes times and gives advances, never for themselves, never sees a salary;
  **Supervisor** sees the Today board read-only and gets a bell for every IN / OUT. Only Plant staff are tracked and paid.
- **New alerts:** advance given by the office (owners, phone), office fix (owners, bell), every IN / OUT (supervisors,
  bell), "N people not marked by 10:00" (owners + supervisors, phone) at the hour chosen in Settings (or Off).
- **Permanent / Temporary** on each person's salary: Salary tab "TEMP" tag, Manpower cost split, CSV column.
- **Platform:** role buttons say what each role does; Permissions screen; launcher tiles "Attendance desk" / "Today
  board" with attendance numbers only (the summary request's new `desk` view); notification settings per role.

**Migrations:** platform `0015_attendance_roles.sql` (two roles; no grant change). Attendance
`0006_desk_and_staff_type.sql`: `punches` may have source 'desk' (with its check), `salary_settings.staff_type`
(saved rows read Permanent), `plant_settings.not_marked_hour` (default 10) and UPDATE on that one column for
`attendance_app`. No rows change. SSO token unchanged. **Also:** GitHub variable `ATTENDANCE_URL` for the morning step of
`evening.yml`.

## v0.22.1 — 2026-10-17 — Attendance & Salary: claims only for field staff

**What's in it**
- **"Field staff" tick** in the Salary box (from a month, like the rest): only a ticked person may send their own
  field duty and expense claims. The TA / DA boxes show only when it is ticked; a rate without the tick is refused.
- **My claims** only for someone ticked this month (or last month, within the 31 days a claim may go back), or who has
  a claim on record. Everyone else has no My claims tab, and the server refuses their own claims ("Claims are only
  for field staff. Ask the owner.").
- **The owner's entries are not limited:** an expense entered for anyone with a salary is approved at once and shows on
  that person's My claims ("Entered by Sujata", "Only the owner can add claims for you."). Claims already sent can
  still be withdrawn and decided. Owners who are also Plant staff are unaffected.

**Migrations:** Attendance `0005_field_staff.sql`: `salary_settings.field_staff` (default off), **ticked once for every
saved setting that already has a TA or DA rate**, and a check that a TA / DA rate needs the tick. No new table; grants
unchanged. Platform and SSO token unchanged.

## v0.22.0 — 2026-10-17 — Attendance & Salary: field duty and expense claims

**What's in it**
- **Claims from the phone** (My claims, for anyone with a salary setting): **field duty** (km travelled + where) and
  **expenses** (amount + what for + up to 3 bill photos, shrunk on the phone). Today back to 31 days, one field duty
  per day, withdraw while waiting. Workers see their km and the amounts they typed, never TA / DA rupees.
- **The owner decides** (new **Claims** tab with the waiting count): Approve, Not approve (with a reason the worker
  sees), Cancel an approved one; TA / DA shown at each person's rates. The owner can also enter claims for someone on
  their Staff page (approved at once).
- **TA ₹ per km and DA ₹ per field-duty day** per person in the Salary box (blank = none), Monthly or Per day people.
- **Salary:** only approved claims count: TA = km × rate, DA = field-duty days × rate, plus expenses, added to
  "remaining to pay". Shown on the Salary tab (columns, "claims waiting" banner), checking panel, CSV, mark paid
  (warns about waiting claims) and the worker's slip. A claim decided after payment comes as an adjustment next month.
- **Notifications:** new claim (owners), your claim approved / not approved / cancelled (the worker only), storage 80 %
  / 95 % full (owners); the month-end review counts waiting claims; the owner's tile shows "N claims waiting".
- **Plan limit** "Attendance & Salary storage (MB)" on the plan screen.

**Migrations:** Attendance `0004_claims.sql`: `salary_settings` gets `km_rate_paise` and `da_day_paise` (empty for
every existing row); three new append-only tables (`salary_claims`, `salary_claim_decisions`, `salary_claim_files`),
FORCE RLS, `attendance_app` SELECT + INSERT only. Services that change: `attendance-salary`, `platform` (three
notification kinds, the storage limit field). **New settings:** a volume at `/data` on `attendance-salary` with
`ATTEND_STORAGE_DIR=/data/attendance`, `RAILWAY_RUN_UID=0` and the five `BACKUP_*` (as on `complaint-box`); GitHub
variable `ATTENDANCE_BACKUP_FILES=on` once that is live (turns on the nightly bill-photo backup step).

## v0.21.0 — 2026-10-17 — Attendance & Salary: per-day pay

**What's in it**
- **Pay: Monthly / Per day** in the Salary box (Staff → person, owner only). Per day = a **day rate**: a present day
  pays the rate, a half day half of it, an absent day nothing; there is **no paid leave**. Shift hours, overtime,
  advances, carry and paid months work exactly as for monthly people. A change of basis is "from a month", like any
  salary change; earlier months keep theirs.
- **Salary tab:** a "per day" tag and "₹450 / day" for per-day people, paid leave "—"; the checking panel has a "Day
  rate" box instead of the salary; the CSV gets "Pay basis" and "Day rate" columns.
- **Worker's slip** (with "Can see own salary"): "24 present + 2 half days (25 days) × ₹450 = ₹11,250".
- Months already marked paid keep showing exactly as they were.

**Migrations:** Attendance `0003_per_day_pay.sql`: the existing table `salary_settings` gets `pay_basis` (existing rows
become "monthly") and `day_rate_paise`, and `monthly_paise` may be empty for per-day people; one check keeps the
fields consistent. No data rewritten; grants unchanged. Service that changes: `attendance-salary`.

## v0.20.1 — 2026-10-17 — Order Capture: rates in the WhatsApp message

**What's in it**
- **"Copy as WhatsApp message"** (Pending tab): each product line now shows its rate ("20 box × ₹80"); each order
  keeps its note and Amount; the grand Total at the end is gone. Plant staff still get no rates or amounts.

**Migrations:** none. Service that changes: `order-capture`.

## v0.20.0 — 2026-10-17 — Attendance & Salary: Salary (version 2)

**What's in it**
- **Salary per person** (Staff → person, owner only): monthly salary, shift hours, paid leave per month (default 2),
  **Gets overtime** with a rate per hour, from which month, optional Joined on / Last day; every change kept as
  history. **Advances** with corrections (a negative entry with a reason; nothing is deleted).
- **The rules:** every day of the month counts; present / half day / absent by the shift hours; day's pay = salary ÷
  30; paid leave covers absent days, unused leave lapses; overtime in exact minutes; advances above a month's pay carry
  into the next month.
- **Salary tab** (owner; PlantOps support read-only): everyone's month with totals, "remaining to pay", people without
  a salary, a **checking panel** (type your own figures and compare; nothing saved) and a CSV.
- **Mark paid** from the month's last day: freezes that month's figures; a later attendance fix shows as "Changed
  after payment" and adjusts the next month once. Undo with a reason.
- **Workers:** their calendar shows present / half / absent and overtime (only with Gets overtime), never money. With
  the owner's **"Can see own salary"** tick they also see their own slip for paid months, and get "Your salary is
  paid". Without it, nothing about salary.
- **Notifications:** "October salary review today" to owners on the month's last day (no-exit days to fix, people
  without salary); "Your salary is paid" to the worker (only with the tick).

**Migrations:** Attendance `0002_salary.sql` (five new tables, all append-only; no existing table changes). Services
that change: `attendance-salary`, and `platform` (the two new notification kinds).

## v0.19.0 — 2026-10-16 — Floor Stock: "Made from" (preform → empty bottle)

**What's in it**
- **Sections & items:** a raw material or consumable counted in pieces gets a **"Made from"** button (owner only),
  e.g. 1 BM 1L Empty Bottle = 18.5 g Preform 18.5. One step only; every change in Recent changes.
- **"Can make"** adds the bottles the preform can still be blown into to the empty bottles counted ("799 ready +
  16,214 from Preform 18.5"). Only the preform's damage allowance is taken off. Products sharing a preform show in
  the same "make one OR the other" box.

**Migrations:** none. Only the `floor-stock` service changes.

## v0.18.0 — 2026-10-15 — Attendance (version 1)

**What's in it**
- **New module: Attendance** (`attendance.bluemins.life`), version 1 of Attendance & Salary: attendance only, no
  salary yet. Switched off for every plant until super_admin ticks it on the plan.
- **Marking:** a worker scans the QR on the plant wall and taps **Mark IN / Mark OUT**. The phone's location is
  checked against the plant's point and circle (200 m by default); only the distance is kept. The server decides the
  time and IN or OUT. Marks from far away, rough locations and double taps are refused with a plain message.
- **Who is tracked:** everyone with **Plant staff**. Workers see only their own month calendar and days (hours
  worked, "no exit", "changed").
- **The owner:** a **Today** board (inside now, came and left, not marked today, no exit yesterday), every person's
  calendar, **fixes** (add a time / cancel a mark, always with a reason; nothing is overwritten), a **month CSV**,
  Recent changes, and **Location & QR** settings (use your current location, circle size, print the QR, make a new
  QR).
- **Notifications:** "Your attendance on … was changed" to the worker (phone + bell); "… tried to mark IN from 1.4 km
  away" and "N people didn't mark OUT on …" (07:00) to owners (bell). **Attendance alerts go to owners only**: there
  is no "Gets alerts" tick box for Attendance, so a worker never hears about a colleague.
- **Launcher:** the tile reads "Mark attendance" for workers; the owner sees "N in now · N not marked today · N no
  exit" (or "Set location & QR" until the plant is set up) and a "⚙ Location & QR" link.
- super_admin can open Attendance read-only for a plant (support view, logged for the owner).

**Migrations:** Attendance `0001_attendance.sql` (new schema `attendance_salary`, login `attendance_app`). On an
existing copy run `./scripts/add-railway-module.sh <copy> attendance_salary attendance_app ATTEND 3006 <address>`
first (it creates the login and runs this migration), then `./scripts/railway-migrate.sh <copy>`. The platform has
no migration in this release.

## v0.17.0 — 2026-10-15 — Plant staff means "employee"

**What's in it**
- **Plant staff no longer opens Floor Stock, Document Store, Complaint Box or Marketing Contacts.** Those need the
  module's own role: Store keeper, Document keeper, Complaint desk (Sales team for Marketing Contacts, when built).
  Each module's own server refuses a Plant-staff-only login, not just the launcher.
- Plant staff keeps the **Order Capture view** (orders without amounts) and will open **Attendance & Salary** (own
  attendance and overtime) when that module is built.
- A Plant-staff-only user of a plant with Order Capture goes straight into Order Capture after login.
- On Add / Edit user, Plant staff reads "Employee · <what it opens in this plant>".
- "Gets alerts" ticks for a module someone no longer works in stop sending (they were already re-checked at send time).

**Migrations:** none.

## v0.16.1 — 2026-10-15 — Clearer role buttons on Add / Edit user

**What's in it**
- Each role button shows the module it opens (e.g. "Store keeper · Floor Stock", "Document keeper · Document
  Store"). **Plant staff** lists what it opens in that plant, e.g. "Floor Stock · Order Capture (view only, no
  amounts) · never Lab Records".
- Roles for modules the plant hasn't switched on are hidden (e.g. Maintenance technician until Preventive
  Management exists). A role someone already holds stays, greyed with "not switched on", so it can be removed.
- Mobile says "for Lab Records WhatsApp alerts" only for owners and lab leads; otherwise "Mobile (optional)".
- Nobody's access changes. The decided change to what Plant staff means comes with Attendance & Salary (CLAUDE.md,
  status 2026-10-15).

**Migrations:** none.

## v0.16.0 — 2026-10-14 — Order Capture: notes after an order is saved

**What's in it**
- **"+ Add a note"** on the order page, for the owner and Order desk, on any order (pending, delivered or
  cancelled). Up to 300 characters; never changed or removed afterwards.
- The note typed with the order stays fixed; the yellow Note box lists it with every added note (who and when).
  History shows "Note by …". Plant staff and PlantOps support read notes but can't add them.
- New notification **"Note added to an order"** (bell only) to the owners and people ticked for Order Capture alerts,
  not the person who wrote it.

**Migrations:** Order Capture `0004_order_notes.sql` (order history accepts a "note" entry; no new table).

## v0.15.0 — 2026-10-14 — Order Capture: WhatsApp thank-you to the customer on "Delivered"

**What's in it**
- The **"Mark delivered"** panel has a tick box, **ticked by default**: "Send a WhatsApp thank-you to <customer>
  (+91 …)". When the order is saved as delivered, PlantOps sends the plant's approved Twilio WhatsApp template to the
  customer, with their name in it. The customer's reply goes to the plant's Twilio number.
- The order's **History** shows "WhatsApp thank-you sent", "… waiting to send" or "… not sent: <Twilio's reason>".
- **Once per order:** after Undo delivered + Delivered again, nothing more is sent.
- A delivery never waits for or fails because of WhatsApp. If Twilio can't be reached, the daily job tries again
  (at most 3 tries, within 24 hours).
- Only plants listed in `TWILIO_WHATSAPP_SENDERS` see the tick box (settings on `order-capture`: `TWILIO_ACCOUNT_SID`,
  `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_SENDERS`; docs/DEPLOY.md "Good to know").

**Migrations:** Order Capture `0003_customer_messages.sql` (one new table; no existing table changed).

## v0.13.3 — 2026-10-13 — The installed app shows the plant's logo and name

**What's in it**
- **Installed app ("Add to Home Screen") in the plant's own look:** a logged-in plant user's phone now installs the
  app with **the plant's logo** as the icon (on a white square) and **the plant's name** under it, in the plant's
  brand colour. Before login, and for super_admin, it stays PlantOps with the "P".
- A plant with no logo, or a WebP logo, keeps the "P" icon (upload a PNG or JPG logo in Business details).
- **Phones that already installed PlantOps keep the old icon:** remove it from the home screen and add it again
  after logging in (always needed on iPhone).
- Behind the scenes: phones fetch the icon without the login, so each plant's icon and install details are at a
  signed link (`/plant-app/<plant>.<logo version>.<signature>/…`) showing only the name, colour and logo.

**Migrations:** none.

## v0.13.2 — 2026-10-13 — Floor Stock: "Can make" at the bottom of the home page

**What's in it**
- Floor Stock home page: the "Can make from today's stock" card moved to the bottom, below the low-stock list and
  the buttons (History, Sections & items, …), so a long list no longer pushes them off the screen. Same for
  everyone who opens the page.

**Migrations:** none.

## v0.13.1 — 2026-10-13 — Order Capture: order note + owner's pending summary

**What's in it**
- **Order note:** staff can type an optional note (up to 300 characters) before saving a new order, e.g. "deliver
  after 4 pm". It is fixed once saved, like the customer copy, and the database refuses a change. It shows on the
  order page, the saved screen, one line on the pending list, the owner's CSV ("Order note" column after Place) and
  at the end of the owner's "New order" notification (shortened if too long).
- **Owner's pending summary** (owner only) at the top of the Pending tab: the total value of all pending orders,
  and per product the quantity, rate (lowest to highest when customers pay different rates), amount and number of
  orders. Worked out when the page opens, never stored; counts each order's latest version.

**Migrations:** Order Capture `0002_order_note.sql` (one new optional column on `orders`; no new grant).

## v0.13.0 — 2026-10-13 — Order Capture

**What's in it**
- **New module: Order Capture** at `orders.bluemins.life`. Staff take customers' orders on their phone instead of
  sending a WhatsApp message: customer by phone number (found, or added with the order), products with whole
  quantities and a rate filled in from that customer's last order (else the default rate), live total, and a
  reference (O-0001, O-0002 … per plant). Saving twice never makes two orders.
- **Order list:** Pending (oldest first, amber after 2 days) / Delivered / Cancelled, search by order no., name, phone
  or place, dates. The order page has the history and every version.
- **Handling:** Change (saved as a new version), Mark delivered (optional note and Zoho invoice no.), Cancel (with a
  reason; final), Undo delivered (owner only). If two people act at once, the second is told "just changed by …".
- **Rates** (owner): unit and default rate per PlantOps product. **Customers:** name, phone, place, one per phone
  number; the owner can **upload a CSV** (Google Sheets / Excel / Zoho) with a preview of new / unchanged / updated /
  rejected rows before anything is saved.
- **Alerts** (bell + phone): new order to the owner (and people ticked "Gets Order Capture alerts"); delivered to
  whoever entered it; cancelled (bell).
- **New role "Order desk".** Plant staff do **not** work in Order Capture (like Lab Records); give "Order desk" to
  whoever takes orders. Nothing can be deleted.
- **Launcher tile** "N pending · N pending over 2 days · N new today"; owner CSV export; support view with the owner's
  "Support access" page; super_admin "Open Order Capture (read-only)".
- **Behind the scenes:** the Indian-mobile phone rule is shared by Complaint Box and Order Capture (no change for
  users).

**Migrations:** platform `0014_order_capture.sql`; Order Capture `0001_order_capture.sql` (new schema and login: run
`add-railway-module.sh … order_capture …` after the platform migration, see DEPLOY.md "Adding a module").
**Deploy:** `platform`, `complaint-box` (shared phone code) and the new `order-capture` service (no volume). Lab
Records, Document Store and Floor Stock unchanged.

## v0.12.0 — 2026-10-11 — Complaint Box

**What's in it**
- **New module: Complaint Box** at `complaints.bluemins.life`. Plant staff record customer complaints on their phone
  (customer, mobile, place, item, optional batch, what went wrong) with up to 5 photos (shrunk on the phone) and
  one short video, and get a reference (C-0001, C-0002 … per plant).
- **Follow-up:** the complaint list (filters, search, tap-to-call, "Open N days", amber after 3 days), the complaint
  page with photos / video / history, notes with photos, In progress, Resolve with quick picks ("Replaced",
  "Refund given", "Not valid", "Entered by mistake") and Reopen (owner only), owner CSV export.
- **Item list** (owner): starter list from the plant's products + Dispenser / Delivery / Other; switched off, never
  deleted; complaint count per item; Recent changes.
- **Alerts** (bell + phone): new complaint; resolved (to whoever logged it); reopened; note / in progress (bell);
  storage nearly full; still open on day 3, 10, 17…
- **New role "Complaint desk"**; plant staff work in Complaint Box too. Nothing can be deleted; complaint details are
  locked after saving.
- **Launcher tile** "N open · N open over 3 days · N new today"; support view with the owner's "Support access"
  page; nightly encrypted backup of the photos / videos.
- **super_admin dashboard:** "Open Floor Stock (read-only)" now appears too (it was missing).
- **Behind the scenes:** Document Store's file storage moved into the shared module kit (no change for users);
  `add-railway-module.sh` refuses to register a module the platform doesn't know yet.

**Migrations:** platform `0013_complaint_box.sql`; Complaint Box `0001_complaint_box.sql` (new schema and login:
run `add-railway-module.sh … complaint_box …` after the platform migration, see DEPLOY.md "Adding a module").
**Deploy:** `platform`, `document-store` (shared storage code) and the new `complaint-box` service (with a volume).
Lab Records and Floor Stock unchanged.

## v0.11.1 — 2026-10-11 — "Send a test to this phone"

**What's in it**
- **Notifications page: "Send a test to this phone"** once phone notifications are on. One test message to that
  device only (nothing in the bell), with what to check on the phone if it doesn't arrive. A phone whose sign-up has
  expired is removed, so the page shows Off and it can be turned on again.
- Why: Android phones of plant 001 were turned on after the day's last notification, so nothing had been sent to
  them yet and there was no way to check them.

**Migrations:** none. Deploy the `platform` service only.

## v0.11.0 — 2026-10-11 — Floor Stock "Can make"

**What's in it**
- **Floor Stock works out how many boxes today's stock is enough for**, on the home page and each day page, after
  every count and correction. Each product shows "up to N box (M bottles)" and which material runs out first.
- **Set up by the owner on Sections & items:** a **Contents** button on raw material and consumable items ("1 packet
  = 25,000 g", damage allowance %, labels' count = loose pieces) and a **Recipe** button on finished goods ("1 bottle
  = 18.5 g preform + 1 cap + 1 label"). Bottles per box come from the PlantOps product. Store keepers see it
  read-only; every change shows in Recent changes.
- **Products that share a material** (e.g. one preform for two 1 L brands) are shown together as "make one OR the
  other", with the shared material's total for both.
- Nothing changes in the daily count or in existing data: the setup lives in three new tables.

**Migrations:** Floor Stock `0004_recipes.sql`. Deploy the `floor-stock` service only.

## v0.10.0 — 2026-10-11 — Notification settings, reminder hour, outbox, cleanup

**What's in it**
- **Notification settings** on the notifications page: per kind Phone + bell / Bell only / Off (Bell / Off for
  events that never buzz). Urgent ones are always on: ON HOLD, Form 3/4 FAIL, document expiry, someone locked out.
- **Floor Stock evening reminder hour** chosen by the owner on Sections & items: 5 pm–11 pm or Off (default 8 pm).
  **Evening jobs** now run every hour from 5 pm to 11 pm India time; Lab Records still reminds at 8 pm.
- **Nothing lost when PlantOps is briefly down:** a notification that can't be delivered waits in the module's
  outbox and is resent by the next morning / evening job (up to 10 tries or 3 days).
- **Old notifications** (90 days) are removed by the platform's morning job through a locked-down database
  function; the app itself still can't delete notifications.

**Migrations:** platform `0012_notification_settings.sql`, Floor Stock `0003_reminder_and_outbox.sql`,
Lab Records `0004_notification_outbox.sql`, Document Store `0002_notification_outbox.sql`. Deploy all four
services.

## v0.9.0 — 2026-10-11 — Document Store and PlantOps notifications

**What's in it**
- **Document Store notifications:** expiry at 30 / 7 / 1 days before, on expiry, then weekly (one per document,
  also to the responsible person, once per stage like the email), "You are responsible for …" (only that person),
  new / renewed documents (bell only), storage 80% / 95% full.
- **PlantOps notifications to owners:** someone locked out after 5 wrong PINs / passwords (opens Manage users),
  PlantOps support viewed a module (bell), a module switched on (phone) / off and plan changes (bell), plan
  renewal 30 / 7 / 1 days before and on the day (new platform step in **Daily jobs**).

**Migrations:** platform `0011_platform_notifications.sql` (PlantOps events without a module; renewal list
function). Needs **Postgres 15+**. Before deploying: `CRON_SECRET` on the **platform** service and the GitHub
variable `APP_URL`. Deploy `platform` and `document-store`.

## v0.8.0 — 2026-10-11 — Chosen people get alerts; Lab Records notifications

**What's in it**
- **Gets alerts** tick boxes on Manage users → Edit (and when adding a user, and for super_admin): besides the
  owners, only the people the owner ticks get a module's notifications, e.g. a manager for Floor Stock. Only
  modules the person works in are offered; a role change drops ones that no longer fit; every change is audited.
- **Notifications page** `app.bluemins.life/notifications` for everyone, and a 🔔 with the unread count in every
  module's header (staff who skip the launcher reach their alerts and turn on phone notifications there). The
  launcher bell now shows for everyone.
- **Lab Records notifications:** ON HOLD, Form 3/4 FAIL, ready for approval, approved / rejected (also to the
  technicians who tested the batch), result corrected (bell only), the morning reminder, and "No lab tests
  entered today" at 20:00 (new Lab Records step in **Evening jobs**). WhatsApp alerts are unchanged.

**Migrations:** platform `0010_alert_recipients.sql` (who gets which module's alerts; RLS). Deploy `platform`,
`lab-records`, `floor-stock` and `document-store` (header bell).

## v0.7.0 — 2026-10-11 — App notifications (bell + phone), Floor Stock first

**What's in it**
- **Bell 🔔 on the owner's launcher** with the unread count and a list (tap = open the module page, mark all
  read). Free phone notifications through Web Push once the owner taps **Turn on** (iPhone: Add to Home Screen
  first; the card explains it). PlantOps is now installable (`manifest.webmanifest`, app icon, `sw.js`).
- **Floor Stock tells the owners:** count saved / corrected / low stock / check the count (one notification per
  save, the most serious wins the title), "Today's stock count is not done yet" at 8 pm India time (new
  **Evening jobs** workflow), and setup changes by a store keeper (bell only). Never for the owner's own actions.
- Modules send events with `kit.notify()`; the platform decides who receives them (`POST
  /api/m/tenants/:tid/notifications`). Logging out turns notifications off for that phone. Email alerts are
  unchanged. Design and later phases: `docs/notifications.md`.

**Migrations:** platform `0009_notifications.sql` (tables `notifications`, `push_subscriptions`, both with RLS);
Floor Stock `0002_counting_tenants.sql` (plant ids for the evening job). Before deploying `platform`, add its
three `VAPID_*` variables (`pnpm --filter @plantops/platform push:keys`; docs/DEPLOY.md step 4). Deploy
`platform` and `floor-stock`.

## v0.6.2 — 2026-10-11 — Nightly encrypted backups

**What's in it**
- **Backup** workflow (`.github/workflows/backup.yml`, 02:00 India time): a `pg_dump` of the whole database with a
  new read-only login, checked, encrypted with `age` and uploaded to a private Cloudflare R2 bucket; dumps are kept
  30 days.
- Document Store copies its new uploaded files, encrypted, to the same bucket (`POST /api/cron/backup`, shared code
  in `packages/module-kit/src/backup.ts`, so any future app with files does the same).
- `pnpm backup:keygen` (key pair) and `pnpm backup list | db | files | decrypt` (restore). Only the public key is
  on servers and in GitHub.
- `scripts/setup-backup-login.sh` creates the read-only login `plantops_backup` (SELECT only, read-only sessions,
  BYPASSRLS so the dump has every plant's rows); `railway-migrate.sh` keeps its read access up to date.
- Document Store's S3 signing moved into `packages/module-kit/src/s3.ts` (now also lists a bucket).

**Migrations:** none. One-time setup per copy: docs/HANDBOOK.md section 11, "Setting it up". Deploy
`document-store` (the other apps are unchanged).

## v0.6.1 — 2026-10-08 — Plant staff role

**What's in it**
- **New role "Plant staff"** on the owner's Add user / edit user screens. A general plant worker who can work
  in every module the plant has switched on, with that module's normal staff rights, **except Lab Records**
  (lab technicians and lab leads only; refused by Lab Records' own server).
  - Floor Stock: same as a store keeper (count, add / edit items; no limits or sections).
  - Document Store: same as a document keeper; can be a document's responsible person.
  - Launcher: a tile per module they may open; with only one, they go straight into it.
- The SSO token is unchanged.

**Migrations:** `apps/platform/db/migrations/0008_plant_staff.sql` (adds the role row). Run
`./scripts/railway-migrate.sh <copy>` before pushing to `production`. Deploy **all four apps**: a module still on
v0.6.0 refuses plant staff until it is rebuilt.

## v0.6.0 — 2026-10-08 — Floor Stock

**What's in it**
- **Floor Stock (Phase 5)**, a new module app at `stock.bluemins.life` (port 3002). It replaces the evening
  WhatsApp message:
  - each plant's own sections and items, with a starter list made from the plant's products
  - the daily count: today's production + closing stock, for today or yesterday, pre-filled, locked on submit,
    corrections with a reason; append-only in the database
  - day page with Sold / Used / received worked out against the day before, history by date and by item,
    Recent changes, owner CSV, "Copy as WhatsApp message"
  - low-stock email to the owners (once per item per day), tile badges, read-only support view
- **Platform:** the owner's Floor Stock tile has a "⚙ Set up sections" link; the staff tile says "Daily stock
  count". No database change.
- **Email sender** moved into `packages/module-kit` (shared by Document Store and Floor Stock); Document Store's
  behaviour is unchanged.
- `apps/dev-module` no longer serves Floor Stock or Document Store (development only).
- **Deployment:** new `apps/floor-stock/Dockerfile`; `scripts/add-railway-module.sh` adds a module to a copy that
  already runs; `setup-railway-db.sh` includes Floor Stock for new copies; the daily workflow gets a Floor Stock
  step (skipped until the GitHub variable `STOCK_URL` is set).

**Migrations:** `apps/floor-stock/db/migrations/0001_floor_stock.sql` (new schema `floor_stock`). It needs the
`stock_app` login first. On an existing copy, run `./scripts/add-railway-module.sh <copy> floor_stock stock_app
STOCK 3002 <address>` **before** pushing to `production` (docs/DEPLOY.md, "Adding a module to a running copy").

## v0.5.1 — 2026-10-04 — Document Store email through Brevo's API

**What's in it**
- **Document Store:**
  - reminder emails can go through Brevo's HTTPS API (`BREVO_API_KEY` + `MAIL_FROM`). Railway's Hobby plan blocks
    outgoing SMTP, so SMTP sends timed out. SMTP still works where the host allows it.
  - a failed reminder email is tried again by each daily run for 7 days, then left as failed
- Daily jobs workflow: fixed invalid YAML; it had never run before.

**Migrations:** none.

## v0.5.0 — 2026-10-04 — Document Store follow-ups

**What's in it**
- **Document Store:**
  - owner-only ZIP download (`/api/export/files`): the CSV list plus the original file of every version; audited
  - English / Hindi / Odia screens, chosen from the header (a browser preference; emails stay English)
  - email reminders wait as "pending" until SMTP is set up and are then sent; old "Email is not set up yet"
    rows are retried once SMTP works
  - incomplete SMTP or storage settings now stop with a clear error instead of failing quietly
- Deployment: Railway's `railway.json` is deprecated, and new services can't use it. The `apps/*/railway.json`
  files are removed. Settings are now made in the dashboard, following `docs/DEPLOY.md`, and the Dockerfile is
  set by `RAILWAY_DOCKERFILE_PATH`, which `setup-railway-db.sh` now writes.
- New package: `archiver` (Document Store, for the ZIP).

**Migrations:** none.

## v0.4.0 — 2026-10-04 — first deployable release (Phases 1–4)

**What's in it**
- **Platform (Phase 1):**
  - plant login with plant code + username + PIN/password, and forced change of temporary secrets
  - super_admin: plants, plans, owners, users
  - owner: user management, business details (logo, brand colour), products
  - SSO with one-time handoff codes and EdDSA tokens
- **Launcher (Phase 2):**
  - module tiles per role and plan, with live numbers
  - single-module staff go straight into their module
  - direct module links for phones (`/sso/start`)
  - super_admin Modules screen and plant dashboard
  - plant brand colour on every screen
- **Lab Records (Phase 3):**
  - batches with hold / approve / reject
  - daily tests with automatic pass/fail
  - FSSAI Forms 1–4
  - append-only results, enforced by the database
  - failed-test flow
  - WhatsApp alerts (off until Meta approves)
  - daily reminders, print-ready registers, CSV export
  - support view (read-only, logged)
- **Document Store (Phase 4):**
  - documents with renewal history and files
  - expiry email reminders (off until SMTP is set up)
  - plan storage limit, CSV export, support view
- **Shared module kit** (`packages/module-kit`).
- **Deployment:**
  - Railway config per app (`apps/*/railway.json`)
  - `scripts/setup-railway-db.sh` and `scripts/railway-migrate.sh`
  - GitHub daily-job workflow
  - `docs/DEPLOY.md` and `docs/deployments/`

**Migrations** (all, first setup):
- platform `0001`–`0007`
- lab_records `0001`–`0003`
- document_store `0001`
