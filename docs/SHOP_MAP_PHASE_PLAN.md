# Shop map (Sales): Phase Plan and Build Prompts

> **Status: SM1–SM3 built (v0.94.0, 2026-12-04), not deployed. SM4 waits (D9).** Decisions D1–D9 approved by the owner
> 2026-12-04 ("all as recommended"). Mock-ups: https://claude.ai/artifact/Kz4ySYrWzB1K9EjJRQQcTc

## 0. Handover: where things stand (read this first)
_Updated 2026-12-04._

| Phase | What | Schema | State |
|---|---|---|---|
| SM0 | Decisions D1–D9, mock-ups | — | **Done 2026-12-04:** all as recommended |
| SM1 | Collect locations: "No location" filter + counter, checks before saving, "Locations to check" | none | **Built v0.94.0** |
| SM2 | Staff map + By place | none | **Built v0.94.0** |
| SM3 | Route planning from pending orders | none | **Built v0.94.0** |
| SM4 | Public "Find Bluemins" page + owner's "Show on public map" | Sales `0032_public_map.sql` (**ask**) | waits for D9 (about 50 Bluemins shops pinned) |

**Owner, 2026-12-04:** "all as recommended, build SM1, SM2 and SM3 together." What was built and the choices made while
building: `apps/order-capture/NOTES.md` "2026-12-04 — Shop map SM1 + SM2 + SM3". Changes from this plan:
- **Field visits from Attendance are not warned** before saving (their save is Sales' lookup route, and the visit is
  already a chosen shop). Their pins still appear on Locations to check. Why: it would need an Attendance screen change
  for the same result.
- **The map is a link** ("🗺 Shop map" on Orders, Customers and Calls), not a new top tab, because the tab bar is full.
- **The route page has its own order picker** (all pending orders, tick the trip). The Pending tab's tick bar also gets
  "🗺 Plan route for N orders". Why: Delivery staff never see the Pending tab.
- Pin colour uses the last order **or bill** (Zoho bills too), because most of plant 001's history is in Zoho bills.

**Deploying v0.94.0:** Sales only, no migration, no new required setting (`MAP_TILES_URL` / `MAP_TILES_CREDIT` are
optional). Push to `production`. Checks: `/map` and `/route` open for the owner; a Delivery staff login sees both from
Calls; `/customers/locations-check` lists Bada Dhaba and the two same-spot pairs at plant 001.

**Next for the owner:** fix the 3 wrong pins (Locations to check), then staff press 📍 inside each shop on their rounds
(Customers → No location, with a brand chip). SM4 when about 50 Bluemins shops are pinned.

## 1. Why (owner, 2026-12-03)
The owner asked for plant 001's saved shop locations on a public Google map. The intention behind it:
1. where a customer can find a Bluemins water bottle
2. how dense Bluemins shops are
3. staff can plan route optimisation
4. marketing

**Facts found on the live copy (read-only, 2026-12-03):**
- 16 of 976 active customers have a shop location. All 16 were saved on 2 Dec with "📍 Save my location here"
  (Dillip 15, the owner 1). One more customer's pin was cleared.
- 3 pins look wrong:
  - **Bada Dhaba** is in Bengaluru (12.96, 77.72), saved by the owner's phone away from the shop.
  - **Ganesh Daily Needs** and **Hotel Jaybharat** have exactly the same point.
  - **Biswajit Bettle** and **Nityananda Bettle** have exactly the same point.

  The same-point pairs most likely come from pressing 📍 for the second shop while still standing at the first.
- Place spelled two ways: "Sarasmal" (2) and "Saramal" (1).
- As a stop-gap the owner got a KML file of the 16 pins to import into Google My Maps (their own Google account, their
  own share link).

**Why four goals need two maps:** goals 1 and 4 are public, so the page must show only what a shop agreed to show. Goals
2 and 3 are for staff and need order data (last order, pending orders), which must never be public. One page can't do
both safely.

**Why SM1 comes first:** with 1.6 % of customers pinned, no map is useful. Locations come only from someone standing
in the shop (📍), on deliveries and field visits (Field day log, live since v0.73.0, already saves the shop location).

## 2. What exists today (code facts)
- Table `order_capture.customer_locations` (Sales migration `0010`, + `visit_id` in `0023`): append-only, `kind` set /
  clear, `lat` / `lng` / `accuracy_m` (≤ 150 m) / `source` (`phone`, `map_link`, `field_visit`), `by_user`, `by_name`.
  The latest row per customer is the current location.
- `apps/order-capture/src/server/customer-details.ts`: `saveLocation`, `clearLocation`, `latestLocation(s)`,
  `shopSearch`, `shopView` (the "Shop locations" screen without money).
- Access (`src/server/access.ts`): `location_view` = owner, desk, accounts, delivery, marketing, support;
  `location_save` = owner, desk, accounts, delivery, marketing; `location_clear` = owner, desk.
- Brands per customer: `customerBrandIndex` (`src/server/customer-brands.ts`; ticked "Brands they buy", else past
  orders and bills).
- 📍 Map link on the order page and in "Copy as WhatsApp message" (v0.71.0).
- No map library in Sales yet. No Google Maps key anywhere (`docs/TODO.md` "Field day: a map inside the page").

## 3. Decisions for the owner (SM0)
Each has a recommendation and the reason.

All nine approved by the owner 2026-12-04 ("all as recommended").

| # | Question | Recommendation | Why |
|---|---|---|---|
| D1 | How is the map drawn? | **Leaflet + OpenStreetMap tiles** (free, no key), served from Sales; "Directions" opens Google Maps | A Google map inside the page needs a Maps API key with billing. OSM is free for this low traffic if credited. The tile address is a setting (`MAP_TILES_URL`), so a paid tile service can replace it later without code |
| D2 | Who sees the staff map? | The roles that already see shop locations (`location_view`); **sales ₹ for the owner only** | Same rule as today's Shop locations screen; amounts stay owner-only like the customer list |
| D3 | Pin colour | Last order ≤ 30 days / 31–90 / over 90 / never | Shows active and quiet areas at a glance, for density and marketing |
| D4 | Checks before a pin is saved | **Warn, never refuse:** another shop saved by you within 25 m in the last 30 min; or more than 50 km from the plant's other pins | Catches both kinds of mistake found on 2 Dec. A warning (not a refusal) because two shops can really sit side by side |
| D5 | Can Delivery staff use the route? | **Yes:** route stops with order ref, products and quantities, **no amounts** | They drive the van. Today they never see orders, so this widens their role (a permission change: owner's yes needed) |
| D6 | How is the route ordered? | Straight-line shortest order (nearest next + a 2-opt clean-up), starting from the phone's location; Google Maps then drives it, **up to 9 stops per link** | No Google bill and nothing stored. Road distances would need a paid API. Google Maps links take about 9 waypoints |
| D7 | Who puts a shop on the public map? | **Owner only, per shop**, with a "public name" (defaults to the shop name); bulk via Customers → Select | A shop should agree to be listed, and the owner decides which shops represent the brand. Some names hold a person's name ("Pradeep sahu (…)") |
| D8 | Public address | **`find.bluemins.life`** as an extra custom domain on the existing `order-capture` Railway service, page `/find/<plant code>`; a link from bluemins.life | No new Railway service (cost rule, `docs/STABILITY_PLAN.md` section 9). Generic: every plant gets `/find/<code>`; `?b=<brand>` filters |
| D9 | When to make it public | After **about 50 Bluemins shops** are ticked; hidden from Google search (`noindex`) until the owner says | A public map with a handful of pins, nearly all in Barpali, undersells the brand |

## 4. Phases

### SM1 — Collect shop locations (no schema)
- **Customers list:** location chips **All / 📍 Has location N / No location N** next to the brand and letter filters
  (`?loc=yes|no`), and a counter card "📍 16 of 976 customers have a shop location" with a bar. Works with brand, letter,
  search, switched-off. Each row shows "📍 2 Dec" or "No location".
- **Checks before saving** (in `saveLocation`, used by the customer page, Shop locations and the field visit):
  - **Same spot:** another customer's current pin within 25 m, saved by the same person in the last 30 minutes →
    warning "You saved <shop> at this same spot N minutes ago. Are you inside <this shop> now?"
  - **Far away:** more than 50 km from the median of the plant's other current pins (only when the plant has ≥ 5) →
    warning "This spot is N km from your other shops."
  - The server answers `409 { warning }`; the screen shows the sheet (mock-up B), and "Save" sends `confirm: true`.
    Field visits (Attendance) send `confirm: true` with the same rule shown on its own screen (Attendance change, small).
- **Locations to check** (`/customers/locations-check`, `location_clear` roles, support reads): pins more than 50 km
  from the others; pairs of different customers within 10 m of each other; pins with accuracy worse than 50 m. Each one
  has Open on map (Google Maps link until SM2) and Clear pin (existing clear with a reason). Worked out when opened,
  never stored.
- Place spellings: the Locations to check page also lists places that differ only in spelling / spaces / brackets
  ("Sarasmal" / "Saramal") as a hint. Merging places is the planned fixed place list (G4 in
  `docs/MORNING_REPORT_PHASE_PLAN.md`), not here.
- Tests: the two checks (boundaries 25 m / 30 min / 50 km, fewer than 5 pins), `confirm`, the list filter counts, role
  access, tenant isolation.

### SM2 — Staff map (no schema)
- New **Map** tab in Sales (`/map`), `location_view` roles; support read-only and logged.
- Leaflet (npm, bundled, no CDN) + tiles from `MAP_TILES_URL` (default OpenStreetMap standard tiles with the required
  credit line). Pins grouped when zoomed out (cluster count).
- Filters: brand (same rule as the list), place, last order (≤ 30 / 31–90 / over 90 / never), "Has pending order"
  (only for roles that read orders). Kept in the address.
- Pin card: name, place, brands, last order date, pending order ref (roles that read orders), **Directions** (Google
  Maps link), **Call** (roles that see the phone), **Open** (customer page, roles that may).
- **By place** tab: per place: customers, pinned, ordered in last 30 days; **owner only:** sales last 90 days
  (bills + van sales, the Reports rules). Places that differ only by spelling are shown together with a "2 spellings"
  note.
- One server function returns pins for the user's role: never amounts except the owner's By place column, never phones
  for roles without them.
- Tests: role filtering of fields, brand / last-order filters, isolation, the By place totals against the Sales by
  Customer report.

### SM3 — Route planning (no schema)
- Orders → Pending: **🗺 Plan route** for the ticked orders (or all shown) → `/route?o=…`.
- Start: "My location now" (browser) or the first stop. Order: nearest next, then 2-opt; straight-line km per leg and
  the total ("Roads will be longer"). "Change order" lets staff drag stops.
- **Open in Google Maps** buttons in legs of up to 9 stops (`https://www.google.com/maps/dir/?api=1&origin=…&destination=…&waypoints=…`).
- Orders with no shop pin are listed last: "no location: call first".
- **Copy as WhatsApp:** numbered stops with the 📍 link per shop (quantities, never amounts).
- Access: owner, Order desk, Accounts, plant-staff viewers (they already see orders); **Delivery staff only if D5 =
  yes** (new access row `route`, products and quantities only).
- Nothing stored. Tests: the ordering (known small cases), leg splitting at 9, no amounts for any role, D5's access.

### SM4 — Public "Find Bluemins" map (Sales migration `0032_public_map.sql`, **ask first**)
- **Migration (to show the owner):** new table `order_capture.public_map_listings` (`tenant_id`, `customer_id`, `listed`
  bool, `public_name` ≤ 60, `by_user`, `by_name`, `created_at`); append-only (latest row per customer wins), FORCE RLS,
  `order_app` SELECT + INSERT only. Plus `public_map_tenants()` (security definer: plant id by plant code, only plants with
  a listing), because the public page has no login and no tenant.
- **Owner:** "Show on public map" card on the customer's Overview (mock-up G): switch + public name; needs a current pin;
  audited `customer.public_map`. Customers → Select gains "Public map: show / hide" (public name = shop name).
  Customers list filter chip "On public map".
- **Public page** `/find/<plant code>` (outside the login proxy, like the bot API), also served at `find.bluemins.life`
  (D8; the bare address = `JOBS_DEFAULT_PLANT`-style setting `FIND_DEFAULT_PLANT=001`):
  - plant name, colour and logo (branding); map + list; brand chips from each shop's brands; `?b=Bluemins`
  - "Show shops nearest me": the browser's location, sorted in the page, never sent to the server
  - each shop: public name, place, brands, Directions (Google Maps). **Never** phone, amounts, orders, customer id
    (each listing gets an opaque id)
  - answer cached 10 minutes; rate-limited per address (`rateLimit` in module-kit); `noindex` until the owner switches
    it (D9)
  - a shop switched off, un-pinned or un-ticked disappears at the next cache refresh
- **QR poster** (owner, printable A4 / A5): "Find Bluemins near you" with the page's QR, like Job applications' poster.
- Deploy: migration first; Railway custom domain `find.bluemins.life` on `order-capture` + CNAME at WordPress.com.
- Tests: the public answer has no private field (checked by key list), un-ticked / switched-off / no-pin shops never
  appear, plant isolation by code, unknown code 404, cache, rate limit, owner-only tick.

## 5. Not in this plan (Later)
- Road distances or traffic (paid API).
- Live van tracking.
- "Areas with no shop" suggestions for marketing.
- Shops adding themselves to the public map.
- A map inside Drop (the customer app): possible later from the same public answer.

## 6. Build prompts
Use one prompt per phase, in a new session, after the owner's OK on section 3.

**SM1:** "Build Shop map SM1 from `docs/SHOP_MAP_PHASE_PLAN.md` (decisions as recorded in section 3). Sales only, no
migration. Location filter + counter on Customers, the two checks in `saveLocation` with a confirm step on every screen
that saves a pin (incl. Attendance's field visit), and Locations to check. Tests as listed. Check at 390 / 1280 px on
`pnpm dev` with plant 002 test data, removed afterwards. Release as a patch; note in `apps/order-capture/NOTES.md`."

**SM2:** "Build Shop map SM2 … Leaflet bundled from npm, tiles from `MAP_TILES_URL` …"

**SM3:** "Build Shop map SM3 … (D5 as decided) …"

**SM4:** "Show me migration `0032_public_map.sql` first. After my yes, build SM4 …"
