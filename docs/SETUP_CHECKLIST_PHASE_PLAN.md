# Setup checklist + PlantOps work: phase plan

Asked by the owner 2026-11-29: "a page to track all the TODO to make something work … only to owner … feature → to do →
status". The first version is a private artifact (https://claude.ai/artifact/P6S6mX9abAcQxCTZF8r4do), approved by the
owner as the mock-up for the layout. Then: "keep it in the Business info page. I want it to update automatically. I will
not touch to update. I will only review."

**Status:** plan approved by the owner 2026-11-29 ("go ahead, build SC-1 + SC-2"; section 6 items 1–3 all yes). SC-1 + SC-2 **built as v0.93.0** (2026-11-29, not deployed); SC-3 (Floor Stock, Attendance) and SC-4 (super_admin "PlantOps work") next.

## 0. Decisions (owner, 2026-11-29)

| # | Decision | Why |
|---|---|---|
| SC1 | **Split the list.** A plant's own setup steps go on **Business details**, for that plant's owners. PlantOps work that isn't plant data (secrets, Railway, the bot, Drop / Play Store, staff app, phone tests) goes on a **super_admin page**. | Every plant gets its own correct list, and no plant sees another plant's or PlantOps' internal work. One list for plant 001 only would be Bluemins-only code ("no customer-specific code"). |
| SC2 | **Statuses come live from the data**, worked out when the page opens and never stored. Each module answers "which of my setup steps are done" from its own tables. Steps that data can't show are kept by Claude in a checked-in list, updated with each release. | The owner only reviews and never ticks anything. Live checks can't go stale. |
| SC3 | **The private artifact stays** until the PlantOps pages are live, and Claude keeps it up to date. Then it is retired. | Nothing gets lost in the meantime. |
| SC4 | Layout as in the artifact: summary numbers on top, one card per feature with "done / total" and a progress bar, rows with a status pill, filters Open / Everything. No edit buttons. | Mock-up OK'd by the owner 2026-11-29. Read-only, because the owner reviews and doesn't edit. |

## 1. What the owner sees

**Business details → "Setup checklist"** (new section above the form; owners only, PlantOps support read-only):
- On top: "N of M features ready", "N steps left".
- One card per feature (Books, Break-even, GST bills, Purchases, Cash book, Floor Stock, Attendance…), but only for modules
  the plant has switched on.
- Each step shows a status, worked out live:
  - **Done** ✓
  - **To do**
  - **In progress**, with a number: "3 of 7 stock items still need a price", "Bank balances up to Aug; Sep, Oct missing"
  - **Waiting**: needs an earlier step first, e.g. "after the Books start date"
- Each step also has a short "why", and a link straight to the screen where it's done (e.g. Sales → Books → Bank accounts).
- If a module can't answer within 3 s, its card says "Couldn't check right now", like the tiles. The page still works.
- A card whose steps are all Done shows "✓ ready" and moves to the bottom.

**super_admin → "PlantOps work"** (new page, super_admin only):
- PlantOps-wide work: secrets rotation, CRON_SECRET, Railway cost, UptimeRobot, the staff app, Job applications'
  Turnstile, the bot's phases, Drop / Play Store, the Break-even build steps, and Claude's own build to-dos.
- Per-plant checks that need a person or a phone, not data, each with the plant's name: bot phone test, iPhone push,
  Field day phone checklist, Office staff / Supervisor checklist, and so on.
- Statuses and dates come from a checked-in list (`apps/platform/src/lib/plantops-work.ts`). Claude updates it in the same
  commit as the work, so it changes with each deploy.
- Where a fact proves a check, it is shown live instead. Example: "iPhone push works at plant 001" = an active
  `push_subscriptions` row from Apple's push service (`web.push.apple.com`) plus a delivered test. I'll ask before adding
  any new query of that kind.

## 2. How the live checks work (no schema change)

- **Step catalogue in `packages/types`**: `SETUP_STEPS` lists each step's key, module, feature, label, why, the screen
  link, and any step it waits for. It is generic, nothing Bluemins-only. Adding a step later = add it here, plus its
  check in the module.
- **Platform steps** are checked by the platform itself: business details filled in (address, phone, GSTIN when the
  plant bills GST, logo, brand colour), support phone and hours, at least one other owner or a password-reset plan, products
  with a GST rate, "Gets alerts" ticked for someone on each switched-on module, phone notifications on for each owner.
- **Module steps:** a new read-only endpoint `GET /api/plantops/setup` in each module that has steps, answering
  `{ steps: [{ key, status: "done" | "todo" | "doing" | "waiting", detail? }] }`. The platform calls it with the same
  60-second **summary request token** the tiles use, with a new `view: "setup"`. Only owner pages call it.
  **→ Ask:** adding `"setup"` to `SummaryView` (a new value in a platform-signed token, nothing else changes; the SSO token
  is unchanged). The answer has counts and yes / no only, never money, names or phones.
- Nothing is stored and there's no migration. Each check is a small count on tables the module already has.

## 3. First steps per module (from the private artifact and the handovers)

**Sales**
- Books: start date set; Sort your costs saved; each bank account has the opening balance on the start date; month-end
  balances up to last month; at least one repeat expense; other expenses entered every month since the start date
  (shows the empty months); stock items without a link or price (count); opening stock per group set; P&L's "Before you
  trust this" list empty.
- GST bills: Salesperson on GST invoices set (when the plant has GST bills); GST invoices waiting to be downloaded (count).
- Purchases: bills from vendors with a GSTIN that aren't ticked "GST bill" (count).
- Cash book: started; vehicles added; last month's 20 L month update done (only plants with 20 L customers).
- Customers: delivered orders without a bill (count, "link at /bills/link"); customers with consent ticked for reminders
  (only plants with the reminder pilot on).

**Floor Stock:** sections set up; materials used in a recipe that have no Contents (count); a count saved in the last 2
days; empty-bottle-type items counted in pieces without "Made from" (shown as advice, not a step: some plants buy bottles).

**Attendance:** location and QR set; Plant staff without a salary set (count, names only on Attendance's own screen);
salary type and work hours set for everyone paid.

**Others** (Document Store, Complaint Box, Job applications, Lab Records): no steps in version 1. Only expired documents
(count) for Document Store, if the owner wants it.

**Break-even planner:** shown as "Waiting: being built" from the checked-in list until BE1 ships. Then its own steps
(plan saved for this month).

## 4. Phases

| Phase | What | Releases |
|---|---|---|
| SC-1 | `SETUP_STEPS` catalogue, `view: "setup"`, platform steps, the Business details section (read-only, links, "Couldn't check right now") | platform |
| SC-2 | Sales `GET /api/plantops/setup` with the Books, GST, Purchases, Cash and Customers checks | Sales, then platform |
| SC-3 | Floor Stock and Attendance `GET /api/plantops/setup` | Floor Stock, Attendance |
| SC-4 | super_admin "PlantOps work" page from `plantops-work.ts`, filled from the private artifact; then retire the artifact | platform |

Tests with each phase: owner only (staff 403, support read-only), plant A never sees B's steps, a module timeout shows
"Couldn't check right now", every check against sample rows (done / doing / todo), the answer has no money or names.

## 4b. Made while building SC-1 + SC-2 (2026-11-29)

- **super_admin's copy has no "phone alerts" step.** Its login can't read `push_subscriptions`, and a grant would be a
  permission change. The owner's own page has it.
- **The GSTIN is asked for only when the plant's products carry a GST rate above 0.** Not every plant is GST-registered, and
  a step that can never be done would stay To do forever.
- **Returnable jars and dispensers don't count as "without a price"** (owner, 2026-11-28: they can stay without one).
- **The 20 L month update is asked for only from the month the 20 L list was imported**, so plant 001 isn't asked for October.
- **Steps that don't apply are left out:** GST bills only when the plant has GST bills; purchase ticks only with a GST
  vendor's bill; 20 L only with a 20 L list; "every delivered order has a bill" only once an order is delivered; stock
  prices only with Floor Stock on; salary only with Attendance on.
- **The platform waits up to 6 s for Sales** (tiles wait 3 s), because Sales asks Floor Stock and Attendance too.

## 5. Not in this version

- Ticking steps by hand, adding your own to-dos, or notes. The owner only reviews (SC2). New ideas still go in
  `docs/TODO.md`.
- Notifications ("you still have 4 setup steps"). Maybe later, inside the morning report.
- Steps for other plants' owners that Claude would keep by hand. Plant pages show data checks only.

## 6. To approve (owner)

1. The plan as written (SC1–SC4, phases SC-1 to SC-4). **Recommended:** yes. It's what you chose, with no schema change.
2. `"setup"` as a new summary-request view (section 2). **Recommended:** yes. It's the same pattern as the Reports and
   Customers cards (`reports`, `customers`, `accounts_desk`), and the SSO token is unchanged.
3. Build SC-1 + SC-2 together first. **Recommended:** yes. Books, GST and Purchases are where your open steps are today,
   so the page is useful from day one.
