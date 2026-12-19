# Reports (B5): plan

Asked by the owner 2026-11-07: "a report tile on the main dashboard; the sales report first; later different sections".
Reference: the owner's Zoho Books Reports Center (sections on the left; Sales: by Customer, by Item, by Salesperson,
Summary) and their Zoho "Sales by Item, grouped by salesperson, Oct 2026".
Mock-ups (real Oct 2026 figures from plant 001's Zoho export): https://claude.ai/artifact/CmaHReL3fE5gALSh9DVZXb
Status: **built 2026-11-07 (v0.43.0)**: the owner said "build it". Changed with the owner before building: monthly /
quarterly / salesperson are **filters** on two reports (Sales by Item, Sales by Customer), not separate reports; the
Reports card is owner only.

## 1. Decisions (owner, 2026-11-07)
1. **Own "Reports" tile on the PlantOps dashboard** (not only a link inside Order Capture). Later report sections (stock,
   attendance…) hang off the same page.
2. **Owner only** (Accounts can be added later with one access row).
3. **Zoho history included:** imported Zoho invoices (Apr 2025 – 5 Nov 2026) and PlantOps bills (from 6 Nov 2026) form
   one sales history.

## 2. What sales means
- Sales = **bills**, not orders; cancelled bills left out; opening-balance bills (`OB-…`) left out.
- "Sales" = before GST (sub-total − discount, minus the GST inside when rates included GST); "Sales with GST" = the
  bill total. Zoho's own report uses the line amounts before GST, so the figures can be checked against Zoho.
- Rows by **PlantOps product** (bill line `sku_id`); Zoho lines whose code matched no product keep Zoho's name. Two Zoho
  names for one code count as one product (plant 001: PV_DM_1 "Deionised" / "Distilled").
- Salesperson: PlantOps bills' salesperson; Zoho bills' "Sales person" name as imported. Not set → "Not mentioned".
- Vehicle: PlantOps bills only (Zoho had none). Place: the customer's place (Zoho contacts not matched: "Not matched").

## 3. Screens (mock-ups 1–5)
1. **Dashboard tile "Reports"** (owner only, when Order Capture is switched on): last month's sales and the change on
   the month before. Opens the Reports page.
2. **Reports page:** sections on the left (Sales now; Receivables, Payments received, GST, Stock, Attendance & salary
   "later"), search, the Sales reports with one line on what each shows.
3. **Sales by Item:** date range (previous month default, this month, this financial year, custom), group by
   (none / salesperson / customer / place / vehicle / brand), compare with (none / previous period / same period last
   year), amount before / with GST; quantity and amount per product, group totals, grand total; CSV and Print / PDF.
4. **Sales by Customer:** bills, sales, sales with GST per customer, biggest first; salesperson filter.
5. **Sales Summary** (by month with change) and **Sales by Salesperson**; a name opens Sales by Item for that person.
6. Also listed: **Sales by Vehicle**, **Sales by Place**.
Phones: the same pages, tables scroll sideways; reports are mostly read on a PC.

## 4. Build (no database change expected)
- **Order Capture:** `/reports` pages + `src/server/reports.ts` (SQL over `bills` / `bill_lines` / `customers` /
  `zoho_contacts`, one query per report, plant-scoped by RLS as always); access row `reports` = owner (+ support
  read-only, logged like other pages); CSV with the shared writer.
- **Platform:** a "Reports" tile for owners when Order Capture is on (launcher tile list; opens
  `/sso/start?module=order_capture&next=/reports`), its number from Order Capture's summary endpoint (a `reports`
  request). No platform migration; SSO token unchanged.
- **Tests:** totals against a hand-worked set (incl. a GST-inclusive bill, a cancelled bill, an `OB-` bill, a Zoho
  bill with an unmatched code), grouping, date edges (IST), owner-only (Accounts / desk / staff refused), plant B sees
  nothing, CSV.
- **Check against Zoho:** plant 001's Oct 2026 Sales by Item by salesperson must equal the owner's Zoho screenshot
  (kedar ₹2,23,765, Bindu Sagar Bhoi ₹1,36,588, dillip ₹83,420, Anmol ₹2,050, not mentioned ₹200).

## 5. Phases
- **R1:** Reports page + Sales Summary, by Customer, by Item, by Salesperson (+ CSV / print), owner only.
- **R2:** dashboard tile with the number; Sales by Vehicle, by Place; compare with.
- **Later sections** (owner to order): Receivables (built v0.56.0, section 6), Payments received, GST (GST bills by
  month, HSN summary), Stock (Floor Stock), Attendance & salary.

## 6. Receivables (built 2026-11-10, v0.56.0)
Asked by the owner 2026-11-10 (from Zoho's Receivables list; "similar filters as Sales by Item"); plan and the three
recommendations approved the same day ("build").
- **Reports:** Customer Balances (opening, billed, received, closing per customer; = Zoho Customer Balance / Receivable
  Summary), Aging Summary (per customer by age; = AR Aging Summary), Aging Details (each unpaid bill with its age; = AR
  Aging Details), Bill Details (bills of a period with status and still due; = Invoice / Receivable Details). Quotes,
  delivery challans and sales orders left out (PlantOps has none).
- **Filters:** period (balances, bill details) or "as of" (today, end of last month / quarter / financial year, custom);
  age by due date (default, Zoho's way; no due date = bill date) or bill date; bands 15 or 30 days × 4; salesperson,
  place, vehicle; group by (per report); show who owe / also advances / everyone; bills all / not fully paid / overdue /
  paid. CSV and Print on each; a customer opens their Statement, a bill its page.
- **Rules:** amounts with GST; opening-balance bills count; cancelled bills and payments left out completely, with every
  allocation touching them (decision 3); "as of" counts bills, allocations and adjustments dated up to that day.
  Salesperson / vehicle belong to a bill: with either, Customer Balances works per bill and advances are left out.
  Aging shows unused advances apart (not taken off), like Zoho.
- **Zoho-closed amounts** (credit notes / write-offs, `bill_adjustments.kind = 'zoho_closed'`): the export doesn't say
  when, so the import dated them the import day (6 Nov); the reports count them from the bill's date, as Zoho shows them
  closed. Looking back before the real credit note this can be early.
- **Data:** Zoho history to 5 Nov 2026 + PlantOps from 6 Nov, one ledger.
- **Checked 2026-11-10** on a local copy of plant 001's live rows (read with the backup login, owner's OK; copy removed
  afterwards) against Zoho's AR Aging Summary by invoice date as of 05/11/2026 (₹1,06,306.26; the 10/11 PDF is the same).
  PlantOps as of 05-11-2026: ₹1,06,196.26. ayush, Bindu Sagar Bhoi, maheshwar and manas sahu equal Zoho to the paisa; the
  ₹110 is three record differences made in PlantOps after the import, not report errors: Deepak dhaba INV-001844
  ₹2,610 (bill and its payment cancelled in PlantOps on 9 Nov, still owed in Zoho); Hotel 10Mail INV-001763 ₹100 and
  Sahu Family Dhaba INV-001669 ₹1,200 (their Zoho payments cancelled in PlantOps on 7 Nov, paid in Zoho); Subrat Kumar
  Mishra opening balance ₹1,200 (Zoho's aging by invoice leaves contact opening balances out). **Owner 2026-11-10: the three PlantOps changes are correct (made on purpose); PlantOps is the record, Zoho is not corrected.** As of 10-11-2026 PlantOps
  shows ₹1,10,966.26 owed (incl. PlantOps bills since 6 Nov) and ₹7,465 unused advances.
- **Code:** `apps/order-capture/src/lib/receivables.ts` (pure rules + one table shape for page and CSV),
  `src/server/reports.ts` (`receivablesData`, `readRecParams`, `receivablesReport`), `/reports?section=receivables`,
  `/reports/receivables/<balances|aging|aging-details|bills>`, `/api/reports/receivables/<kind>` (CSV). Owner only
  (support reads). No migration; platform and SSO token unchanged.
- **Item filter + one-page print (2026-12-19, v0.115.2):** Owner 2026-12-19 ("item wise filter", "the PDF should come in one page"). All four Receivables reports: an **Items** tick list
  (same as Sales by Item), page + CSV; counts the **whole bill** of every bill that has a ticked item, because payments are
  made on a bill, not on an item (opening balances, free boxes and advances drop out; the report says so). **Print** has its
  own sheet: one A4 page whenever readable (two columns side by side from about 75 customers, up to about 220; longer
  reports run on to more pages, text never smaller).

## 7. Order to Payment (built 2026-11-10, v0.57.0)
Asked by the owner 2026-11-10 ("what stage each transaction is at; for some we haven't received the payment"). Mock-up
with plant 001's real orders: https://claude.ai/artifact/VUbSpP5peyr332yuX9pSCS (Board + List); owner "build" the same day.
- **Where:** Reports → Sales → **Order to Payment** (`/reports/order-payment`), owner only (support reads), CSV + Print.
- **Two views:** **Board** (a column per stage, a card per order: ref, customer, place, amount, days waiting, bill
  number, OVERDUE) and **List** (stage cards that filter + a table: entered, order amount, delivered, bill, bill amount,
  received, still due, waiting; totals). No dragging: an order moves only through Mark delivered, Make bill, Receive payment.
- **Stages:** Pending (days since entered) · Delivered, not billed (since delivered) · Billed, not paid (since the bill) ·
  Part paid (since the bill) · Paid (Closed; the Board shows the last 7 days, the List all) · Cancelled (only with
  "Show cancelled"). Amounts: the order for Pending / Delivered, still due with GST for Billed / Part paid, the bill for
  Paid. Overdue = still due after the bill's due date (none = the bill date).
- **One ledger (owner 2026-11-10: "do not differentiate, we will go long with PlantOps"):** bills imported from Zoho and
  bills made in PlantOps count alike; there is no Zoho column or cut-off date. Consequence: a delivered order whose Zoho
  bill was never linked to it shows as **Delivered, not billed** (plant 001 on 10 Nov: 36 orders delivered up to 5 Nov,
  ₹1,37,790), until it is linked. Today only the Zoho import links a bill to an order (by the invoice number typed on
  the order); a "Link a bill to this order" action is the follow-up the owner may order.
- **Filters:** orders entered (all / month / quarter / FY / custom), customer (name or mobile), salesperson (the bill's;
  no bill = who delivered), place, brand (Rates brand, else the name's guess), only overdue, show cancelled.
- **Code:** `apps/order-capture/src/lib/order-flow.ts` (rules), `src/server/reports.ts` (`readFlowParams`,
  `orderFlowReport`), `src/app/reports/order-payment/page.tsx`, `src/app/api/reports/order-payment/route.ts` (CSV).
  No migration; platform and SSO token unchanged. Tests: `test/order-flow-lib.test.ts` (10), `test/reports.test.ts` (+3).

## 8. Link bills to orders (built 2026-11-10, v0.58.0)
Asked by the owner 2026-11-10 ("let's fix it"; owner goes through them as time allows). Plant 001 on 10 Nov: 43 delivered
orders without a linked bill (11 sure matches; ~10 likely under "Retail Sales"; ~5 same customer, other amount; ~17 no
bill near the date).
- **Screen** `/bills/link` (owner; support reads), linked from Order to Payment: every delivered order without a bill,
  oldest delivery first, up to 3 suggested bills, a box to link any other bill by number, and **Link all N sure
  matches** (shows the list, links only after Confirm; each pair checked again on the server).
- **Order page:** "Billed in Zoho? Link the bill" for a delivered order without a bill (owner); **Unlink** with a reason
  on a linked Zoho bill.
- **Rules** (`src/lib/bill-link.ts`): candidates = imported Zoho bills, not cancelled, not opening balances, not linked,
  within 7 days of delivery, of the order's customer or of the order's exact amount. Ranked same customer + amount →
  same customer → same amount elsewhere. Sure = same customer + amount, ≤ 3 days, the only one, wanted by no other order.
- **Decisions (owner 2026-11-10):** owner only; linking moves no money (a Retail Sales bill stays in Retail Sales'
  account). Made while building: PlantOps bills are never linked / unlinked here (cancel the bill instead).
- Audit `bill.link` / `bill.unlink` in Recent changes. No migration (order_app may already UPDATE `bills.order_id`; one live
  bill per order is a unique index). Code `src/server/bill-link.ts`, `src/app/bills/link/`, API
  `/api/orders/<id>/bill-link`, `/bill-unlink`, `/api/bills/link-sure`. Tests `test/bill-link.test.ts` (7).

## 9. Business Overview + charts (owner 2026-11-16; release 1 = v0.76.0)
Asked by the owner 2026-11-16: "a sales chart, an expense chart (value and time) and other possible analysis charts",
with Zoho's Reports Center (a **Business Overview** section above Sales) and Zoho's Home dashboard (Receivables /
Payables cards, Cash Flow line, Income and Expense, Top Expenses) as the reference. Mock-up (sample numbers), approved
"go" the same day: https://claude.ai/artifact/2Aa4wMGUFDgPb6CjexjjrF.

**Screens**
1. **Reports → Business Overview** (new first section; `/reports/business`): customers owe you (not due yet / overdue,
   as Receivables' aging on today by due date), you owe vendors (Payables, not due yet / late), **Cash flow** (money in −
   money out each month and its running total from the period's start, with start / in / out / end beside it), **Income
   and Expense** per month with *By bill* (accrual) / *By payment* (cash), **Top expenses**. Period: last 12 months
   (default) or this financial year.
2. **Business charts** (`/reports/business/charts`): filters period (last 12 months, month, quarter, FY, custom), show
   by month / week / day (day only up to 62 days, week up to 1 year; else the next bigger), brand (sales charts only),
   before / with GST. Charts: sales by month (+ the same period last year as a dashed line), sales by brand (stacked),
   sales by day / week, orders by day of the week (average a day), expenses by month (purchases / salary / van / other
   cash), where the money went (expense types, biggest first), sales and expenses side by side, money in and money out,
   what customers owe at each period end, top 10 customers. Each chart: hover / tap a bar for its amount, a "Table"
   view under it; one CSV of the figures per period.
3. Owner only (+ support reads), the existing `reports` access row. Nothing stored; no migration; SSO token unchanged.

**What each word means**
- **Sales** = bills (PlantOps + Zoho history; cancelled and opening `OB-` bills left out, 20 L month bills `J20-` in) +
  **van cash sales** (van report's total sales − its "not paid" part, which becomes a bill when posted; cancelled van
  reports left out). Van sales have no brand: shown as their own "Van sales" part, left out when a brand is picked.
  Before GST by default.
- **Expenses** = purchase bills (before GST; with GST when chosen) + cash-book expenses (by expense type, work day) +
  plant spending from staff cash ("Spent from this cash", by type) + van trip costs (diesel, meal, tiffin, toll) +
  **salary of paid months** (release 2). Staff advances and "Took back" are not expenses (they are part of salary);
  owner in / out, bank deposits and other money in / out are not expenses.
- **Money in** = customer payments (not cancelled; PlantOps + Zoho) + van cash sales. **Money out** = vendor payments +
  cash-book expenses + staff-cash spending + van trip costs (+ salary paid, release 2). The running total is **not a
  bank balance** (PlantOps doesn't hold the bank account).
- **Left over** (sales − expenses) is "a rough guide": no rent, power, loans or GST unless entered as expenses. No
  Balance Sheet or full Profit and Loss (owner agreed to the simple Income and Expense).
- Possible double count to watch: a purchase paid in cash and *also* typed as a cash-book expense counts twice; a van
  trip sale that also got a PlantOps bill counts twice.

**Release 2: salary** (owner's yes 2026-11-16, "start working on the salary"; built v0.77.0): Sales asks the platform for a 60-second
lookup ticket (`LOOKUPS` gains `order_capture → attendance_salary: ["salary_totals"]`), Attendance answers per month
the total cost of paid months (earned + overtime + holiday work + TA + DA + claims, from the frozen figures), totals only,
no names. Salary shows from the month marked paid.

**Code (release 1):** rules `apps/order-capture/src/lib/business.ts` (pure; buckets, series, running total, top lists),
reads `src/server/business.ts`, charts drawn on the server (`src/app/reports/business/charts.tsx`: bars, stacked /
grouped bars, a line, horizontal bars; plain HTML + SVG, no chart library), pages `src/app/reports/business/**`, CSV
`src/app/api/reports/business/route.ts`. Tests `test/business-lib.test.ts`, `test/business.test.ts`.

**Data check on plant 001's live rows (2026-11-16, read-only; owner: "ensure the chart gives me right data")**
- **Totals are right:** on sample data every page figure matched an independent SQL sum (sales, expenses, money in /
  out, customers owe / overdue, last-year change). Live October = ₹5,02,811 = the salespeople the owner checked against
  Zoho on 7 Nov (₹4,46,023) + manas sahu ₹47,478 + maheshwar ₹5,510 + 5 PlantOps bills ₹3,800.
- **No double counting today:** no PlantOps bill dated before 6 Nov has a matching Zoho bill; no order has two bills;
  the 3 vendor payments from Petty Cash (10–12 Nov) are not also in the cash book; both van reports were cancelled;
  the cash book's only entry (C-0009, a collection) was cancelled by the owner the same day.
- **What would mislead a decision (handled or open):**
  1. Records really start **Feb 2026** (Apr 2025 – Jan 2026: 6 stray Zoho bills). Fixed: last year is compared only
     when the plant has records for it (first month with 10+ bills), and a note says when the period starts earlier.
  2. Purchases mix running materials and **equipment / repairs** (Oct 2026: ₹1,57,069 for RO membrane, ozone
     generator, pump, filter media). Open: the owner decides whether to mark purchase items as equipment (shown apart).
  3. **Costs not in PlantOps yet:** salary (release 2), electricity, rent, diesel and other cash costs (the cash book
     has no expenses yet). "Left over" is therefore not a profit; the pages say so.
  4. **20 L jar sales** from the other app are not in sales until the monthly J20 bills start (November's in December).

**Release 2 built (v0.77.0, 2026-11-16):** Attendance `GET /api/plantops/salary-totals` (lookup ticket, scope
`salary_totals`; totals only) → Sales `src/server/salary-link.ts` → `addSalary` in `src/server/business.ts`: paid months'
cost as the expense "Salary" (month's last day), salary paid and advances as money out. When Attendance is off or doesn't
answer the pages say salary is missing (never ₹0). Platform: `LOOKUPS` gains `order_capture → attendance_salary:
["salary_totals"]` (no code change, no migration). Tests: Attendance +3, platform lookup +1, Sales +1.

## 10. Day report + 9 pm notification (owner 2026-11-16; v0.79.0, built, not deployed)
Asked by the owner 2026-11-16 ("a daily report at the end of the day"); mock-up approved ("build it"):
https://claude.ai/artifact/EenMuXKx7ffECUk2wQ41Fv. Decisions (owner, 2026-11-16): all four other modules answer;
**owners only** get the notification; Plant board later.

**Page:** Reports → Business Overview → **Day report** (`/reports/day?d=YYYY-MM-DD`; owner, support reads). ‹ › moves
a day (never after today). "Needs you" at the top (each section's points), four headline numbers (sales = bills + van
cash sales with GST vs the same weekday last week; money received cash / online; delivered; what customers owe vs the
day before), then sections Orders · Bills & payments · Cash book · Purchases · Stock · Attendance · Complaints · Job
applications (a module switched off for the plant is left out; one that doesn't answer in 5 s shows "Numbers
unavailable" and is listed in Needs you). Copy as WhatsApp message, Print. Nothing is stored.

**Other modules:** each serves `GET /api/plantops/day-report?date=` with a 60-second platform lookup ticket, scope
`day_report` (`LOOKUPS`: `order_capture` → floor_stock, attendance_salary, complaint_box, job_applications), answering
`DayReportPart` (`packages/types`: summary, tone, rows, attention) in its own words; shared route
`packages/module-kit/src/day-report.ts`. Floor Stock = the day page's numbers (counted when / by whom, made, sold, low,
check the count, Can make). Attendance = present / not marked / day off / late after "Work starts at" / no OUT / field
days / claims waiting, **never money**. Complaint Box = logged, resolved, open with days open (no phone numbers). Job
applications = came in by position, still new (no names or phones).

**Notification:** kind `order_capture.day_report` (`roles: ["tenant_admin"]`: offered to owners only in settings),
level push, sent with `only_listed` to the plant's owners (from alert-contacts), dedupe `day_report:<date>`, link to the
day's page. Job `POST /api/cron/day-report` (CRON_SECRET), cron-job.org row 14 at 21:00 IST (HANDBOOK section 10).
Plants: those with a cash book (`cash_tenants()`; listing every Sales plant would need a new database function: ask
first if a plant without a cash book wants it).

**Not in release 1:** overtime hours, the Plant board, a CSV, a chosen notification time per plant.

**Code:** `apps/order-capture/src/lib/day-report.ts` (pure), `src/server/day-report.ts`, `src/server/day-report-job.ts`,
`src/app/reports/day/page.tsx`, `src/app/api/cron/day-report/route.ts`; each module's `src/server/day-report.ts` +
`src/app/api/plantops/day-report/route.ts`. Tests: Sales `day-report-lib` (8) + `day-report` (7), Floor Stock 3,
Attendance 2, Complaint Box 2, Job applications 2, platform lookup +1.
