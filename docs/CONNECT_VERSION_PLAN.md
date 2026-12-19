# Bluemins Connect (customer app): phase-wise plan

Status: **plan, 2026-12-18, from the owner's details** (three kinds of users; Standard / Elite). Points not stated by the
owner are filled with my recommendation and marked *(rec.)*: the owner changes any of them by saying so. Every database
change is still **shown to the owner before it runs**; every new kind of data the app collects also changes Play's
**Data safety** form before that release.

This plan replaces the "after the pilot" part of `docs/CUSTOMER_APP_PHASE_PLAN.md` ("Later: content", "Later:
support"). That file stays the record of Phases 0–7 and decisions D1–D10; background: `docs/CUSTOMER_APP_PLAN.md`.
Phases here are named **C1–C9** so they don't clash with those Phases 0–7.

**Names:** shops see "Bluemins Connect". The code keeps **Drop** (`apps/drop`, package `life.bluemins.drop`,
`/api/app/v1/*` in Sales, `drop_*` tables); Play and Firebase never allow a package change.

## 0. Current status (updated 2026-12-18, end of session)

| Phase | Step | Status |
|---|---|---|
| Plan | This plan (C0–C9), owner's decisions: Elite exception to 18.3 ✅, codes on the "I'm new" path ✅, **no points for Elite** ✅ | done 2026-12-18 |
| C0 | 1. Home page "Bluemins Connect app" line (was "The Drop app") | **done** (`bluemins.github.io` `e34b25e`) |
| C0 | 2. `bluemins.life/connect.html` (what it does today, 4 real screens, how to start, privacy, help); linked from the home page: **App** in the top menu, a **Bluemins Connect app** button in For shops | **done** (`d6b4d70`, `872c847`); **Get it on Google Play** button on `connect.html` and a Play link on the home page (`1547d8e`) |
| C0 | 6. Sales staff screens say "Bluemins Connect" (from `DROP_APPS`, default "<brand> Connect"); shared texts say "customer app" | **live v0.111.1** (`cf73043`) |
| C0 | 3 privacy page, 4 Play listing, 5 bot line, 7 bill footer, 8 poster, 9 profiles | later, with their phases |
| C1 | Points start date **1 Jan 2027** (Sales → Customers → Bluemins Connect points settings) | **done by the owner** 2026-12-18 |
| C1 | **Publish** Production 0.4.1 | **done** (owner, 2026-12-18; Play page public, India) |
| C1 | Polls written, 10–20 pilot shops switched on and installed from Play, real-order push check | **next (owner)** |
| C2 | Staff rename (done above); update prompt, one-tap code, "Send app link", HANDBOOK | after 2–3 weeks of pilot |
| C3 | Elite: mock-up https://claude.ai/artifact/UNeh2Tm9B8rWBhWU7ReAH3 (Home, Deliveries, Payments, Statement, payment push, Polls without points, Sales Standard / Elite card + confirm, Connect shops filter) | mock-up **OK'd by the owner** 2026-12-18 ("keep the due in the push") |
| C3 | **Sales side** (v0.112.0): migration `0037_elite.sql`, Standard / Elite on the Connect card, Connect shops tag + filter, no points while Elite, Elite API (deliveries, payments, statement, Home tiles), payment push with the due | **live** 2026-12-18 (`fed1ea0`, migration `0037` applied) |
| C3 | **App 0.6.0** (versionCode 7): Elite tabs Home / Deliveries / Payments / Polls, Statement with Share as PDF (made on the phone, "Rs." in the PDF), points left from before reached from Home; Standard unchanged. No new Android permissions | **built** 2026-12-18, signed bundle `~/projects/android-tools/releases/bluemins-connect-0.6.0-code7.aab`; app tests 22 |
| C3 | Privacy page (Elite amounts + payment push) | **live** 2026-12-18 (`bluemins.github.io` `839d336`) |
| C3 | Release: privacy page live ✅ → internal testing ✅ → owner's phone test with one Elite shop ✅ ("all ok") → Production ✅ | **live** 2026-12-18 (0.6.0, code 7, owner) |
| 0.7 | Mock-up https://claude.ai/artifact/WEtFYpwkNzgmF3s8tz7hUF | **OK'd by the owner** 2026-12-18 ("all three as recommended") |
| 0.7 | **Sales side** (v0.113.0): migration `0038_app_orders.sql` (`orders.from_app`, `wanted_date`, `wanted_half`), `GET /api/app/v1/order-form`, `POST /api/app/v1/orders`, `GET /api/app/v1/certificates` (Elite), "Connect" tag + "Wanted …" on the Pending list, order page, WhatsApp copy, CSV | **live** 2026-12-18 (`d625352`, with 0.8 + 0.9) |
| 0.7 | **App 0.7.0** (versionCode 8): Home Order again / New order, Order screen (boxes only, day + half, note), Order sent, "already on the way" with Call / WhatsApp; Elite tabs Home / Deliveries / **Ledger** / **Certificates** / Polls | **built** 2026-12-18; app tests 32 |
| 0.8 + 0.9 | Mock-up https://claude.ai/artifact/TbCyDxMN2PwiW8GuoTLr6R (owner's answers 2026-12-18; built with my defaults while the owner was away; the separate sign-up screen dropped by the owner the same day, see below) | built from it |
| 0.8 + 0.9 | **Sales side** (v0.114.0): migration `0039_returns_schemes_signups.sql` (**to show the owner**), schemes (Rates → Schemes, free boxes on Standard app orders), damaged boxes (Elite: `POST /api/app/v1/returns` + photos; Sales → Damaged boxes: Replace free / Turn down), new shops (a number that is no customer gets the same code and is a customer at once; `GET/POST /api/app/v1/profile`; Mark delivered waits for "Accepted after call") | **live** 2026-12-18 (`d625352`; migrations 0038 + 0039 applied) |
| 0.8 + 0.9 | **App 0.9.0** (versionCode 9, carries 0.7 too): scheme card on Home + free count on the order screen, new-shop welcome + Shop profile, Elite "Report damaged boxes" with photos and its status on Deliveries | **built** 2026-12-18, signed bundle made; app tests 38; owner uploads to internal testing |
| C4–C9 | New customers, content, help, Odia, 20 L (ordering brought forward to 0.7; new shops brought forward to 0.9) | not started |

**Where it stands, end of 2026-12-18 (handover for the next session):**
- **Sales side live** (v0.114.0, `d625352`): migrations `0038` + `0039` applied (only those), every service healthy.
- **`DROP_APPS` on `order-capture`** (set by the owner, checked: `/health` no warnings):
  `{"drop": {"tenant_id": "950ea907-0a74-48f6-aaaa-5308424049b4", "brand": "Bluemins", "documents_url": "https://docs.bluemins.life"}}`.
  The entry is called `drop` (the app's name in Sales), not `bluemins`.
- **Play Data safety updated** (owner): Photos = collected, not shared, not ephemeral, optional, App functionality only.
- **App 0.9.0** (versionCode 9) signed bundle uploaded; **internal testing rolled out**; **Production sent for review
  with Managed publishing on**, so nothing goes live until the owner presses **Publish** on Publishing overview.
- **Tested on the phone so far:** Elite Certificates tab lists the public documents. The owner promoted to Production
  before testing the rest (said so); with Managed publishing that is safe.
- **Scheme set up live:** Bluemins 1L Water Bottle, every 12 boxes 1 free, for Retail shop, 18 Dec 2026 to 15 Jan 2027.

**Decided 2026-12-19 (owner): the app is ON by default for every active customer** (v0.114.1), existing ones included; it
was off until switched on one by one. The owner switches off whoever shouldn't have it; a saved "off" stays off. Effect:
the pilot is no longer limited by the switch (any customer who installs the app can log in with their own number), and
Connect shops lists all active customers.

**2026-12-19: orders from the app were refused (B-27).** Don't publish 0.9.0: replace it with **0.9.1** (versionCode 10,
`~/projects/android-tools/releases/bluemins-connect-0.9.1-code10.aab`; order buttons first on Home). Sales v0.114.2 is
**live** (2026-12-19, `1040e99`) and makes both versions work. Weekly polls (v0.115.0, migration `0040`) are live too, off
until the owner switches them on (Customers → Connect polls → Weekly polls).

**Next session:**
0. **Done 2026-12-19 (owner):** 0.9.1 on internal testing (10:59), a test order from the phone went through (B-27 closed).
   **0.9.1 sent for Production review** the same day in place of 0.9.0 (Managed publishing on). **Published the same day** (the public Play
   page shows 0.9.1) and `DROP_APPS` updated by the owner for `new_shops` (Sales `/health` no warnings; the value itself
   can't be seen from outside). Next: the owner tests a number that is no customer (step 3).
1. Finish the phone tests on 0.9.1 (internal testing copy = the Production build):
   - Elite: Ledger; Report damaged boxes with a photo → Sales → Damaged boxes → Replace with boxes.
   - Standard: Home asks the kind of business (only if Sales has no business type and a scheme runs on its products)
     → Retail shop → scheme card; order 24 → "+ 2 free"; Sales → Pending shows 24 + 2 free, Connect tag, wanted day.
   - Order again + wanted day / morning-afternoon.
2. If all fine and Google approved: **Publish** on Publishing overview. If something is wrong: fix → 0.9.1
   (versionCode 10) → upload again; remove the 0.9.0 Production change from review if still there.
3. After 0.9.0 is in Production: set `DROP_APPS` to
   `{"drop": {"tenant_id": "950ea907-0a74-48f6-aaaa-5308424049b4", "brand": "Bluemins", "documents_url": "https://docs.bluemins.life", "new_shops": true}}`
   and test a number that is no customer (welcome card, Shop profile, order, "New shop: call first", Accepted after call).
   Not before: on the old app a new number would become a customer with no Shop profile screen.
4. Next time, use a **staged rollout** (e.g. 20 %) at the Production step.

## 1. Where it stands (2026-12-18)

**Live:** Sales has the Drop switch, brands and extra phones per customer, WhatsApp-code login, Home (current order, due
per brand, box totals), points, free-box requests, polls, push (order received / delivered, new poll, free box, points
ending), Play review login. App **0.4.1** (versionCode 6): Login, Home, Points, Polls, push. Play: closed + internal
testing live; **Production 0.4.1 approved, "Ready to publish"**, India only.

**Not done yet:** Publish; pilot shops; points start date (points are off until set); first polls; "Order received" push
tried on a real order; staff screens still say "Drop"; one-tap code template; load test; uptime monitor; HANDBOOK.

**Built since, which makes these phases cheaper:** Sales file storage (v0.82.0: photos / posters need no new storage);
Document Store public documents list (v0.111.0: the app's Quality section reads it, no share key or new tick); WhatsApp
Leads screen (v0.106.0: new-customer enquiries land there); `saveOrder` used by the bot (app ordering reuses it); 20 L
customers with month bills in Sales (v0.64.0 / v0.68.0).

## 2. Three kinds of users (owner, 2026-12-18)

| Kind | Who | How they get in | What they see |
|---|---|---|---|
| **New customer** | Hotel, restaurant, banquet hall, catering, retail shop, institutional canteen owners not yet buying | "I'm new to Bluemins" on the login screen, no staff switch | Products, Quality, Contact; **"I want to buy"** → a lead in Sales (C4) |
| **Existing: Standard** | Has ordered from Bluemins; the owner ticks them on the customer's Overview (the existing Connect switch) | Phone + WhatsApp code | Today's app: current order (no amounts), due, box totals, **loyalty points**, polls |
| **Existing: Elite** | Important customers the owner marks **Elite** on the same card | Phone + WhatsApp code | Current order, due, box totals, polls + **every delivery and every payment** with amounts, statement; **no loyalty points** (C3) |

What changes against earlier decisions (recorded with the reason):
- ✅ **Elite is an exception to 18.3** (confirmed by the owner 2026-12-18) ("current order only, no history, no amounts", 2026-11-07, because a shop could show
  its prices to competitors). *Why (owner, 2026-12-18):* important customers want each transaction in hand; the owner
  accepts the risk for the few they mark Elite. Standard keeps 18.3 unchanged.
- ✅ (agreed by the owner 2026-12-18) **The "I'm new" path sends a code to numbers that are not customers** (D2 said codes go only to switched-on shops).
  The normal login still gives every number the same answer; the new path is separate and limited. *Why:* new customers
  must be able to enquire; checking the phone stops fake leads.
- **Business type** (the "customer type" field waiting since 2026-10-24) comes in with new customers and can be set on
  existing ones.

## 3. Phases at a glance

| Phase | Name | App | Database change (shown first) | Starts |
|---|---|---|---|---|
| **C0** | Public name "Bluemins Connect" everywhere (website, Play, privacy, WhatsApp, print) | — | none | **now**, before Publish; then a line in every phase |
| **C1** | Launch + pilot | 0.4.1 (built) | none | **now** |
| **C2** | Pilot fixes | 0.5 | none | 2–3 weeks into the pilot |
| **C3** | Elite customers | 0.6 | Sales: `tier` on `app_access_changes` | with or right after C2 |
| **C4** | New customers + business type | 1.0 | Sales: business type on customers; app enquiries | after the pilot review |
| **C5** | Products, Quality, News | 1.0 (same release as C4) | Sales: `app_content`, `app_files` | built before C4 is released |
| **C6** | Help (issues, suggestions, replies) | 1.1 | Complaint Box `0002_drop` | 1.0 + about a month |
| **C7** | Odia screens | 1.2 | Sales: `lang` on `app_devices` | with C6 or earlier if shops struggle |
| **C8** | Order from the app (+ share kit) | 2.0 | maybe an `orders.source` value | after 1.x is used weekly |
| **C9** | 20 L customers | 3.0 | yes (own design) | when the owner sets the PurePani end date |
| Later | Find Bluemins near you, UPI, iPhone, cross-sell offers, rewards beyond own boxes | — | — | not planned |

Order *(rec.)*: Elite (C3) before new customers (C4) because it is small (the ledger exists, one column); new customers
need product and quality content first (C5), so C4 + C5 ship together as 1.0.

## 4. The phases

### Owner's new list (2026-12-18), with the owner's priorities: PROPOSED releases, waiting for the owner's OK
The owner's list after 0.6.0 went live, **high priority** marked by the owner. Each release: mock-up first, migration
shown first.

| Release | What | Who | Owner's priority | Old phase | Database change |
|---|---|---|---|---|---|
| **0.7** | Tab "Payments" → **"Ledger"** | Elite | high | C3 follow-up | none |
| 0.7 | **Certificates** tab (Document Store's "Show on public website" documents, PDF in the app) | Elite only (owner) | high | C5 Quality brought forward | none |
| 0.7 | **Order from the app**: Order again / New order through `saveOrder`, one pending order per customer, tag "Connect"; no prices for Standard | Elite + Standard | high | C8 brought forward | small (see next row) |
| 0.7 | **Delivery schedule request** on the order: wanted day (+ morning / afternoon), shown to staff on the order and the Pending list | Elite + Standard (owner) | high | new | Sales: column on orders |
| **0.8** | **Damaged boxes return request**: product, boxes, photos, from a delivery → staff see it on the customer and the next order, replace with free boxes or turn down with a reason | Elite | high | new (was planned inside C6) | Sales: request table + photos (Sales storage exists) |
| 0.8 | **Active scheme** card (e.g. "1L: 2 free on 24, till 31 Jan"), set by the owner per brand with an end date; shown on Home and the order screen | Standard | high | C5 (part) | Sales: schemes table |
| **0.9** | **New shops get the Standard app** | new shops (full Standard at once; first order accepted by staff) | high | C4 changed | Sales: sign-up / first-order hold (decided when building) |
| later | Complaint from the app | Elite + Standard | normal | C6 | Complaint Box `0002` |
| later | GST invoice PDF on an Elite delivery (PlantOps tax invoices from 8 Dec 2026 only) | Elite | normal | C3 follow-up | none |
| later | Free boxes shown more clearly (today: FREE tag per delivery line) | Elite | normal | C3 follow-up | none |
| later | Shop name, photos, location from the shop, staff approve before Sales changes | Standard | normal | new | Sales: change-request table |

*Why this order:* the owner's high-priority items first; within them, what needs no database change first (0.7), then
the two that need small Sales tables (0.8), then new shops, which first needs the open question settled. Damaged-box
returns are kept in Sales (not Complaint Box) so they can come before the general complaint feature and be replaced on
the next order.

**0.7 mock-up** (2026-12-18, **OK'd by the owner**: "mock-up ok, all three as recommended, go ahead"): https://claude.ai/artifact/WEtFYpwkNzgmF3s8tz7hUF (Home with Order again / + New order, order screen with wanted day + morning / afternoon / any time, order sent + "already pending", Elite Ledger, Elite Certificates, Sales Pending row + order page).
- ✅ **4 pm cut-off for tomorrow** (my recommendation): after 16:00 India time the first day offered is the day after
  tomorrow. *Why:* the van is loaded the evening before; a late order for tomorrow can't be planned. Set per plant in
  `DROP_APPS` (`"order_cutoff": "16:00"`, default 16:00), not a screen, so it needs no new table.
- ✅ **Sunday left out** of the six days offered (my recommendation): no deliveries on Sunday. Per plant
  `"no_delivery_days": [0]` (0 = Sunday), default Sunday.
- ✅ **The usual new-order alert** (my recommendation): bell + push "New order O-0412 (Connect): ₹…" to the owners and
  the people ticked for Sales alerts, with "Wants it Sat 19 Dec, morning." added. *Why:* the same people already act on
  new orders; no new kind or setting.
- *Made while building:* an app order is saved through the staff form's own save (`saveOrder`), at the customer's last
  rate (else the Rates default), "entered by" the app's name; the same request key twice = the same order; 10 app
  orders an hour per shop at most; one pending order per shop (a second gets "You already have O-… on the way. Call or
  WhatsApp us."); the order screen shows products and boxes only, never a rate or amount, for Elite too; Certificates
  are read from Document Store's public list through Sales (Elite checked on the server, 10-minute cache).

**0.8 + 0.9** (owner 2026-12-18: "let's do 0.8 and 0.9 together. We will deploy all together, app and backend"):
- ✅ **Damaged boxes: one tap adds free boxes** (my recommendation). Staff press Replace (the boxes can be lowered) and
  the boxes go free onto the shop's pending order at once (a new version), else onto its next order of any kind (staff,
  bot or app). *Why:* nobody has to remember it; the order is the record. Turn down needs a reason the shop sees.
- ✅ **Schemes add the free boxes automatically** (overrules my recommendation "show only, staff add them"). *Effect:*
  a running scheme ("every 12 boxes, 1 free") adds free lines when the app order is saved, per product, per full step
  (24 → 2); staff orders and the bot don't get them (only orders from the app); the owner sets them on Rates → Schemes.
- ✅ **Schemes for Standard and new shops** (my recommendation); Elite never (their prices are agreed by hand).
- ✅ **A scheme is per customer type** (owner, 2026-12-18: "will differ as per customer type… shown to the shop only
  if he/she has filled the customer type… asked on the home page itself"; "the owner gets a page where he will update
  the scheme as per the customer type, applicable to all the users of that category"). *Effect:* Rates → Schemes ticks
  one or more types (Hotel, Restaurant, Banquet hall, Catering, Retail shop, Canteen, Other) and shows a "By customer
  type" list with the customers of each type; one scheme per product and type at a time; a Standard shop sees a scheme
  and gets its free boxes only when Sales' customer type is that type. A shop with no type gets nothing and Home asks
  "What kind of business are you?" with one tap, only while some scheme is running on its products. Migration 0039
  gains one column (`schemes.customer_types`), not applied yet.
- ✅ **Once Sales holds a shop's type, the app can't change it** (my choice, owner away). *Why:* the type decides the
  scheme, so a shop could otherwise switch to whichever type has the best offer; staff change it on the customer's
  page. The Shop profile fills an empty type; a new shop's profile sets it until staff have called.
- ✅ **New shop = a customer at once, first order held** (my recommendation): its orders are saved like any order but
  Mark delivered is refused until staff press "Accepted after call"; "Not a real shop" switches it off, logs it out
  and cancels its pending orders with the reason.
- ✅ **One login screen; the server works out new or existing** (owner, 2026-12-18, after the mock-up: "instead of this
  screen, can do the check internally"). *Effect:* no "I'm new" button; when the plant has new shops on, a number that
  is no customer gets the same WhatsApp code (the answer to "send code" is still the same for every number).
- ✅ **Onboarding simplified: details go into the Shop profile** (owner, 2026-12-18: "we can do this as part of the shop
  profile"; "our customer onboarding will be simplified"). *Effect:* after the code a new number is straight in as
  "New shop 98765 43210", place "Not given yet"; the app opens "Your shop profile" (business kind, name, your name,
  place, landmark) with **Later**; Home asks again and has a Shop profile link for every shop. Every save is kept
  (`app_profiles`); until staff have called, a save also fills the customer's name, place, type and landmark; after
  that it is only shown to staff on the customer page.
- *Defaults I filled in (change any by saying so):* a scheme counts one product within one order; one scheme per product
  at a time (End now, then add a new one); damaged boxes up to **7 days** after the delivery, 1–3 photos, one request
  per product per delivery; at most **30** new numbers a day per plant (`new_shops_per_day`); a new shop sees the main
  brand only; the place on the profile is free text (the app has no place list).
- *Made while building:* new shops are **off** until `"new_shops": true` is in the plant's `DROP_APPS` entry; a customer
  who exists but is switched off never becomes a new shop; returns live in Sales (not Complaint Box); the order number
  is now in Elite's Deliveries answer (the shop names the delivery); staff see a "New shop: call first" tag on the
  Pending list and an amber card on the order and customer pages; Damaged boxes page for owner / Order desk (decide),
  Accounts and support (read); new alert kinds `order_capture.return_request` and `order_capture.app_signup`.
- *Later, same screen:* editing the profile already updates nothing in Sales after the call; photos of the shop and its
  location from the app (the Standard wish "add shop name, pics, location") come with it next.

**Decided by the owner (2026-12-18), on the list above:**
- ✅ **New shops get the full Standard app straight away** (overrules my recommendation "Standard after a staff call",
  and C4's "products + enquiry only"). *Effect:* anyone who signs up with a WhatsApp code can order; **their first order
  waits for staff to call and accept it before delivery**; C4's enquiry form is no longer needed, sign-up makes a new
  customer (or a lead until accepted, decided when building). Privacy page and Play Data safety change before that
  release (people not yet customers).
- ✅ **Certificates tab for Elite only** (overrules my recommendation "everyone"). *Effect:* Standard and new shops don't
  get the tab; the documents stay public on bluemins.life.
- ✅ **Delivery request = a wanted day + morning / afternoon on each app order** (my recommendation): one column on
  orders; staff see it on the order and the Pending list. No standing weekly schedule.
- ✅ **Elite and Standard both get the delivery request** (my recommendation): it comes with ordering.

### C0 — Public name "Bluemins Connect" everywhere
The app's name is **Bluemins Connect** (owner, 2026-12-12 / 2026-12-18). "Drop" stays only inside the code. Rule for
every public text: **say only what the app does in the version shops can install today** (no "order in the app" before
C8, no "statements" except for Elite after C3, no "offers" before C5).

Checked 2026-12-18, where the app is mentioned in public:

| # | Place | Today | Change | When | Who |
|---|---|---|---|---|---|
| 1 | **bluemins.life home page** (`bluemins.github.io` `index.html`, "For shops" list) | "**The Drop app**: Our shops order, check their account and grab offers on the Drop app." (wrong name; ordering, account and offers not in the app) | "**Bluemins Connect app**: see your order on the way, your due and boxes bought, earn points and answer polls. Free on Google Play." + official "Get it on Google Play" badge linking to `play.google.com/store/apps/details?id=life.bluemins.drop` | name + text **done 2026-12-18** (`bluemins.github.io` `e34b25e`); badge right after Publish (C1) | Claude (website commit), owner OKs |
| 2 | **New page `bluemins.life/connect.html`** | none | One page: what the app is, who can use it (customers now; "new to Bluemins" from C4), how to start (ask staff to switch on, log in with the WhatsApp code), Play badge, privacy link, support phone. The address every poster, QR, WhatsApp message and bill footer points to (one link to keep up to date) | with C1 | Claude, owner OKs (mock-up first) |
| 3 | **Privacy page** `connect-privacy.html` | right name; says only existing shops use it and no amounts in notifications | Update **before** each release that changes it: C3 (Elite see amounts; "Payment received ₹…" push), C4 (people not yet customers send an enquiry: what is kept, 12 months), C6 (photos and messages), C7 (language kept) | before C3, C4, C6, C7 | Claude, owner OKs |
| 4 | **Play Store listing** | name, text, icon, banner, 4 screenshots (0.4.1) | Text and screenshots per phase: C3 Elite record, C4 "New to Bluemins? Send an enquiry" (and drop "for shops that already buy" from the short text), C5 products / quality / news, C7 an Odia listing (`or-IN`), C8 ordering. Data safety with C4 and C6 | each phase | Claude drafts, owner enters in Play Console |
| 5 | **Shops' WhatsApp** | the bot never mentions the app | Bot's menu / after an order: "Track this order in Bluemins Connect: bluemins.life/connect" (bot change, owner's OK); staff's "Send app link" (C2) uses the same link | after C1 pilot review | Claude (bot repo) |
| 6 | **Sales staff screens** | "Drop" on the card, lists, settings, staff push "Drop: pushes … failing" | "Bluemins Connect" (staff say the same name to shops) | C2 | Claude |
| 7 | **Bills and GST invoices** | — | Optional footer line typed by the owner in Rates → Bill settings: "Get Bluemins Connect: bluemins.life/connect" (no code) | after C1 | owner |
| 8 | **Print and counters** | — | A4 shop poster / counter sticker with the logo, "Bluemins Connect" and a QR to `bluemins.life/connect`; on visiting cards and the van later | after C1 (owner prints) | Claude makes the poster file, owner prints |
| 9 | **Google Business Profile, Facebook, Instagram bios** | — | One line + the connect link | after C1 | owner |
| 10 | Not changed (shops never see them) | package `life.bluemins.drop`, Firebase `drop-purevibe`, template names `drop_login_code_*` (Meta's code text has no app name), `drop_*` tables, `apps/drop` | — | — | — |

**Done when:** the home page says Bluemins Connect with honest text; `connect.html` is live; after Publish the badge
links to the Play page; the rest follow their phases.

### C1 — Launch + pilot (no code, owner)
1. Sales → Customers → Drop points settings: **points start date 1 Jan 2027** *(rec.: a clean month; first points year
   then runs to 31 Jan 2028, D9)*. Check ₹20 a point, 800 / 1,250 / 1,250 free boxes, 10 per poll.
2. Write 4–6 polls (fastest size, stock-outs, supplier problems, margin, udhaar, wish list), one a week.
3. Pick 10–20 pilot shops (big and small buyers, 2–3 places); switch each on with main and extra phones. Mark 2–3 of
   them as future Elite (noted for C3).
4. Play Console → Publishing overview → **Publish** Production 0.4.1 *(rec.: safe, only switched-on shops can log in)*.
5. Staff help each shop install and log in; one real order: check "Order received" and "Delivered" pushes arrive.
6. Keep `DROP_REVIEW_LOGIN` and "Play Review Shop" on for as long as the app is on Play.

**Done when:** 10+ shops logged in; after 2–4 weeks the owner and I look at logins, weekly return, poll answers, calls
about orders and what shops asked for → final list for C2.

### C2 — Pilot fixes (app 0.5)
- **"Update available":** Sales `/api/app/v1/look` gains `min_app_version` and `latest_app_version` (a Sales setting,
  no migration); too old = "Please update" screen with a Play button; behind = small banner. Needed before every later
  phase.
- **Code fills itself:** WhatsApp template `drop_login_code_v2` (one-tap autofill with Play App Signing's hash); Meta
  approval takes days; Copy-code stays as fallback.
- **Staff side says "Bluemins Connect"** (Customers → Connect shops / points / polls, the card on the customer page);
  code names unchanged *(rec.)*.
- **"Send app link"** on a customer's Connect card: opens WhatsApp on the staff phone with the Play link (wa.me, no
  Twilio cost).
- Fixes from the pilot list. Uptime monitor on `orders.bluemins.life/health`. HANDBOOK "Bluemins Connect: switching on a
  shop".
- **Tests:** version compare and banners; `/look` fields. **Done when:** owner's phone shows the update banner from a
  test setting; pilot fixes ticked off.

### C3 — Elite customers (app 0.6)
**Staff side (Sales):**
- Customer's Connect card: **"In the app: Standard / Elite"** (default Standard). Owner only, audited, in Recent changes
  and the Activity log; Order desk sees it read-only. Customers → Connect shops gets a Standard / Elite filter.
- Migration (shown first): `tier` (`standard` / `elite`) on the history table `app_access_changes`, newest row wins
  like the switch and brands. No new grants.

**Elite customers see** (Standard unchanged):
- **Deliveries:** each delivered order of the last **12 months** *(rec.: same window as box totals)*: date, products,
  boxes, free boxes, bill no. and bill amount once billed.
- **Payments:** each payment: date, P-number, amount, mode, the bills it paid.
- **Statement:** the Sales statement (running balance) for a month or date range, shared as PDF.
- Due per brand, current order, box totals as today.
- ✅ **No loyalty points for Elite** (owner, 2026-12-18; overrules my recommendation R5 "Elite keep points"). *Effect:* points
  are the Standard customers' reward, the full record is the Elite customers' reward. Rules *(rec.)*: from the day a
  customer is marked Elite no purchase or poll points are earned (polls can still be answered, 0 points, "Elite
  customers don't collect points"); points earned before stay usable until their 31 January end and an open free-box
  request is honoured; the Points tab is hidden once the balance is 0; marked back to Standard = earning starts again
  from that day. The points rules (`src/lib/points.ts`) learn the Elite periods from the `tier` history; tests cover a
  customer moved Standard → Elite → Standard mid-month.
- **Push "Payment received ₹2,865 (P-0287). Thank you. You now owe ₹1,250."** for Elite only: the only push with an
  amount. ✅ The due stays in the push (owner, 2026-12-18, on the mock-up). *Why:* the Elite shop sees at once where its
  account stands after paying. With nothing due it says "Nothing is due now."; with an advance "You have ₹500 paid in
  advance." Sent for Receive payment and for a cash-book collection posted as a payment.

**Made while building (Sales v0.112.0, 2026-12-18; the owner may change any):**
- The type changes **only while the shop is switched on**; switching a shop off (or changing its brands) keeps its type.
  *Why:* an Elite shop switched off for a while comes back Elite.
- **Deliveries show every line of the order, all brands** (Home and the order push still show only the shop's Connect
  brands). *Why:* the bill amount covers the whole order; lines of one brand with the whole bill's amount would not add
  up.
- **No payment reference** (UPI / cheque no.) in the app, only the P-number, mode and the bills it paid. *Why:* the
  reference can hold bank details the shop didn't type.
- The statement opens on the **last 12 months** unless a range is given; same rows and running balance as Sales'
  Statement tab (a test checks they are equal).
- Elite Home: "You owe" in all (the statement's closing), last delivery, last payment; Home's points line is hidden for
  Elite. The Points tab stays while points are left or a free-box request is open (the app hides it otherwise).
- Migration `0037` also lets the push table take the new kind `payment_received` and the tab `payments` (needed for the
  push the owner approved).

**Rules:** read live from the existing ledger and statement code, nothing copied or stored; Elite checked on the server
at every request (switching back to Standard hides it at once); extra phones see the same as the main phone. Data
safety: no change.
**Tests:** Standard answers carry no amounts or history (JSON searched, like Phase 2); Elite record equals the Sales
statement for the same customer; Standard → 403 on the Elite endpoints; payment push only to Elite devices.
**Done when:** the owner marks one pilot shop Elite and checks its deliveries and payments against Sales on a phone.

### C4 — New customers + business type (app 1.0)
**In the app:**
- Login screen: second button **"I'm new to Bluemins"**. Without logging in: Products, Quality, Contact us (C5 content;
  nothing private).
- **"I want to buy"**: business type (Hotel / Restaurant / Banquet hall / Catering / Retail shop / Institutional canteen
  / Other), business name, owner's name, place (the place list, v0.100.0), phone, what they need (sizes, rough boxes a
  month, note). Phone checked by WhatsApp code *(rec.)*, then saved: "Thank you, our team will call you."

**In Sales:**
- Enquiry shows in **Leads** (v0.106.0) with tag "Connect" and the business type; bell + push to the same people as a
  WhatsApp lead; Call / Make order / Not interested as today; "became a customer" = an order for that phone.
- **Business type** on customers: set on Add / Edit customer and in Select (many at once); filter on the customer list.
- After the first order the owner switches them on (Standard); at next login the app becomes the customer app.
- Limits: one enquiry per phone per 7 days; 20 code requests per connection per hour.
- Migrations (shown first): business type column on customers; enquiries stored with the leads (a source value) or a
  small append-only table, decided when building.
- **Data safety + privacy page:** names, business, place and phone of people not yet customers; kept **12 months**
  without an order *(rec., like job applications)*, then removed by the daily job.
**Tests:** enquiry → lead with type; same phone twice in 7 days refused; code limits; an enquiry phone can't see any
customer data; business type filter and Select.
**Done when:** a test phone that isn't a customer sends an enquiry, it appears in Leads, staff make the order, the owner
switches it on and the app shows the customer screens.

### C5 — Products, Quality, News (in app 1.0, built before C4 ships)
- **Sales "Connect content" page** (owner only *(rec.)*): draft → preview "as the shop sees it" → publish, optional end
  date; brands per item; counts opened.
- **Products:** active products of the reader's brands with app text: photo, pack, details, storage, common questions.
  **No price** (new customers too *(rec.)*: prices are discussed by phone).
- **Quality:** the documents already ticked "Show on public website" in Document Store, read from the public list
  (cached 10 minutes), PDF opened in the app; expired = "Renewal in progress" *(rec.: one tick for website and app)*.
- **News:** title, text, optional photo; push to shops of those brands in batches of 200 a minute; owner can hide one.
  New customers see News without push.
- Migration (shown first): `app_content`, `app_files` (as in the phase plan's Database section), FORCE RLS, no DELETE;
  files in the existing Sales storage and backup.
- **Owner content before release:** product texts and photos, 1–2 announcements.
**Tests:** brand filtering; hidden / ended items gone; files of other plants or hidden items refused; no price fields.

### C6 — Help (app 1.1)
Report an issue (product / delivery / other, text, up to 3 photos) or Send a suggestion → Complaint Box complaint with
source "Connect"; **My issues** shows status and **replies to the customer** only (staff notes and names never leave
Complaint Box); push "Reply on C-0123". Complaint Box migration `0002_drop.sql`, share key `COMPLAINT_SHARE_KEYS`, kind
`complaint_box.suggestion`, 5 a day per customer. Elite and Standard alike. **Data safety:** photos and messages.
**Done when:** a pilot shop's issue gets a reply that shows in its app.

### C7 — Odia (app 1.2)
`src/text/or.ts` beside `en.ts`, English / Odia switch on the login screen and in the app; Odia login template (Meta
approval); push texts in the phone's language (`lang` on `app_devices`, migration shown first). Every Odia line checked
by the owner or a staff member. Hindi later the same way.

### C8 — Order from the app + share kit (app 2.0)
- **Order again** (last delivered order, change boxes) and **New order** (the customer's brands, whole boxes 1–200),
  saved through Sales' `saveOrder` like staff and bot orders (idempotency key, reference after commit, one pending order
  per customer: otherwise "You have O-0123 pending: call us to change it"). Shows in the list, alerts, tile, day report
  with tag "Connect". A waiting free-box request is offered on the order screen.
- **No prices shown** to Standard *(rec.)*; Elite see the amount of the order once billed (as in C3).
- **Share kit:** posters with a ready WhatsApp text, one-tap Share (`@capacitor/share`), from the C5 content page.
- Decided when building: app orders for all switched-on customers or only ticked ones; same-day cut-off time.

### C9 — 20 L customers (app 3.0)
Households and offices: jars delivered per day, jars held, empties, month bill, due, pause delivery. Sales has 20 L
customers with month totals only; per-delivery jar entries by staff are new (staff screen + tables). Own plan with
mock-ups once the owner sets the PurePani end date and has its data export.

## 5. Rules for every phase
- Mock-up before any new screen; the owner's OK before code.
- **Public texts follow the release** (C0 table): privacy page and Play Data safety before the release; website,
  `connect.html` and Play listing text on the day it is published; never promise a feature before shops can install it.
- Deploy Sales before the app; the API only adds fields, so older apps keep working (C2's update prompt handles the rest).
- Every Play upload: raise `versionCode`, AAB with the upload key (`apps/drop/README.md`), internal test → owner's phone →
  Production (managed publishing: the owner presses Publish).
- Data safety form updated **before** a release that collects something new (C4, C6).
- The customer API sends allowed fields only; amounts only to Elite (C3) and the brand dues; plant only from `DROP_APPS`
  / the session; never staff names or notes.
- Play's yearly target-Android rule: the app targets 36 today; check every July. Keep the upload key's backups.
- Each phase: tests, typecheck, `next build` of every touched app, `pnpm test` in `apps/drop`, a dated note in
  `apps/order-capture/NOTES.md`, a CLAUDE.md status line, the owner's OK.

## 6. Defaults I filled in (change any by saying so)
| # | Default | Why |
|---|---|---|
| R1 | Publish 0.4.1 now and pilot on it | Only switched-on customers can log in |
| R2 | Points start 1 Jan 2027 | Clean month; year to 31 Jan 2028 |
| R3 | Staff screens renamed "Bluemins Connect" | One name for staff and shops |
| R4 | Elite: 12 months of deliveries / payments, statement any range | Same window as box totals; fast screens |
| R5 | ~~Elite also earn points~~ **Changed by the owner 2026-12-18: no points for Elite** (old points usable to their end date) | Points reward Standard customers; Elite get the full record instead |
| R6 | "Payment received" push for Elite only | The transaction view Elite asked for |
| R7 | New customers: phone checked by WhatsApp code; enquiries kept 12 months without an order | Stops fake leads; same rule as job applications |
| R8 | Business types: your six + Other | Covers anyone else |
| R9 | No prices in Products or app orders (Standard and new customers) | Keeps 18.3; prices by phone |
| R10 | One "Show on public website" tick also feeds the app's Quality | Already public; one place to manage |
| R11 | Content written by the owner only (Marketing staff later if wanted) | Simple start |
| R12 | One public app page `bluemins.life/connect` that every poster, QR, WhatsApp text and bill footer points to | When the Play link or the wording changes, only one page changes |
| R13 | Fix the home page's "Drop app" text now, before Publish; add the Play badge right after | It shows the wrong name and promises ordering / offers the app doesn't have |
