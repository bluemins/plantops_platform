# Profit & Loss and Balance Sheet: phase plan

Asked by the owner 2026-11-20: "Balance sheet (cash, receivables, inventory, fixed assets, debt, payables, equity) and
P&L (sales, cost of goods sold, operating expenses, taxes, net income). If any data is missing, plan something for the
owner to enter it, so we get a proper view."

Status (end of 2026-11-28): **F1, F2 and F3 built and deployed together** (Sales v0.92.0, `production` = `b5f2d95`,
migrations `0030` + `0031` applied). Break-even planner fully decided (BE-D1…BE-D18, mock-up OK), not built. F4–F8 planned
only (section 3). Every decision has its why (sections 2, 3 and 8.3).

**Rule for this plan (owner, 2026-11-28):** every decision is written down **with why** it was made (the reason, and
the effect when the owner chose differently from the recommendation), so the owner can read it later.

## 0. Where we stopped (handover, end of 2026-11-28)

**Read this first in the next session.**

**Live on the shared copy (2026-11-28):**
- **F1** (v0.91.0): Sales → **Books** tab (owner only, D3; support reads, logged): books start date, other expenses (bank /
  UPI / card; cash refused → cash book; look-alike warning), repeat expenses (one confirm a month), bill copies, **Sort
  your costs** (one list of cost groups, starter guess counts only after Save all); **Reports → Profit & Loss** by month.
- **F2** (v0.92.0): **Stock prices** (purchase item ↔ Floor Stock item, price = latest bill × Floor Stock's Contents,
  typed prices, finished goods from the recipe + extra per box), **Stock value** (by group, opening stock per group on the
  start date); P&L cost of goods = what was used where stock is known at both ends. Floor Stock answers quantities only
  (lookup `stock_quantities`).
- **F3** (v0.92.0): **Bank accounts** (last 4 digits, month-end balances from statements, corrections with a reason,
  statement copies); "Paid from: Bank" picks an account.
- Deploy record: `docs/deployments/shared.md` (2026-11-28 row). Not yet clicked through in a browser by anyone.

**Owner to do first (on the live copy, in this order; section 3 "Release F1 + F2 + F3 together"):**
1. Books → start date **1 Apr 2026**.
2. Sort your costs → check the guesses → Save all.
3. Bank accounts: each account with its 31 Mar 2026 balance, then each month end Apr–Oct (statement copy optional).
4. Repeat expenses: rent, internet, loan EMI.
5. Other expenses: electricity bills Apr–Nov, anything else paid from the bank.
6. Stock prices: accept the suggested links, answer "1 bundle = N rolls" where asked, type prices for the rest (returnable
   jars can stay without one), extra per box if wanted.
7. Stock value: opening stock per group on 1 Apr 2026 (estimate).
8. Reports → Profit & Loss: read "Before you trust this" and fix what it lists. Report anything that looks wrong.

**Next to build (my recommendation, owner picks in the next session):**
1. **Attendance salary split** (blocker 4 in section 8.4): Attendance's `salary_totals` answer gains totals per pay type
   (monthly / fixed vs per day) for a paid month. **Ask first** (an Attendance answer change; no schema change expected).
2. **BE1, the Break-even planner's month plan page** (section 8.4b): needs the salary split; uses F1 (other expenses,
   cost groups → fixed / per box, BE-D1) and F2 (cost of one box, `stock_quantities` production for electricity per box,
   BE-D2). Migration for planner settings + `breakeven_plans` (section 8.5): **show it first**.
3. Then BE2 + BE3 (progress during the month, can-you-make-it), BE4 (quarter plan), BE5 (collection target).
4. Books later: F4 assets + depreciation, F5 loans / GST paid / income tax, F6 opening balances + Balance Sheet, F7
   Month close, F8 bank import (ask first). Each: mock-up → OK → build.
5. Reminder for the owner (BE-D18, `docs/TODO.md` Later): split the plan by salesperson / route once BE1 has run a month
   or two.

**Decisions already taken (details and why in the sections named):** D1–D8 (section 2), F1-a…F1-j and F2-a…F2-j /
F3-a…F3-f (section 3), BE-D1…BE-D18 (section 8.3). Mock-ups: break-even https://claude.ai/artifact/PWfxdTfXEBRgoNHLhsxRvn
(OK'd, v8), F1 https://claude.ai/artifact/QLq6ztGnmjQ7WMVxs477wc, F2 + F3 https://claude.ai/artifact/Nh8jvz95zzVsGF2twyhhUH.

**Morning report Phase 4 overlap:** Phase 4 adds Floor Stock facts through a lookup (Phase 3 already added
`stock-levels` in Floor Stock). Reuse that lookup for "boxes made per month" (electricity per box, BE-D2) instead of
building a second one.

These are **management reports for the owner**, not audited accounts. The CA's books stay the official ones; section 7
lets the owner compare the two.

---

## 1. What PlantOps has and what is missing

| Line | Have it? | Source today / what to add |
|---|---|---|
| Sales | ✅ | Bills (Zoho history + PlantOps), van cash sales, 20 L month bills (Business Overview's "Sales") |
| Discounts, write-offs | ✅ | Bill discounts; write-off adjustments (v0.83.0) → "Bad debts" expense |
| Purchases | ✅ partly | Purchase bills, but **materials, equipment and services are mixed** → mark each purchase item (F1) |
| Salary | ✅ | Paid months from Attendance (v0.77.0) |
| Cash expenses, van costs, staff spending | ✅ | Cash book (C1–C4) |
| **Expenses paid from the bank** (electricity, rent, phone, insurance, bank charges) | ❌ | New **Other expenses** list (F1) |
| **Stock value** (opening / closing) | ❌ | Quantities in Floor Stock, no prices → **stock prices** (F2) |
| **Bank balances** | ❌ | New **Bank accounts** with a monthly closing balance (F3) |
| **Fixed assets + depreciation** | ❌ | New **Asset register** (F4) |
| **Loans + interest** | ❌ | New **Loans** with EMIs (F5) |
| **GST owed to / by government** | ✅ partly | GST on bills and purchase bills; add **GST paid (challan)** entries (F5) |
| **Income tax** | ❌ | "Income tax paid" entry (F5); P&L shows profit before and after it |
| **Owner's capital, drawings** | ❌ | Opening balances (F6); cash book owner in / out + bank drawings |
| Customers owe / advances | ✅ | Receivables, customer advances |
| Vendors owed / advances | ✅ | Payables, vendor advances |
| Staff advances not yet recovered | ✅ | Attendance (needs a lookup scope, F6) |
| Cash in hand | ✅ | Cash book's last close |

---

## 2. Decisions for the owner (my recommendation first)

| # | Question | Recommended | Why |
|---|---|---|---|
| D1 | Start date of the books | **1 Apr 2026**, with every opening figure copied from the **CA's 31 Mar 2026 balance sheet** | One page from the CA gives all opening numbers (assets, loans, capital, stock, bank). Sales and purchases are in PlantOps from Feb 2026, so FY 2026-27 is complete. |
| D2 | Where it lives | **Sales → Reports → Business Overview** (P&L, Balance Sheet) and a new **Books** tab in Sales for the entry screens | Sales already holds bills, purchases and cash. No new service (Railway cost rule). |
| D3 | Who enters | **Owner: everything. Accounts: monthly entries only** (bank balances, other expenses, EMIs, GST paid). **Only the owner sees** the P&L, Balance Sheet, assets and loans | Accounts already records purchases. Profit and capital stay private. |
| D4 | Bank: full ledger or monthly balance? | **Monthly closing balance typed from the statement** (+ optional statement photo / PDF) | A few minutes a month. A full bank ledger (importing every SBI line) is phase F8 later, built on Bank remarks. |
| D5 | Stock prices | **Materials: last purchase rate automatically** (purchase item ↔ Floor Stock item link); unlinked items: owner types a price. **Finished goods: material cost from the "Can make" recipe** (+ optional labour / power per box) | Almost no typing; the prices follow the purchase bills. |
| D6 | Depreciation | **Income-tax WDV rates** by asset group (plant & machinery 15 %, vehicles 15 %, building 10 %, furniture 10 %, computers 40 %), owner can change per asset | Same as the CA uses, so the figures come close to the CA's. |
| D7 | Opening capital | **Worked out** = opening assets − opening liabilities (the CA's figure should match) | A proprietor rarely knows "capital" separately. |
| D8 | Month close | A **Month close checklist** page that lists what is missing for a month (bank balance, EMIs, electricity, last-day stock count, salary paid) | The owner can see whether the P&L for a month is complete before trusting it. |

**Owner's answers (2026-11-28):**

| # | Decided |
|---|---|
| D1 | **Decided 2026-11-28: books start 1 Apr 2026.** The CA's computation sheets (in `refeDocs/ca/`, git-ignored) are presumptive 44AD with no books, so openings come from the owner's asset list, statements and estimates (table below). |
| D2 | As recommended: **inside Sales** (Reports → Business Overview + a Books tab). |
| D3 | **Owner only, changed from the recommendation**: only the owner enters the figures and only the owner sees the P&L, Balance Sheet, assets and loans. Accounts gets nothing new. PlantOps support reads (logged), as on every report. |
| D4 | As recommended: **monthly closing balance** typed from the statement (+ optional file). |
| D5 | As recommended: **prices from purchase bills** (last rate, purchase item ↔ Floor Stock item link); finished goods from the "Can make" recipe. |
| D6 | As recommended: **income-tax WDV rates**, the CA's method. |
| D7 | As recommended: **capital worked out** (assets − liabilities), shown beside the CA's figure. |
| D8 | As recommended: **Month close checklist**. |

**D1: working from the computation sheet.** A computation sheet shows the year's profit, the income-tax depreciation
schedule (each block's written-down value) and the tax. That covers part of the opening figures:

| Opening figure on 1 Apr 2026 | From the computation sheet? | Otherwise from |
|---|---|---|
| Fixed assets (WDV per block) | ✅ the depreciation schedule's closing WDV for FY 2025-26 | — |
| Last two years' profit (to compare with PlantOps' P&L) | ✅ | — |
| Customers owe / vendors owed on 31 Mar 2026 | ❌ | Already in PlantOps (Zoho invoices, payments, purchases imported) |
| Bank balances on 31 Mar 2026 | ❌ | The bank statement's 31 Mar balance (owner types it, F3) |
| Loans outstanding on 31 Mar 2026 | ❌ | Loan statement / EMI schedule (F5) |
| Stock on 31 Mar 2026 | Maybe (if the sheet states closing stock) | Else the owner's estimate, marked as an estimate (no Floor Stock count then) |
| Cash in hand on 31 Mar 2026 | Maybe | Else the owner's figure |
| Capital | Worked out (D7) | — |

**Read 2026-11-28** (the owner shared the AY 2025-26 and AY 2026-27 statements of income; copies go in `refeDocs/ca/`,
git-ignored; no personal details or amounts are copied into this repo):
- **FY 2025-26 (AY 2026-27):** the plant's income is filed as **presumptive income u/s 44AD** (a fixed share of
  turnover). Presumptive filing needs **no books of account**, so the sheet has **no balance sheet, no depreciation
  schedule, no stock, no loans, no debtors / creditors**. It gives only the year's turnover and deemed income.
- **FY 2024-25 (AY 2025-26):** before the plant; nothing usable for the plant's opening figures.

**So the computation sheets give no opening balances.** Revised recommendation for D1 (waiting for the owner's OK):

| Opening figure on 1 Apr 2026 | From |
|---|---|
| Fixed assets | **Asset list typed by the owner** (F4): each machine / vehicle / building with purchase date and cost (from its bill); PlantOps works out the value on 1 Apr 2026 at the D6 rates |
| Customers owe / vendors owed | Already in PlantOps (Zoho imports) |
| Bank on 31 Mar 2026 | The bank statement's balance (F3) |
| Loans on 31 Mar 2026 | Loan statements (F5) |
| Stock on 31 Mar 2026 | **The owner's estimate**, marked as an estimate (no Floor Stock count then) |
| Cash in hand on 31 Mar 2026 | The owner's figure |
| Capital | Worked out (D7) |

Effects on other parts of this plan:
- **D6:** the CA does not work out depreciation under 44AD, so "close to the CA's figures" no longer applies; income-tax
  WDV rates stay as a sensible management estimate.
- **Section 7 (compare with the CA):** the CA's profit is a deemed share of turnover, not a real profit, so only the
  **turnover** can be compared (PlantOps sales for the year against the return's turnover).
- These reports stay management reports; whether presumptive filing still suits the business as turnover grows is a
  question for the CA, not for PlantOps.

---

## 3. Phases

Each phase: mock-up → owner OK → build → tests → release. Every new table: `tenant_id` + FORCE RLS, `order_app`
SELECT + INSERT only (corrections = new rows / cancel with a reason, like the cash book), audited.

### F1: P&L (first useful page)
- **Purchase item kind** (owner, on Purchases → Items, and while recording a bill): Raw material / Packing material /
  Consumable / **Equipment (fixed asset)** / Repairs & maintenance / Service / Other expense. Starter guess from the
  item name; owner corrects. Plant 001's October RO membrane, ozone generator, pump → Equipment.
- **Expense type → P&L group** on the cash book's expense types (Power, Fuel, Rent, Repairs, Office, Travel, Food,
  Transport, Other).
- **Other expenses** (Books → Other expenses): date, type, amount, paid from (bank account / UPI / card), note, optional
  bill photo. For anything not paid from petty cash and not a vendor purchase bill. A **repeat monthly** tick (rent,
  internet) pre-fills next month's entry for one-tap confirm.
- **P&L page** (Reports → Business Overview → Profit & Loss): period (month / quarter / FY / custom), by month columns,
  CSV, print.
  - Revenue: sales before GST − discounts
  - Cost of goods sold: opening stock + material purchases − closing stock (until F2: purchases only, with a note)
  - **Gross profit**
  - Operating expenses by group: salary, power, fuel / van, rent, repairs, transport, office, bad debts (write-offs),
    other
  - Depreciation (from F4), interest (from F5)
  - **Profit before tax**, income tax paid (F5), **net profit**
- Migration (Sales `0030`, the next free number on 2026-11-28; check again before writing it): `purchase_items.kind`, `expense_categories.pl_group`, `other_expenses` (+ cancels).

### F1 in detail (planned 2026-11-28; owner: "mock-up OK, go with your recommendations, plan F1")

**Goal:** a Profit & Loss page the owner can trust month by month, and the costs PlantOps doesn't have today
(electricity, rent, phone, EMI paid from the bank). Also gives the Break-even planner its fixed costs and electricity.

**F1 decisions (my recommendation first; waiting for the owner's OK, with why):**

| # | Question | Recommended | Why |
|---|---|---|---|
| F1-a | One list or "kind" + mapping? | **One list of cost groups** used everywhere (purchase items, cash-book expense types, other expenses), instead of a purchase "kind" plus a separate P&L mapping as written above | One choice per item instead of two; the same word means the same thing on every screen and in the P&L. |
| F1-b | The groups | Cost of goods: **Raw material** (preforms, bottles, jars), **Packing** (caps, labels, shrink, cartons), **Consumables** (chemicals, filters, ink). Running costs: **Power**, **Van running** (diesel, toll, trip meals), **Rent**, **Repairs & spares**, **Transport** (freight, courier, hired vehicle), **Office** (phone, internet, stationery, software), **Licences & testing** (FSSAI, BIS, lab fees), **Other**. Not a cost: **Equipment** (an asset, F4), **Loan EMI** (split into interest in F5). Salary (Attendance) and Bad debts (write-offs) are filled automatically, never picked. | Matches how a water plant's money goes out; licences / testing is a real recurring cost for this industry; Equipment and EMI kept out of profit so the P&L isn't wrong before F4 / F5. |
| F1-c | Who sorts items into groups | **Owner only** on Books → Sort your costs, with a starter guess from the name (shown as "guess" until saved). Accounts' screens don't change (D3); a new item Accounts adds gets a guess and shows in "Not sorted yet". | D3 = owner only; a guess means one "Save" instead of typing every item. |
| F1-d | Paid from | **Bank / UPI / Card / Other** + an optional name ("SBI current"). **Cash is refused** with "use the cash book". | Cash is already counted in the cash book; typing it here too would count it twice. Bank accounts become real in F3. |
| F1-e | Repeat monthly (rent, internet, EMI) | A **repeat expense** (name, group, amount, paid from, day of month). Books shows "Due this month: Rent ₹20,000 · Confirm" (amount can be changed on confirm); confirming saves that month's entry. Once per repeat per month. | One tap a month; the same repeat is never entered twice for a month. |
| F1-f | Double entries | When the same amount is already in the cash book or a purchase bill within 3 days, **warn** ("Looks like PB-0046 on 12 Nov. Save anyway?"); never refuse. | The commonest mistake (D-section 6 "counts twice"); a warning, because two equal bills can be real. |
| F1-g | Bill photo on an other expense | **Yes**, one PDF or up to 3 photos, same rules and storage as purchase bill copies (v0.82.0). | The electricity bill is the proof of the amount; the storage code already exists. |
| F1-h | Books start date | Owner sets it once on Books (plant 001: **1 Apr 2026**, D1); the P&L shows nothing before it. Saved as a dated row (a later change keeps the old one). | Generic for every plant; D1's date for plant 001. |
| F1-i | Business Overview's charts | **Unchanged in F1** (they keep their 4 groups). The P&L is a new page. | Doesn't change a report the owner already uses; the charts can move to the new groups later. |
| F1-j | Notifications | **None in F1.** The "October books: 3 things to enter" bell comes with F7. | Only the owner enters; nothing to tell anyone else. (N5+ rule: listed here as "no events".) |

**Screens** (Sales; mock-up first):
1. **Books tab** (owner; PlantOps support reads, logged; everyone else 403):
   - **Due this month**: repeat expenses not yet confirmed for the month (Confirm / change amount).
   - **Other expenses**: month list with totals by group, "+ Other expense" (date, group, amount, paid from, paid to,
     note, bill copy, "repeat every month" tick), cancel with a reason (owner), CSV.
   - **Repeat expenses**: list, add, change amount / day, switch off.
   - **Sort your costs**: every purchase item and cash-book expense type with its group (guess shown in grey), "Save";
     filter "Not sorted yet".
   - **Books start date** (once).
2. **Reports → Business Overview → Profit & Loss** (owner; support reads): period month / quarter / financial year /
   custom; a column per month; CSV, print.
   - Sales (after discounts, before GST): the Business Overview sales facts (bills, van cash sales, 20 L month bills).
   - Cost of goods: Raw material + Packing + Consumables from purchase bills (before GST; a bill's discount / rounding
     shared over its lines) and cash book. **Until F2:** "Stock change not counted yet" (purchases ≠ use).
   - **Gross profit** (₹ and % of sales).
   - Running costs by group: Salary (Attendance paid months; a month not marked paid says so, never ₹0), Power, Van
     running, Rent, Repairs & spares, Transport, Office, Licences & testing, Bad debts (write-offs), Other.
   - **Profit before depreciation and interest**; Depreciation "from F4", Interest "from F5", Income tax "from F5".
   - Below: Equipment bought and Loan EMI paid ("not costs, shown so the money is accounted for").
   - **Before you trust this**: items not sorted, months without a Power entry, salary months not paid, stock change not
     counted, entries before the start date.
   Sources: purchase bills (bill date), cash book and van reports (work day), staff-cash spending, other expenses (date
   spent), write-offs (their date), Attendance salary (`salary_totals`, existing lookup).

**Migration `0030_books_f1.sql`** (Sales; draft, to show the owner before building):
```sql
-- cost groups (one list, F1-b); null = not sorted yet (the guess lives in code)
alter table order_capture.purchase_items add column pl_group text check (pl_group in ('raw_material','packing',
  'consumables','power','van_running','rent','repairs','transport','office','licences_testing','other','equipment','loan_emi'));
alter table order_capture.expense_categories add column pl_group text check (/* same list */);
grant update (pl_group) on order_capture.purchase_items, order_capture.expense_categories to order_app;

create table order_capture.books_settings (            -- start date; latest row wins, never changed
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, start_date date not null,
  created_by uuid not null, created_by_name text not null, created_at timestamptz not null default now());

create table order_capture.repeat_expenses (           -- rent, internet, EMI ...
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 60), pl_group text not null check (/* list */),
  amount numeric(14,2) not null check (amount > 0 and amount <= 10000000),
  paid_from text not null check (paid_from in ('bank','upi','card','other')), paid_from_name text check (length(paid_from_name) <= 60),
  paid_to text check (length(paid_to) <= 100), day_of_month int not null check (day_of_month between 1 and 28),
  active boolean not null default true, created_by uuid not null, created_by_name text not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (tenant_id, id));

create table order_capture.other_expenses (            -- OE-0001 ... ; cancelled with a reason, never changed
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, ref_no int not null check (ref_no >= 1),
  spent_on date not null, pl_group text not null check (/* list */),
  amount numeric(14,2) not null check (amount > 0 and amount <= 10000000),
  paid_from text not null check (paid_from in ('bank','upi','card','other')), paid_from_name text check (length(paid_from_name) <= 60),
  paid_to text check (length(paid_to) <= 100), note text check (length(note) <= 300),
  repeat_id uuid, repeat_month date check (repeat_month is null or extract(day from repeat_month) = 1),
  created_by uuid not null, created_by_name text not null, created_at timestamptz not null default now(),
  cancelled_at timestamptz, cancelled_by uuid, cancelled_by_name text,
  cancel_reason text check (cancel_reason is null or length(trim(cancel_reason)) between 3 and 300),
  check ((repeat_id is null) = (repeat_month is null)),
  unique (tenant_id, ref_no), unique (tenant_id, id),
  foreign key (tenant_id, repeat_id) references order_capture.repeat_expenses (tenant_id, id));
create unique index other_expenses_repeat_once on order_capture.other_expenses (tenant_id, repeat_id, repeat_month)
  where repeat_id is not null and cancelled_at is null;

create table order_capture.other_expense_files (       -- like purchase_bill_files (0026)
  /* id, tenant_id, expense_id, storage_key unique, file_name, content_type (pdf/jpeg/png/webp), size_bytes ≤ 10 MB,
     sha256, created_by, created_by_name, created_at; fk (tenant_id, expense_id) */ );

-- every new table: FORCE ROW LEVEL SECURITY + tenant_isolation policy; order_app SELECT + INSERT only, plus
grant update (name, pl_group, amount, paid_from, paid_from_name, paid_to, day_of_month, active, updated_at) on order_capture.repeat_expenses to order_app;
grant update (cancelled_at, cancelled_by, cancelled_by_name, cancel_reason) on order_capture.other_expenses to order_app;
```
Backward-compatible (new columns nullable, new tables ignored by older code). No platform change, no SSO token change, no
new lookup (salary uses the existing `salary_totals`), no new service.

**Code (Sales):** `src/lib/pl-groups.ts` (the list, labels, starter guess from a name, which groups are cost of goods /
running / not a cost; also used by BE1's fixed / per-box defaults), `src/lib/pl.ts` (pure P&L arithmetic from facts),
`src/server/books.ts` (settings, other / repeat expenses, sorting, duplicate check), `src/server/pl.ts` (reads facts,
reusing `business.ts`' sale and expense queries), bill copies through `purchase-files.ts`' storage code; pages
`src/app/books/*`, `src/app/reports/pl/*`; access rows `books_view` / `books_edit` in `access.ts` (owner; support view).

**Tests:** guesses for plant 001-like names; P&L arithmetic on a fixed sample (every group, discount sharing, salary
missing ≠ ₹0, before the start date left out, equipment / EMI below the line); repeat confirmed once per month (database
index too); cash refused; duplicate warning; cancel needs a reason; append-only refusals (UPDATE / DELETE as
`order_app`); owner only (Accounts, Order desk, Store keeper 403; support reads, logged, can't write); tenant isolation +
FORCE RLS guard; CSV.

**Release:** Sales v0.91.0 (migration first). Owner afterwards: set the start date, sort the costs (accept the guesses),
add rent / internet / EMI as repeat expenses, enter April–November electricity bills.

### F2 + F3 in detail (planned together, owner 2026-11-28: "F2 and F3 start together for planning")

**Goal:** the value of the stock on any date (so the P&L's cost of goods = what was **used**, not what was bought) and the
**cost of one box** (the Break-even planner's main input), plus the bank balance at each month end (Balance Sheet in F6,
the planner's cash card, Month close in F7). Built as one release because both are "owner types a little each month".

**What exists:** Floor Stock counts every item each evening (closing + production), with Contents (1 pkt = 25 kg) and
Recipes (what one bottle needs) and a damage allowance; Sales has purchase items with rates on purchase bills, and an
unused `purchase_items.stock_item_id` column (0016, UPDATE granted). Prices never go to Floor Stock (Store keepers must
not see them).

**F2 / F3 decisions (my recommendation first, with why; waiting for the owner's OK):**

| # | Question | Recommended | Why |
|---|---|---|---|
| F2-a | How a purchase item meets a Floor Stock item | **Owner links them on Books → Stock prices** (one Floor Stock item per purchase item; several purchase items may point at one stock item, e.g. two preform vendors), with a suggested match by name | The link is the only way a price can reach a counted item; a suggestion makes it a tap. Kept in Sales, so Floor Stock never sees prices. |
| F2-b | Different units (bought per kg, counted per packet) | **Worked out from Floor Stock's Contents** when the purchase unit is the content measure (kg, g, pcs, L, ml, m): price per packet = rate per kg × 25. Otherwise the owner types "1 counted unit = N bought units" once. | Contents already hold the size of a packet; only odd units need typing. |
| F2-c | Which price | **The latest purchase bill line on or before the date** (rate after its line discount, before GST); the page names the bill ("₹2.12, PB-0046, 12 Nov") | GST is claimed back on GST bills; the latest rate is what the next purchase costs; naming the bill makes it checkable. |
| F2-d | Items with no purchase (opening stock, gifts, items bought in cash) | **Owner types a price, from a date** (kept as history; a new price is a new row) | Rare; the history keeps old values right. |
| F2-e | Finished goods | **Recipe cost per box** (materials × their price, plus the damage allowance, × bottles per box) **+ an optional extra per box** (power, labour) the owner may type | The recipe already exists ("Can make"); the extra lets the owner value boxes closer to their real cost without PlantOps guessing. |
| F2-f | Which count on a date | **The latest count version on or before that date**; the page says which date was used ("count of 31 Oct") | Counts are end of day; a missing day uses the one before, never a guess. |
| F2-g | Items left out | Items with **no price** (returnable jars, dispensers, anything not linked or typed) are **not valued** and listed as "no price" | A returnable jar is not stock for sale; listing them keeps nothing hidden. |
| F2-h | Stock on 1 Apr 2026 (no Floor Stock count then) | **Owner types one opening figure per group** (Raw material, Packing, Consumables, Finished goods), marked "estimate" | Counts started in Oct 2026; a per-group figure is enough for the year's cost of goods. |
| F2-i | P&L months before the first count | Cost of goods = purchases (as F1) and **said**; from the first month with a count at both ends, cost of goods = opening stock + purchases − closing stock | Honest about what PlantOps knows; no invented stock change. |
| F2-j | The lookup | New scope **`stock_quantities`** (Sales → Floor Stock): items (name, section kind, unit, second unit, product link, Contents, damage), recipes, and per date the latest closing + production quantities. Counts only, never money. Reused by the Break-even planner (boxes made per month). | Same pattern as `stock_levels` / `stock_answers`; one scope serves F2, BE1 and Plant answers. |
| F3-a | Bank accounts | **Books → Bank accounts**: name ("SBI current"), last 4 digits, kind (current / savings / overdraft / cash credit), balance on the books' start date | Enough to know each account; no full account number stored. |
| F3-b | Monthly balance | **The statement's closing balance per account per month end** + optional statement PDF / photo (same storage as bill copies); a correction = a new row with a reason (latest wins) | A few minutes a month (D4); corrections keep history. |
| F3-c | Linking expenses to an account | Other expenses and repeat expenses get a **pick from the bank accounts** (instead of the typed name) | So F8 (bank import) and the Balance Sheet can later match money to an account; old typed names stay as text. |
| F3-d | Where it shows | Books → Bank card (each account, last balance, "Oct not typed"), the Break-even cash card, Month close (F7), Balance Sheet (F6) | Every place that needs "money in the bank" reads one number. |
| F3-e | Transactions | **Not in F3**: no statement lines are stored (that is F8, asked first) | Keeps bank data small and the owner's typing to one number a month. |
| F3-f | Notifications | **None** (the "October books: things to enter" bell is F7) | Owner only. |

**Screens** (Sales → Books; mock-up first):
1. **Stock prices:** every Floor Stock item with its price and where it came from (linked purchase item + bill, typed,
   recipe, or "no price"); link / unlink a purchase item (with the units line), type a price from a date, the extra per
   box on finished goods; a filter "No price yet".
2. **Stock value:** on any date, by group (Raw material, Packing, Consumables, Finished goods), each item = quantity ×
   price, with the count date used; CSV. Opening stock (F2-h) typed here once.
3. **Bank accounts:** add / change / switch off; per account the month-end balances (type, attach statement, correct
   with a reason); "missing for Oct" chips.
4. **P&L changes:** cost of goods with opening / closing stock lines from the first month with counts at both ends; the
   "Stock change not counted yet" note goes away for those months.

**Migration `0031_books_f2_f3.sql`** (Sales; draft, shown to the owner before building):
- `purchase_items.stock_factor numeric(14,4)` (counted unit = N bought units, null = worked out from Contents) + UPDATE
- `stock_prices` (tenant, stock_item_id, from_date, price per counted unit or extra per box, kind 'typed' / 'extra',
  reason, by, at; latest per item and date wins; SELECT + INSERT)
- `opening_stock` (tenant, on_date, group, value, note, by, at; latest wins; SELECT + INSERT)
- `bank_accounts` (tenant, name, last4, kind, opening_balance, active; UPDATE on name / kind / active)
- `bank_balances` (tenant, account, month_end, balance, reason for a correction, by, at; latest wins; SELECT + INSERT)
- `bank_balance_files` (like `other_expense_files`)
- `other_expenses.bank_account_id`, `repeat_expenses.bank_account_id` (nullable; UPDATE on the repeat's)

All FORCE RLS, no DELETE. **Floor Stock:** no schema change; one read endpoint `GET /api/plantops/stock-quantities`.
**Platform:** `LOOKUPS` gains `stock_quantities` (types only). No SSO token change, no new service.

**Tests:** units worked out (kg → packet), price from the latest bill on or before a date, typed price history, recipe
cost per box with damage, stock value with the count date used, items without price listed, opening stock, P&L cost of
goods with stock change only where counts exist at both ends; bank balance latest version wins, correction needs a
reason; owner only (D3), support reads logged; Floor Stock answers counts only (no money field); tenant isolation; the
lookup refused without the scope.

**Release:** Floor Stock (endpoint), platform (types), then Sales v0.92.0 (migration first). Owner afterwards: link
purchase items to stock items (accept suggestions), type prices for the rest, opening stock per group for 1 Apr 2026,
add bank accounts and month-end balances from April.

### Release F1 + F2 + F3 together (owner 2026-11-28: "plan deploy F1, F2 and F3 together")

Built: F1 = Sales v0.91.0 (`1ba3562`), F2 + F3 = Sales v0.92.0 + Floor Stock (stock-quantities endpoint) + platform
(`LOOKUPS` gains `stock_quantities`). One release, owner's go-ahead first (rule: never `production` without asking).

**Steps (shared copy):**
1. `./scripts/railway-migrate.sh shared`: applies Sales `0030_books_f1.sql` and `0031_books_f2_f3.sql` (no Floor Stock or
   platform migration). Check: `order_capture.other_expenses`, `bank_accounts` exist; `purchase_items.pl_group` and
   `stock_factor` exist.
2. `git push origin <release commit>:production` (one push; Railway builds every service). Sales copes with Floor Stock
   or the platform not answering yet ("Floor Stock didn't answer"), so the build order doesn't matter.
3. Checks:
   - Floor Stock `GET /api/plantops/stock-quantities` without a ticket → 401 (new build live).
   - Sales `/books`, `/books/stock`, `/books/bank`, `/reports/pl` without a login → 307 to the login.
   - Sales, Floor Stock `/health` 200; platform `/login` 200.
   - No new cron job, no new environment variable, no new service; Sales' volume already exists (v0.82.0).
4. Record in `docs/deployments/shared.md`.

**Owner afterwards, in this order:**
1. Books → start date **1 Apr 2026**.
2. Sort your costs → check the guesses → Save all.
3. Repeat expenses: rent, internet, loan EMI (with "Paid from: Bank" once the account exists).
4. Bank accounts: add each account with its 31 Mar 2026 balance, then each month end Apr–Oct (statement copy optional).
5. Other expenses: electricity bills Apr–Nov (and anything else paid from the bank).
6. Stock prices: accept the suggested links, say "1 bundle = N rolls" where asked, type prices for the rest
   (returnable jars can stay without one), extra per box if wanted.
7. Stock value: the opening stock per group on 1 Apr 2026 (estimate).
8. Reports → Profit & Loss: read "Before you trust this" and fix what it lists.

### F2: stock value
- Floor Stock answers **quantities per item on a date** (latest count version on or before it) and the recipes, through
  a lookup ticket (new scope `stock_quantities`, Sales → Floor Stock; platform `LOOKUPS` change, no Floor Stock schema
  change). Floor Stock never sees prices (Store keepers can't).
- Books → **Stock prices**: each Floor Stock item with its price: "from purchases (₹2.10, PB-0046)" or typed by the
  owner; finished goods = recipe cost per box (+ optional extra cost per box).
- Stock value on any date = quantity × price; P&L uses the counts nearest the period's start and end (says which dates).
- Opening stock on 1 Apr 2026 typed from the CA (no Floor Stock count then).
- Migration: `stock_prices` (history: from date + price).

### F3: bank accounts
- Books → **Bank accounts**: name ("SBI current"), last 4 digits, opening balance on the start date.
- **Monthly balance**: closing balance per account per month end (+ statement file, like purchase bill copies).
- The Balance Sheet uses the balance on the date asked (month end), and says "not typed for Oct" when missing.
- Vendor / customer payments already say "paid from" → later reconciliation (F8).
- Migration: `bank_accounts`, `bank_balances`.

### F4: fixed assets
- Books → **Assets**: name, group, bought on, cost, depreciation rate, opening written-down value for assets bought
  before the start date, linked purchase bill line(s) (Equipment lines from F1 are offered as "add to assets").
- Sold / scrapped on a date with the amount received → profit or loss on sale.
- Depreciation worked out per month (never stored); asset list shows cost, depreciation so far, value now.
- Migration: `fixed_assets`, `asset_disposals`.

### F5: loans, GST paid, income tax
- Books → **Loans**: lender, kind (term / vehicle / overdraft / from family), balance on the start date, interest rate,
  EMI. Each month: EMI paid (interest part typed or worked out from the rate), extra drawn / repaid.
  Balance = opening + drawn − principal repaid; interest → P&L.
- **GST paid** (challan): date, amount, month it is for. Balance Sheet: GST payable = GST on bills − GST on purchases −
  GST paid.
- **Income tax paid** (advance tax, self-assessment): date, amount, year.
- Migration: `loans`, `loan_entries`, `tax_payments`.

### F6: opening balances + Balance Sheet
- Books → **Opening balances** (owner, once): start date and the CA's figures: stock, bank (from F3), assets (from F4),
  loans (from F5), other debtors / creditors / deposits not in PlantOps (e.g. electricity deposit), capital (worked out,
  shown beside the CA's figure).
- Attendance answers **staff advances not yet recovered** on a date (new lookup scope `advances_open`).
- **Balance Sheet** (Reports → Business Overview → Balance Sheet), on any month end:
  - Assets: fixed assets (value now), stock, customers owe, advances to vendors, staff advances, deposits, cash in hand,
    bank
  - Liabilities: vendors owed, customer advances, loans, GST payable
  - Owner's capital: opening + net profit − drawings (cash book owner out + bank drawings) + money brought in
  - **"Does it balance?"** line: a difference is shown in red with the likely causes (missing bank balance, purchase
    paid in cash also typed as a cash-book expense, …), never hidden.
- Migration: `opening_balances`, `owner_drawings` (bank side).

### F7: Month close checklist
- Books → **Month close**: per month, ✓ / missing: stock count on the last day, every bank balance typed, EMIs entered,
  repeat expenses confirmed, salary marked paid, GST paid entered, cash book closed every day. The P&L and Balance Sheet
  show "Month not closed: 2 things missing" with a link.
- Optional bell on the 3rd of each month to the owner: "October books: 3 things to enter".

### F8 (later): bank statement import
- Bank remarks already reads the SBI Excel in the browser. Later: send its lines to Books, match them to payments /
  expenses already in PlantOps, and offer the rest as "Other expense / drawing / loan EMI". Ask before building
  (bank data would then be stored, unlike Bank remarks today).

---

## 4. What the owner types, and how often

| When | What | Time |
|---|---|---|
| **Once** | Opening balances from the owner's figures (no CA balance sheet exists under 44AD, D1); asset list; loans; bank accounts; mark purchase item kinds; check stock prices | ~1–2 hours |
| **Monthly** | Bank closing balance per account; EMIs; electricity, rent, phone (repeat ones = one tap); GST challan | ~10–15 min |
| **When it happens** | Asset bought / sold; income tax paid; owner takes money from the bank | a minute each |
| **Daily** | Nothing new (bills, purchases, cash book, stock count as today) | — |

---

## 5. Approvals needed before building
- Sales migrations from `0030` (new tables + two columns), shown first per phase.
- Platform `LOOKUPS`: Sales → Floor Stock `stock_quantities`, Sales → Attendance `advances_open`.
- No platform schema, no SSO token change. No new service.

## 6. Known limits (said on the pages)
- Before the start date nothing is counted; months with missing entries are marked "not closed".
- Stock value is only as good as the last count (end-of-day count, nearest date shown).
- A purchase paid in cash *and* typed as a cash-book expense counts twice (existing warning, Business Overview).
- Not a tax return: depreciation and income tax follow the CA's figures only if the rates match.

## 7. Compare with the CA
- Each year (and any month): CSV of the P&L and Balance Sheet in the CA's usual order, so the CA can tick them off.

---

## 8. Break-even planner (owner, 2026-11-28)

Asked by the owner 2026-11-28: "Raw material, manpower and the electricity bill are the main cost, then the operational
cost. If I add the unit costing, I want something to tell me how to plan next month's activity so as to break even."

**Priority (owner, 2026-11-28): starts once Morning report Phases 4 and 5 are done** (`docs/MORNING_REPORT_PHASE_PLAN.md`),
during the morning report's two-week trial. Its blockers (section 8.4) are built first, in that order.

Status: **planned; BE-D1…BE-D7 decided 2026-11-28 (8.3); mock-up being updated for BE-D2 / BE-D5, then the owner's
OK.** Nothing built.
Mock-up: https://claude.ai/artifact/PWfxdTfXEBRgoNHLhsxRvn

### 8.1 What it answers
"How many boxes must I sell next month to cover every cost, how far am I from that, and what can I change?"

Break-even is arithmetic, so **rules work it out exactly; no AI is needed**. AI (Morning report Phase 15, if the owner
switches it on) could later write a short plan in words from the same numbers, never replacing them.

- **Fixed costs a month** (paid whatever is made): monthly / fixed staff salary, electricity fixed charge, rent, loan EMI,
  phone, office, repairs.
- **Cost of one box** (goes up with every box): materials from the "Can make" recipe × the latest purchase rate (incl.
  Floor Stock's damage allowance), electricity per box, delivery per box (van diesel ÷ boxes delivered), per-day staff per
  box.
- **What each box leaves** = price − cost of one box, per product.
- **Break-even boxes** = fixed costs ÷ what an average box leaves at last month's product mix; per working day too.
- **Target boxes** = (fixed costs + profit wanted) ÷ what an average box leaves (BE-D9). Quarter: 3 months' fixed costs
  + the quarter's profit goal, split into months by the owner (BE-D12).
- Worked example (mock-up sample): fixed ₹2,45,000; boxes left ₹2,11,642 on 6,900 boxes = ₹30.67 a box; break-even
  7,988 boxes (267 a day); with ₹50,000 profit wanted, target 9,618 (321 a day); November result −₹33,358.

### 8.2 The page (Sales → Reports → Business Overview → Break-even planner; owner only, support reads, logged)
Top to bottom, as in the mock-up:
1. **Headline:** boxes needed next month (and a day), last month sold, gap, extra a day; last month's result (₹ short or
   over).
   Under it the **target with your profit** (BE-D9). Above it a line with the quarter so far (BE-D12). Tabs at the top:
   **Month plan | Quarter plan** (BE-D12: this quarter's months with target / sold / result and the catch-up; plan next
   quarter with the profit goal and the split per month).
1b. **Last 3 months** (BE-D10).
2. **Before you trust this:** what is missing (electricity bill not entered, materials without a price, last stock count
   date, which salary month was used), each linking to where it is entered. Same idea as F7's Month close.
3. **Fixed costs a month:** each line with its source tag (Attendance, Other expenses, Loans, Cash book, Purchases).
4. **What each box leaves:** per product price, cost, leaves, last month sold; "How ₹58 is worked out" opens the cost lines
   (materials with the purchase bill they came from, electricity, delivery, per-day staff).
4b. **Which product to push** (BE-D11): ranked by ₹ left per box, with stock room and shops.
5. **Ways to close the gap** (worked out, in ₹ for the month): sell a better-leaving product instead of a weaker one;
   ₹2 more on a product; call the shops that are late to reorder (from "Buying & paying"); material prices that went up
   (with the purchase bill). A line says how much of the gap they close together.
6. **Try a plan:** profit wanted; **per product boxes expected + price change** (BE-D13); for all items material prices %
   and fixed-cost change; break-even, target, next month's result and "+N boxes of <best product> to reach the target"
   recalculated in the browser; saved with the note (6b, BE-D7).
6b. **Your notes for <month>** (owner, 2026-11-28): a text box (≤ 1,000 characters) for what the numbers can't know:
   festivals, a van in repair, an agreed price, a big order coming. **Save <month> plan** stores the note together with the
   slider values. The note is shown at the top of the page all month and in a month-end line ("You planned 9,040 boxes;
   you sold 8,310"); earlier months' notes and results are listed. The rules don't read the sentences (the page says to
   set the matching slider); if AI is switched on later (Morning report Phase 15), it reads the note with the numbers.
   Owner only; support reads (logged); never copied.
7. **Cash is not profit:** customers owe over 30 days, salary due on the 1st, vendors due this month, cash in hand, bank
   balance (F3). Collecting dues doesn't change break-even but decides whether salary is paid on time.

Plant answers later gets a card from it ("Am I on the way to break even this month?") using the same facts.

### 8.3 Decisions for the owner (my recommendation first)

| # | Question | Recommended | Why |
|---|---|---|---|
| BE-D1 | Which costs are fixed and which go up per box? | **Set once per expense group, with a starting guess:** salary of monthly / fixed staff, rent, EMI, phone, office = fixed; materials, diesel, per-day staff = per box; electricity = both (BE-D2). Owner can change a group. | Most plants split them the same way; the owner only corrects the odd one. |
| BE-D2 | Electricity per box | **Month's bill − the fixed (demand) charge typed once, ÷ boxes made that month** (Floor Stock's production) | Uses the bill and counts that exist; no meter readings to type. |
| BE-D3 | Break-even with the full EMI or only its interest? | **Full EMI ("cash break-even")**, with a small line for profit break-even (interest + depreciation, from F4 / F5 when built) | The owner's question is "can I pay everything next month"; the principal is real money going out. |
| BE-D4 | Which month's mix and prices | **Last full month's product mix and selling prices** (bill values ÷ boxes), **latest purchase rate** for materials | Simple and close to next month; the sliders cover changes. |
| BE-D5 | Working days | **26 a month by default**, owner changes it on the page settings | Used only for "a day" figures. |
| BE-D6 | Per-day staff | **Counted per box** (their pay last month ÷ boxes made); monthly and fixed staff are fixed | Per-day staff come when there's work, so they move with production. |
| BE-D7 | Save plans? | **Yes, decided by the owner's notes box (2026-11-28):** one saved plan per month = the owner's note + the slider values, a new version on each save (old ones kept); month end compares planned with sold | The note is only useful if it is kept with the plan it explains. |

**Owner's answers (2026-11-28), with why** (so the reason can be read later):

| # | Decided | Why |
|---|---|---|
| BE-D1 | **As recommended:** PlantOps sets a starting guess per expense group (monthly / fixed staff salary, rent, EMI, phone, office = fixed; materials, diesel, per-day staff, **electricity** = per box, see BE-D2); the owner changes any group once in the planner settings. | Most plants split costs the same way, so the owner only corrects the odd group instead of setting every one. Kept changeable because a plant's own case (e.g. a rented van paid per trip) can differ. |
| BE-D2 | **Changed from the recommendation: whole electricity bill ÷ boxes made that month** (Floor Stock production). No fixed / demand charge is typed and electricity has no fixed part. | The owner chose the simpler rule: nothing extra to type, one number from the bill. Effect to know: in a month with low production the electricity per box looks higher (the fixed charge is spread over fewer boxes), and break-even boxes come out a little lower than with a split. Owner's own reason: _to add if the owner gives one_. |
| BE-D3 | **As recommended:** headline uses the **full EMI** (cash break-even), plus a small profit break-even line (interest + depreciation) once F4 / F5 exist. | The owner's question is "can I pay everything going out next month", and the principal repaid is real money leaving the business. The profit line keeps the accountant's view available without making it the headline. |
| BE-D4 | **As recommended:** last full month's product mix and selling prices (bill values ÷ boxes per product); materials at the latest purchase rate. | Simple and close to next month; what customers actually paid is truer than the Rates list; the sliders cover changes the owner expects. |
| BE-D5 | **Changed from the recommendation: 30 working days** (every day). Used only for the "a day" figures. | The plant runs every day, so per-day targets are the month ÷ 30. Owner's own reason: _to add if the owner gives one_. |
| BE-D6 | **As recommended:** per-day staff counted **per box** (their pay last month ÷ boxes made); monthly and fixed staff are fixed. | Per-day staff come when there is work, so their cost moves with production. Needs Attendance's salary totals split by pay type (asked before building, 8.4 item 4). |

Mock-up: the owner asked for it to be updated with BE-D2 and BE-D5 first, then checked again (2026-11-28).

**Added by the owner later the same day (2026-11-28), with why:**

| # | Decided | Why |
|---|---|---|
| BE-D8 | **Reference month = the last full calendar month** (plan December from 1–30 Nov). Exceptions: material rates = latest purchase bill; salary = last month marked paid (the page says which). | Closest finished month to the one being planned. Materials use the newest bill because that is what the next purchase will cost; salary is paid on the 1st, so the planned-from month may not be marked paid yet. |
| BE-D9 | **"Profit I want this month"** box: target = (fixed costs + profit wanted) ÷ what an average box leaves, shown beside break-even. Saved with the month's plan. | Owner (2026-11-28): break-even is "just achieving target for the month". Break-even is only the no-loss floor; the owner needs the number that actually gives a profit. |
| BE-D10 | **"Last 3 months" row**: break-even, sold, % reached and result for each of the last three months, each worked out from that month's own figures. | One odd month can mislead; three months show whether costs or sales are moving the wrong way, without changing the monthly calculation. |
| BE-D11 | **"Which product to push"** card: products ranked by what one box leaves (₹ per box), each tagged Push / Keep / Keep steady / Short of stock, with "100 more boxes = +₹…", how many more boxes the stock allows ("Can make") and how many shops buy it / are late (Buying & paying). Share of price left (%) shown as extra information. **OK'd by the owner 2026-11-28.** | Owner (2026-11-28): "which item I should push for". Break-even counts boxes, so ₹ per box decides which product closes the gap fastest; stock and shops show whether pushing it is actually possible. |
| BE-D12 | **Two plans: Quarter plan + Month plan** (tabs). Quarters are the financial year's (Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar). The owner sets the quarter's profit goal and splits it across its 3 months (any split; the page warns when the split doesn't add up). Each month's target starts from its share. A month that falls short moves its gap to the months left in the quarter; when that catch-up needs more than 30 % over the last month's sales, the page says "out of reach" and shows two realistic aims instead (break even; reach the month's own target). Next quarter's plan uses the last full quarter's mix and prices (a draft until that quarter closes). Month plan shows a line with the quarter so far. **Split rule and 30 % limit OK'd by the owner 2026-11-28.** | Owner (2026-11-28): "two plans, quarterly + monthly, so it helps plan correctly". Water sales are seasonal (summer high, monsoon low), so one month alone is a short view; the quarter goal lets a strong month cover a weak one, and the month plan stays the thing staff act on. The owner splits the profit because PlantOps has under a year of history (from Feb 2026); a split from last year's same months can be offered from Apr 2027. The "out of reach" limit stops the page showing an impossible target. |
| BE-D13 | **"Try a plan" item by item**: per product, the boxes expected and a price change (starting from last month's boxes and prices); materials % and fixed-cost change stay for all items. Each product shows its price, what a box leaves, ₹ in all and boxes a day; the page says how many more boxes of the best-leaving product would reach the target. The saved month plan keeps the boxes and price per product. Replaces the earlier "price change on every box" and "extra boxes a day" sliders. | Owner (2026-11-28): "need item-wise expectation here, not only boxes". Products leave very different amounts (₹19–39 a box), so one total hides whether the plan works; staff and production act per product. |
| BE-D14 | **Target for the quarter, planned month by month** (confirms BE-D12). | Owner (2026-11-28): "target should be for three months, but we plan monthly". The quarter evens out seasons; the month is what can be acted on. |
| BE-D15 | **Progress during the month**, per product: plan, "should be by today" (plan ÷ days in the month × days gone), sold, ahead / behind, and the boxes a day needed for the days left vs the pace so far. Also one line in the 8:30 morning report. | Owner's pick (2026-11-28) of my suggestion 1: at month end it is too late to fix; on the 10th it can still be fixed, and the product line shows where the gap is. |
| BE-D16 | **"Can you make it?" check** on the item plan: each product against the stock limit from Floor Stock's "Can make" (reuse the `stock_answers` lookup), and all boxes a day against a **line limit** (boxes a day, typed once in the planner settings). A plan over a limit is shown in red with what to do (buy materials, add a shift, move boxes to next month); never refused. | Owner's pick of suggestion 2: a plan the machine or the stock can't make is not a plan; the line limit is the one number PlantOps doesn't know. |
| BE-D17 | **Collection target** on the "Cash is not profit" card: suggested = salary on the 1st + vendors due + EMI − cash in hand (owner can change it), collected so far vs "should be by today", link to Accounts desk → Customer dues. Saved with the month's plan. | Owner's pick of suggestion 3 ("with the cash card"): sales on credit are not cash; a month can break even on bills and still miss salary. |
| BE-D18 | **Later: split the plan by salesperson / route.** In `docs/TODO.md` "Later" with a reminder for the owner. | Owner (2026-11-28): "ensure that you remind me of 4 later". Only worth it once the plan itself works for a month or two. |

### 8.4 Dependency blockers (build order)

| Order | Blocker | Why the planner needs it | Where |
|---|---|---|---|
| 0 | **Morning report Phases 4 and 5 done** | Owner's order (2026-11-28) | `docs/MORNING_REPORT_PHASE_PLAN.md` |
| 1 | **Financials decisions D1–D8** (section 2): **all decided 2026-11-28** (D1 decided 2026-11-28: 1 Apr 2026) | F1 / F2 can't start without them | This plan |
| 2 | **F1**: purchase item kind, expense type → P&L group, **Other expenses** (electricity, rent, phone, EMI as a repeat monthly expense until F5) | Electricity, rent and EMI are not in PlantOps today; materials must be told apart from equipment | Section 3, F1 |
| 3 | **F2, the price part only**: purchase item ↔ Floor Stock item link, stock prices, recipe cost per box (D5); the `stock_quantities` lookup (production per month) | Cost of one box; boxes made for electricity per box | Section 3, F2 (stock value on the Balance Sheet can follow later) |
| 4 | **Salary by staff type** from Attendance: monthly / fixed vs per-day totals for a paid month | Fixed vs per-box salary (BE-D6). Today's `salary_totals` scope gives one total; needs the split (Attendance answer change, **ask**) | Attendance `GET /api/plantops/salary-totals` |
| 5 | **BE1: the planner page** (8.2) + the fixed / per-box setting (BE-D1, BE-D2) | — | Sales |
| later | F5 loans (EMI split into interest / principal for the profit line), F3 bank balance on the cash card, Plant answers card, AI wording (Morning report Phase 15) | Nice to have; the page says "not typed" until then | — |

Not blockers: selling prices and boxes sold (Sales bills), recipes ("Can make"), van diesel (cash book), dues and late
shops (Receivables, Buying & paying) all exist.

### 8.4b Build phases for the planner (owner asked for a phase-wise plan, 2026-11-28)

Each phase: (mock-up already made) → owner OK → build → tests → release, like every module phase. Order 0–4 of 8.4
(Morning report done, D1–D8 decided, **F1**, **F2 price part**, **Attendance salary split**) come first.

| Phase | What | Needs | Why this order |
|---|---|---|---|
| **BE1** | **Month plan page**: headline (break-even + target with profit), Before you trust this, Fixed costs, What each box leaves (+ how worked out), Last 3 months, Which product to push, Ways to close the gap, **Try a plan item by item**, notes + Save month plan; planner settings (expense group fixed / per box, working days 30). Migration: settings table + `breakeven_plans` (with per-product boxes / prices, profit wanted). | F1, F2 price part, salary split | The core answer ("how many boxes, of what, at what price"); everything else reads the saved month plan. |
| **BE2** | **Progress during the month** (BE-D15) on the page + one line in the 8:30 morning report. No migration (reads the saved plan and the month's bills). | BE1 | Most useful addition once a plan exists; cheap, no new data. |
| **BE3** | **"Can you make it?"** (BE-D16): stock limit via the existing `stock_answers` lookup, line limit in the settings (one column, same migration family). | BE1 | Stops impossible plans before they are saved. |
| **BE4** | **Quarter plan** tab (BE-D12 / D14): quarter goal + split per month, catch-up and "out of reach", quarter line on the month plan. Migration: `breakeven_quarter_plans`. | BE1 (+ BE2 for sold so far) | Needs month plans to add up; worth more once a few months exist. |
| **BE5** | **Collection target** on the cash card (BE-D17): suggested amount, collected so far vs should be, link to Customer dues; bank balance once F3 exists. Saved with the month plan (column on `breakeven_plans`). | BE1 | Cash side; independent of the sales arithmetic. |
| later | Split by salesperson / route (BE-D18, TODO "Later"); profit break-even line once F4 / F5 exist (BE-D3); Plant answers card; AI wording. | — | — |

Releases: BE1 alone; BE2 + BE3 together (small); BE4; BE5. Each migration shown to the owner first (next free Sales
number at the time; `0030` is F1's if F1 goes first).

### 8.5 Approvals needed (asked before building)
- Sales migration for the planner settings: expense group → fixed / per box, working days (default 30, BE-D5; no
  electricity fixed charge since BE-D2) (one
  small table, FORCE RLS, SELECT + INSERT, history by date), and **`breakeven_plans`** (plant, month, owner's note ≤ 1,000
  characters, slider values, **profit wanted**, saved by / at; a new row per save, FORCE RLS, SELECT + INSERT only), and
  **`breakeven_quarter_plans`** (plant, quarter, profit goal, profit share per month, saved by / at; a new row per save,
  same rules). Shown first.
- Attendance's salary-totals answer gains the per staff type split (no Attendance schema change expected).
- No platform schema, no SSO token change, no new service.

### 8.6 Tests
- The arithmetic with the mock-up's sample (fixed ₹2,60,000, four products, 6,900 boxes → 8,002 boxes, −₹35,800).
- Target with profit wanted (₹50,000 → 9,618); quarter target and split (sum check); a short month's gap moving to the
  months left; "out of reach" above 30 % over last month's sales; push ranking order.
- Missing data is listed, never treated as ₹0 (no electricity bill, material without a price, no salary month).
- Levers add up to what the page says; sliders match the server's numbers at zero.
- Owner only; Accounts, Order desk and others refused; support read-only and logged; tenant isolation.
