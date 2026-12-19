# PlantOps – Project Brief

Working name: PlantOps .
A multi-tenant SaaS platform for RO / packaged-drinking-water manufacturing plants, sold to other plants.

## Repo layout
One monorepo (pnpm workspaces + Turborepo) at ~/projects/plantops_platform. Each app is still deployed
independently, with its own URL, Docker image and database schema.
- `apps/platform` — platform shell (auth, tenants, plans, launcher, SSO)
- `apps/lab-records`
- `apps/document-store`
- `apps/floor-stock`
- `apps/complaint-box` (built before Preventive Management, decided by the owner 2026-10-11)
- `apps/order-capture` (built before Preventive Management, decided by the owner 2026-10-12)
- `apps/preventive-mgmt`
- `apps/amc`
- `apps/attendance-salary` (version 1 = attendance, built before Preventive Management, decided by the owner
  2026-10-15; v0.18.0. Version 2 = salary, v0.20.0, 2026-10-17. Office staff + Supervisor roles, v0.23.0)
- `apps/job-applications` (public job page + applicants for owner / HR desk; built before Preventive Management, decided
  by the owner 2026-10-17; v0.25.0)
- `apps/marketing-contacts`
- **Not in this repo:** the Bluemins WhatsApp bot, a separate private repo (`github.com/bluemins/order_handoff`,
  local clone `~/projects/order_handoff`; moved from the old repo 2026-10-20). Goal and the PlantOps changes it needs: "WhatsApp bot integration" below.
- `packages/auth` — SSO token verification + role guards, used by every module
- `packages/ui` — shared UI components (tiles, buttons, forms)
- `packages/types` — shared TypeScript types (token payload, roles, plan JSON)
Apps import shared code only from `packages/*`, never from another app. This CLAUDE.md covers the whole repo;
module-specific notes go in `apps/<module>/NOTES.md` once that phase starts.

## Architecture: one platform, independent module apps
PlantOps is a **platform shell** (identity, tenants, plans, launcher) plus independent **module web apps** that
plug into it. Each module is its own codebase/app with its own URL, database tables, and business logic. The
platform never contains module business logic; modules never contain login/tenant logic.

Batch ID is the glue that links lab, stock and production data across modules. **Lab Records owns the batch
record.** Other modules store `batch_id` as a plain reference (no cross-database foreign key) and look batches up
through the Lab Records API.

## Users and roles
- **super_admin** (Rocky): creates/manages tenant_admin accounts; enables modules per tenant; sets plan/limits;
  sees all tenants. super_admin can also **see every module's data for every plant** (pick a plant from a
  drop-down): read-only and audited, so the plant can see when PlantOps support looked. Planned in Phase 2,
  built into each module from Phase 3.
- **tenant_admin** (plant owner): owner of one plant/tenant; manages their plant's users/roles; gets read-only
  summaries for modules they don't operate directly; can export reports.
- Module-level operational roles (examples): lab technician (Lab Records), lab lead (Lab Records: a lab
  technician who can also approve batches, release holds, verify records and set limits), store keeper (Floor
  Stock), maintenance technician (Preventive Management). Each sees only the module(s)/data it's entitled to.
- **Plant staff** (`plant_staff`): marks **"this person is an employee"** (owner, 2026-10-15). Every employee can hold
  it next to their work role (e.g. Store keeper + Plant staff). It works **only** in `PLANT_STAFF_MODULES`
  (Attendance & Salary: own attendance and overtime; their own salary slip only when the owner ticked "Can see own
  salary", only for paid months; salary is otherwise owner-only), and may **view** Order Capture
  (`PLANT_STAFF_VIEW_ONLY` + `viewOnlyIn()`, owner 2026-10-14): orders, customer, phone, products and quantities,
  never amounts, never writes, never its alerts. Work in any other module needs that module's own role (Store
  keeper, Document keeper, Complaint desk, Order desk, Lab technician / lead, Maintenance technician, Sales team).
  New modules do **not** include plant staff. The rule is `roleWorksIn()` in `packages/types`; "is an employee"
  (tracked and paid in Attendance) is `isEmployee()` = holds Plant staff.
- **Office staff** (`office_staff`) and **Supervisor** (`supervisor`), Attendance & Salary only (owner, 2026-10-17;
  v0.23.0, `docs/ATTENDANCE_ROLES_PHASE_PLAN.md`). Office staff mark IN / OUT for people without a phone ("Mark for
  someone", office phone at the plant), fix times and give advances, never for themselves, and never see a salary,
  slip or claim. A Supervisor sees the Today board read-only, gets a bell for every IN / OUT and the morning
  "not marked" alert, and marks / fixes the Office staff's IN / OUT (only them, never themselves; owner 2026-10-19,
  v0.26.1). Both fix times only up to the days back the owner sets for them on Manage users (default 2; owner 2026-11-06,
  v0.36.1). Neither is tracked or paid unless they also hold Plant staff. Inside Attendance a person's roles
  become a set of capacities (owner, employee, office, supervisor) in one access table (`src/server/access.ts`).
- **HR desk** (`hr_desk`), Job applications only (owner, 2026-10-17; v0.25.0): sees every application, calls /
  WhatsApps, changes the status and adds notes. Openings, CSV and "Remove now" are owner-only. Plant staff never work in
  Job applications. Its public page (`jobs.bluemins.life`, `/<plant code>`) is the **only PlantOps page strangers can
  write to**, without a login; the plant comes from the address only (`GET /api/m/plants/by-code/:code`, Job
  applications' credentials only, one 404 for every refusal).
- **View-only roles** (owner, 2026-10-19; v0.27.0, `docs/VIEW_ROLES_PHASE_PLAN.md`): **Stock viewer** (Floor Stock,
  only the sections the owner ticks for that person), **Document viewer** (Document Store) and **Order viewer** (Order
  Capture, no amounts). Each opens its one module read-only (`VIEW_ROLE_MODULE` + `viewOnlyIn()`), never works there
  (`roleWorksIn` false), and gets alerts only if the owner ticks them (`getsAlertsIn`; never Order Capture). New modules
  get a view role only when the owner asks.
- **Accounts** (`accounts`), Order Capture only (owner, 2026-11-06; v0.40.0): the sales ledger after delivery (Bills /
  Payments, bill pages, a customer's Account and Statement, Make bill, Receive payment); orders read-only with amounts.
  **Only Accounts (and owners; support read-only) see the Bills section**; Order desk does not. Plant totals, cancel and
  CSV stay owner-only. Order desk + Accounts = both (`also` in Order Capture's access table). **Live 2026-11-06** (`6d87893`).
- **Delivery staff** (`delivery_staff`), Order Capture only (owner, 2026-11-04; v0.36.0, `docs/CALLS_PHASE_PLAN.md`): the
  Calls tab only (call customers back, mark Attended, save a new caller with name + place), never orders, customers or
  amounts (`Who = "delivery"` in Order Capture's access table). Never ticked for alerts (`NO_ALERT_TICK_ROLES`,
  `getsAlertsIn` false); they get only "Customer called" (`order_capture.call`, sent to them by name). Their tile gets the
  `desk` view. With Plant staff too: still Calls only.
- **Marketing staff** (`marketing_staff`), Sales only (owner, 2026-11-07; v0.46.0): the customer list and pages with
  amounts (a customer's bills / payments / statement read-only), add customers, edit every customer field incl. the mobile
  (GST details and payment terms owner-only), comments, contact persons, shop location. Never orders, the Bills section,
  plant totals, Reports or CSV; never ticked for alerts. Tile view `marketing` (customer numbers, no plant money);
  with an order role too, a separate Customers card on the launcher (v0.46.1).
- **Store keeper in Sales** (owner, 2026-11-10; v0.62.0, `docs/PURCHASES_PHASE_PLAN.md` P5): a Store keeper (Floor Stock's
  role) also opens Sales for **"Purchases received"** only (date, vendor, item, quantity; never prices, payments, orders or
  customers). Rule `PAGE_VIEW_ROLES` / `pageViewIn` (`packages/types`); never works there, never its alerts; tile view
  `purchases` (counts only).
- A user can hold **more than one role** (e.g. lab technician AND store keeper in a small plant). tenant_admin
  is a role in `users`/`user_roles`, not a separate account type.
- Login: plant users log in with **plant code + username + secret**. Staff use a 6-digit **PIN**; anyone holding
  tenant_admin uses a **password** (min 10 chars). New users get a random temporary PIN/password (shown once to
  whoever created them) and must replace it at first login. tenant_admin creates staff, edits their details
  (name, mobile, email, roles) and resets their PINs; super_admin creates owners and can see/edit any user of any
  plant (including username) and reset anyone's PIN/password. A reset is always temporary (typed by the admin or
  random) and must be replaced at next login. super_admin logs in separately (email + password).
- Enforce all of this on the SERVER in every module, not only in the platform UI.

## Login and launcher flow
1. User logs in once, on the main PlantOps platform (shared login).
2. Platform checks: modules enabled for this tenant (set by super_admin) + this user's roles.
3. Launcher shows only the module tiles this tenant+roles are entitled to (owner sees read-only summary tiles
   for all enabled modules + locked tiles for modules not enabled; staff see only the working module(s) their
   roles give them).
4. Clicking a tile sends the user to that module's own URL with a **one-time handoff code** (never the token
   itself in the URL). The module exchanges the code server-to-server with the platform for the SSO token.
5. Each module app verifies the token and independently enforces role checks. Never trust platform tile-hiding
   as the only access control.
6. **Staff use modules directly from their phones.** A module's own URL (home-screen icon) works without the
   launcher: a module with no session sends the user to the platform (`/sso/start?module=<id>`), which returns
   them with a one-time code — straight away if already logged in, after the login screen if not.
7. **Single-module staff skip the launcher** and land directly in their module. Multi-role staff and owners see
   the tile screen.
8. Owner dashboard tiles show the same data staff enter — read live from each module's summary endpoint when the
   dashboard opens/refreshes. Never a copy.

**SSO token (the single source of truth for its contents):** JWT (EdDSA / Ed25519, header `kid`) with
`iss` ("plantops-platform"), `aud` (the one module it is for), `iat`, `exp` (15 min), `jti`, `tenant_id`,
`user_id`, `roles[]`, `enabled_modules`. Modules verify with the platform's public key
(`/.well-known/jwks.json`) only, so a module can never mint tokens. The module then keeps its own session for up
to one shift (12 h) and re-checks `GET /api/m/tenants/:tid/users/:uid/status` every 5 minutes, so a disabled user
or removed role loses access within ~5 minutes.

**Other platform-signed tokens** (same key, never accepted as a login: they carry `purpose` and no
`user_id`/`roles`; `verifyToken` rejects anything with `purpose`):
- **Summary request** (built, Phase 2): `purpose: "summary"`, `tenant_id`, `view` ("owner" | "staff" | "desk"),
  `aud` = one module, `exp` 60 s. Modules check it with `verifySummaryRequest` (`packages/auth`). `desk` (v0.23.0) is
  sent to a non-owner holding one of the module's `DESK_ROLES` (`packages/types`; Attendance: Office staff,
  Supervisor), who see the attendance numbers but never money; a module that doesn't know `desk` treats it like
  `staff`.
- **Support token** (built in Phase 3; Lab Records is the first module to accept it): super_admin opens one
  plant's module data read-only. One-time code like a user handoff → token with `purpose: "support"`, `tenant_id`,
  `super_admin_id`, `read_only: true`, `aud` = one module, `exp` 15 min. Modules accept it only through a
  `verifySupportToken`, refuse every write with it, and log each view in an audit trail the plant owner can
  see ("PlantOps support viewed Lab Records, 5 Oct 10:42").

**Launcher tiles (contract, Phase 2):** the platform calls `GET <module base_url>/api/plantops/summary` with
`Authorization: Bearer <summary request token>` (3 s timeout) whenever a launcher opens. The module answers
`{ "badges": [{ "text": "3 held today", "tone": "ok" | "info" | "warn" | "danger" }] }` (max 3 badges, 40
characters each). A timeout, error or bad answer shows "Numbers unavailable right now"; the launcher keeps
working. Nothing is stored. The request's `view` says whose tile it is (owner, staff, or `desk` for a module's
`DESK_ROLES`, v0.23.0).

**Plant look:** each plant's screens use its brand colour (Business details). `brandPalette()` in
`packages/ui` turns it into CSS variables (`--brand`, `--brand-hover`, `--brand-contrast`, `--brand-soft`,
`--brand-ring`), with dark text automatically on light colours. Modules get the colour and logo from
`GET /api/m/tenants/:tid/branding` (`fetchBranding`/`fetchLogo` in `packages/auth`). super_admin and login
screens stay PlantOps blue.

**Every module app must** (all in `packages/auth`, wired up once by `createModule()` in `packages/module-kit`;
`apps/lab-records`, `apps/document-store`, `apps/floor-stock`, `apps/complaint-box`, `apps/order-capture`,
`apps/attendance-salary` and `apps/job-applications` use it; Job applications lands logins on `homePath: "/applications"`
because its `/` is the public page):
`startModuleSession` at `/sso/callback`, keep the session with `sealSession`/`openSession` (own
`SESSION_SECRET`, ≥ 32 chars), call `refreshModuleSession` on every request (12 h shift, 5-min re-check,
15-min grace if the platform is unreachable), send users without a session to
`<PLATFORM_URL>/sso/start?module=<id>&next=<path>`, serve the summary endpoint, and link "Account" to
`<PLATFORM_URL>/home?launcher=1`. For the support view: `startSupportSession` at `/sso/support`, a separate
support cookie (`sealSupportSession`/`openSupportSession`), refuse every write with it, and log each page view
where the owner can see it. `apps/lab-records` is the reference module. Owner notifications (bell + phone) go
through `kit.notify(tenantId, input)` after the answer, never blocking the action (CLAUDE.md "Notifications").
**From day one (N5+):** a new module's phase plan lists its notification events (who receives each, text, link,
dedupe key, action or scheduled job, level, urgent or not), adds them to `NOTIFICATION_KINDS`, gives the module a
`notification_outbox` (+ `outbox_tenants()`) and `kit.retryOutbox()` in its jobs, and tests each event. The
prompt to add to a module phase is in `docs/notifications.md` ("N5+").

## Plans and limits (centralized)
- Central `tenant_plan` record per tenant: enabled modules + limits as flexible JSON. Limits are both
  platform-wide (e.g. max users across the plant) and per-module (storage, batches/month, etc.).
- SSO token stays small (see the token definition above) — it NEVER carries limits.
- Billing/renewals are handled manually (invoicing outside the app) in v1.
- Each module calls `GET /tenants/:id/plan` on the platform API, caches briefly, tracks its own usage, compares
  against the central limit.

## Multi-tenancy and deployment
- Default: all tenants share one database, isolated by `tenant_id` + Postgres row-level security.
- Row-level security rules:
  - One Postgres server; each app gets its own schema and its own database user. An app never reads another
    app's schema directly — it calls that app's API.
  - Apps never connect as the table owner (owners skip RLS); every tenant table uses
    `FORCE ROW LEVEL SECURITY`.
  - The current tenant is set with `SET LOCAL` inside each transaction, so it is safe with connection pooling.
- Two hosting options only:
  - **Shared (default, every plant):** all plants use the same tables in each app's schema (e.g. one
    Lab Records table for everyone), separated by `tenant_id` + RLS. Adding a plant adds rows, not databases.
  - **Dedicated (paid upgrade):** the plant gets its own full copy of PlantOps — its own database and app
    containers, optionally its own subdomain and branding. It runs the same code and the same release, set up
    only through environment variables (`MODE=dedicated`, its own `DATABASE_URL`, brand vars). It holds a single
    tenant, managed by a super_admin account on that copy.
- No "own schema inside the shared database" option and no per-request database-routing layer (`db_mode`).
  They add migration and maintenance work without real extra isolation.
- To keep Dedicated possible without building it now: every table keeps `tenant_id` (even in a dedicated copy),
  and nothing is hard-coded. The "move one tenant" tool (export one plant's data by `tenant_id` from Shared,
  import into a Dedicated copy) is built in Phase 10 (website + provisioning), only when a paying plant needs it.
- When a plant objects to Shared, first address the usual concerns: other plants cannot see their data (RLS),
  they can export their data if they leave, and where data is stored: Singapore (Railway) for now; India hosting
  later if a plant needs it. Offer Dedicated only
  if that's not enough.
- Containerized (Docker). Config via environment variables (DATABASE_URL, STORAGE_BUCKET, WHATSAPP_TOKEN,
  APP_DOMAIN, BRAND_NAME, BRAND_LOGO, BRAND_COLOR, MODE, ENABLED_MODULES).
- No customer-specific code/forks. Custom needs become config or feature flags.
- Backward-compatible, versioned migrations so all instances stay on one release line.

## Stack
- Next.js (React) + Tailwind, mobile-first PWA. No native app, no offline mode in v1.
- **Exception: the customer app **"Drop"** (name decided by the owner 2026-11-07) is a native Android app built with Capacitor** (owner,
  2026-11-07; React + Tailwind screens shipped inside the app, Play Store). For customers only: the platform and every
  staff module stay web apps / PWA, unchanged. It gets data only through a narrow customer API (never the database,
  plant login or SSO token). Plan: `docs/CUSTOMER_APP_PLAN.md`.
- Node.js + TypeScript backend, clean REST API per app (platform + each module).
- PostgreSQL, managed hosting. Hosting: Railway, Singapore region, one project (decided 2026-10-04 for low
  cost); India hosting later if a plant needs it. Public addresses: `app.bluemins.life` (platform),
  `lab.bluemins.life` (Lab Records), `docs.bluemins.life` (Document Store), `stock.bluemins.life` (Floor Stock),
  `complaints.bluemins.life` (Complaint Box), `orders.bluemins.life` (Order Capture), `attendance.bluemins.life` (Attendance),
  `jobs.bluemins.life` (Job applications, public); `bluemins.life` itself stays a static site on GitHub Pages, DNS at
  WordPress.com. Railway deploys the git branch `production` only (`main` never deploys). Running it:
  `docs/HANDBOOK.md`; setup steps: `docs/DEPLOY.md`; per-copy records: `docs/deployments/`.
- S3-compatible storage for documents/reports. PDF reports via Puppeteer or react-pdf.
- Scheduler for daily checks; alerts via WhatsApp Cloud API.

## Data rules (compliance-critical, Lab Records)
- Lab results are APPEND-ONLY. Edits create a new version with who/when/why; never overwrite or delete.
  Enforce this in the database too: the app's database user has no UPDATE/DELETE permission on lab result
  tables, not just a rule in app code.
- Every lab entry has a user ID and timestamp; records lock on submit.
- Pass/fail computed automatically against configurable limits per parameter.
- A failed test puts the batch ON HOLD, requires a corrective-action note, alerts the tenant_admin (WhatsApp),
  and blocks dispatch. A retest is a new entry; the failed one stays on record.
- Stock-out links to a batch where possible, so a failure can be traced back to material lots.

## Core platform tables (Phase 1)
`super_admins`, `tenants`, `tenant_plans` (enabled modules + limits JSON), `users`, `roles`, `user_roles`,
`tenant_profiles` (business details), `tenant_skus` (products).
tenant_admin is a role in `user_roles` (no separate `tenant_admins` table). Each module app owns its own tables.

## UX
- Mobile-first, big buttons, fast data entry. Hindi and Odia labels planned.
- Screens follow the approved mockups (launcher, lab records, floor stock, preventive maintenance).
- Sample limits (TDS, pH, turbidity) are placeholders; each plant sets its own.

## Prioritized build order (phases; finish and test each before the next)

**Why this order:** Lab Records is the compliance wedge plants will pay for first. Document Store comes next
(decided 2026-10-04 by the owner): expired licences and certificates (FSSAI, BIS, pollution board, lab
accreditations) are a compliance risk plants feel directly, and it needs no batch link. Floor Stock and Preventive
Management are the next-closest operational needs and both link to the batch record. AMC is a revenue add-on
that pairs naturally with Preventive Management. Attendance/Salary and Marketing Contacts are generic
small-business tools (not RO-specific) — deprioritized until the RO-specific modules are proven with paying
pilots.

1. **Platform core** — super_admin service, auth/roles, tenant registry with `tenant_plan`, SSO token issuance.
2. **Launcher** — role-and-plan-filtered dashboard, handoff to module URLs.
3. **Lab Records module** — batch log, tests, pass/fail, PDF report, failed-test flow, WhatsApp alert.
4. **Document Store module** — plant documents/certificates with name, certificate, expiry, authority, support
   contact, responsible person (a plant user); file upload stored on the server; renewal history kept;
   expiry reminders by email to the owner and the responsible person.
5. **Floor Stock module** — the plant's daily end-of-day count (today's production + closing stock of every
   item) replacing the staff's WhatsApp message; plant-defined sections and items; owner-set limits with
   low-stock email; sold / used worked out from the counts. Dispatch entries with the batch check come later.
6. **Preventive Management module** — assets, PM schedules, task completion, history.
7. **AMC module** — contracts, visit logs, renewals, invoicing (pairs with Preventive Management).
8. **Attendance & Salary module.** Version 1 (attendance only: QR scan + location check, own calendar, owner view
   and fixes) built **before Phase 6** (owner, 2026-10-15) and released as v0.18.0; plan and build prompts in
   `docs/ATTENDANCE_PHASE_PLAN.md`. Version 2 (**salary**: monthly salary ÷ 30, paid leave, overtime per person,
   advances, Salary tab with checking panel, mark paid, worker's own slip with permission) built and released as
   v0.20.0 (2026-10-17); plan `docs/SALARY_PHASE_PLAN.md`. Version 3 (salary extras, plan
   `docs/SALARY_EXTRAS_PHASE_PLAN.md`): Part A **per-day pay** v0.21.0 (2026-10-17); Part B **field-duty TA / DA and
   expense claims** with bill photos and owner approval v0.22.0 (2026-10-17). Weekly offs, holidays and leave requests
   come later.
9. **Digital Marketing Contact Management module.**

Also built ahead of Phase 6 (owner, 2026-10-17): **Job applications** (public job page + applicants), v0.25.0; plan and
build prompts in `docs/JOB_APPLICATIONS_PHASE_PLAN.md`.
10. **Website + dedicated-instance/tenant provisioning tooling.**

Plan each phase in detail only when you reach it — later phases will be shaped by what earlier ones actually
produce. Do not start a phase's detailed design until the prior phase's status note (below) is written.

## Working rules for Claude Code
- Start each phase in plan mode: read the code, propose a plan, wait for approval before editing.
- Ask before any change to the schema, permissions, tenant isolation, or the SSO token contents.
- Write tests with each feature: role access, tenant isolation (tenant A can never read tenant B), pass/fail
  logic, append-only behaviour, plan/limit enforcement.
- Never commit secrets. Use environment variables.
- Start WhatsApp Business verification and message-template approval early (during Phase 1–2); Meta's approval
  can take weeks and Phase 3 depends on it.
- Keep changes small and explain each in plain language; the owner is not a full-time developer.
- If a requirement here conflicts with a request, stop and ask.
- After completing a phase, add a dated "Status" note to this file: what was built, key decisions, what's next.

## Notifications (app bell + phone push): roadmap, approved by the owner 2026-10-11
**Why:** owners (and later staff) must hear about important plant events without paying for email, SMS or
WhatsApp, or setting them up. Existing email alerts stay as they are; notifications are added alongside.

**How it works (every phase):**
- **The platform owns one inbox** (`platform.notifications`, one row per recipient with its own read mark).
- **Modules only send events:** `POST /api/m/tenants/:tid/notifications` with module credentials and
  `{ kind, title (≤ 80), body (≤ 300), link (path inside the module), dedupe_key, exclude_user_id? }`.
  - **The platform decides who receives it** (N2): the plant's active owners (always) + the people the owner
    ticked for that module on Manage users ("Gets alerts") + `also_user_ids` (the people an event is about, e.g.
    the technicians of an approved batch), each re-checked at send time (active, this plant, works in the module
    via `roleWorksIn`), minus `exclude_user_id`. A module can never pick arbitrary people or reach another plant.
  - A module not enabled for the plant gets 403.
  - The same `dedupe_key` is stored once per person.
- **Where it shows:**
  1. a bell 🔔 with the unread count on the launcher after login (the login page itself can't know who is
     looking)
  2. a phone notification through **Web Push** when PlantOps (`app.bluemins.life`) is installed on the home
     screen. Web Push is free (the phone's browser push service delivers it). It needs `VAPID_PUBLIC_KEY`,
     `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` on the platform only (`pnpm push:keys` makes a pair). Without them
     the bell still works.
- Tapping a notification opens `/sso/start?module=<id>&next=<link>`, which goes through the normal login and
  handoff.
- Subscriptions live in `platform.push_subscriptions`; a phone is removed on logout or when the push service
  answers 404/410.
- **iPhone:** iOS 16.4+ and PlantOps added to the Home Screen first. Android works from Chrome. Push needs
  HTTPS, so phones are tested on the live copy, not the LAN address.
- **Modules call `kit.notify(tenantId, input)`** (`packages/module-kit`). It never throws; a failure is logged.
  Sending happens after the module's answer; if the platform can't be reached (or answers 5xx) the event waits
  in the module's own `notification_outbox` and the daily / evening jobs send it again (`kit.retryOutbox`, N4).
- **Each person chooses per kind** (N4): phone + bell / bell only / off on `/notifications` (`notification_prefs`;
  catalogue `NOTIFICATION_KINDS` in `packages/types`). Urgent kinds (ON HOLD, Form 3/4 FAIL, document expiry,
  locked out) are always on. Notifications older than 90 days are removed by `platform.purge_old_notifications()`
  in the platform's daily job (the app login has no DELETE on notifications).
- **Database:** migration `apps/platform/db/migrations/0009_notifications.sql`; both tables have `tenant_id` and
  FORCE RLS.
  - `platform_app` may SELECT / INSERT notifications and UPDATE `read_at` only.
  - `platform_app` may SELECT / INSERT / DELETE push subscriptions.
  - SSO token unchanged.

**Phases (finish and test each, add a status note, then start the next):**

**Full design, review findings and the build prompt for each phase: `docs/notifications.md`.**

**N1 (v1): the system + every Floor Stock event, to owners.**
- Platform:
  - inbox, module endpoint, bell + list on the launcher (mark read, mark all read, refresh every 60 s)
  - installable app (`manifest.ts`, `public/sw.js`, icons)
  - "Turn on phone notifications" card (with the iPhone hint); logout unsubscribes the phone
- Floor Stock (owners only; nothing is sent for the owner's own actions):
  1. **count saved**
  2. **count corrected** (with the reason)
  3. **low stock** (newly low items only, once per item per day, the same rule as the email)
  4. **check the count** (negative sold compared with the day before)
  
  Events 1–4 are **one notification per save**, titled by the most serious case.
  5. **count not done** at 8 pm IST: new `POST /api/cron/evening` + `.github/workflows/evening.yml` at 14:30 UTC,
     once per plant per day, only plants with items set up
  6. **setup changed by a store keeper / plant staff:** one per save action
- Release v0.7.0.

**N2: chosen people get alerts + Lab Records** (decided by the owner 2026-10-11).
- **Not all staff, only people the owner picks** (e.g. a manager): on Manage users → edit user, a tick box per
  module, "Gets <module> alerts". The owner can tick or untick anyone at any time; every change is audited.
  Needs a small platform table (alert recipients: tenant, user, module) with RLS (schema change, approved in
  principle; confirm the migration first).
- **Recipients** = the plant's owners (always; they can't be unticked, a per-event mute comes in N4) + the
  ticked people. The platform checks each ticked person: active, of that plant, and works in that module
  (`roleWorksIn`). Whoever did the action is still left out.
- A ticked person gets **the same events as the owner** for that module (Floor Stock: saved / corrected, low
  stock, check the count, not done at 8 pm, setup changes at bell level).
- A `/notifications` page on the platform for every user, plus a 🔔 link in each module's header (module-kit), so
  ticked staff who skip the launcher can turn push on.
- Lab Records (who gets which event is planned with the tick box: e.g. ON HOLD to owners + ticked lab leads):
  - **test failed → batch ON HOLD** (owner + lab leads; urgent; the main alert until WhatsApp is approved)
  - hold older than 24 h
  - batch waiting for approval
  - batch approved / rejected (to the technician who entered it)
  - result corrected (owner)
  - Form 1 due
  - no tests entered today

**N3: Document Store + platform events.**
- Document Store:
  - **expiry** at 30 / 7 / 1 days before, on expiry, then weekly (owner + responsible person; same schedule as
    the email)
  - "you are now responsible for …"
  - renewed / uploaded (owner)
  - storage near the plan limit
- Platform (sent by the platform itself, not through the module endpoint):
  - a staff member locked out after 5 wrong PINs (owner, with an unlock link)
  - PlantOps support viewed your data
  - module switched on / plan changed
  - plan renewal coming up

**N4: settings and reliability.**
- On / off per event type per user (e.g. keep "low stock", mute "count saved").
- The evening reminder time chosen per plant.
- A **retry outbox** in modules (in module-kit), so a notification isn't lost when the platform is briefly down.
- Notifications older than 90 days removed. This needs a DELETE grant, a permission change: ask first.

**N5+: inside each new module phase.** Every new module sends its own events with `kit.notify` from day one:
- Preventive Management: task due / overdue, done, breakdown reported
- AMC: contract expiring, visit due / done, invoice due
- Attendance & Salary: version 1 done in its own phase plan (v0.18.0): corrected, outside, no exit (owners only);
  version 2 (v0.20.0): salary review (owners, last day of the month), salary paid (the worker, only with "Can see own
  salary"); version 3 (v0.22.0): new claim (owners), claim decided (the worker only), storage (owners); v0.23.0:
  advance given (owners, phone), office fix (owners, bell), every IN / OUT (supervisors only, bell), not marked by the
  plant's hour (owners + supervisors, phone); leave request comes with that feature
- Marketing Contacts: follow-up due
- Job applications: done in its own phase plan (v0.25.0): new application (owners + ticked HR desk, bell), storage
  80 % / 95 % / full (owners only)
- Complaint Box: done in its own phase plan (v0.12.0): new, resolved, reopened, still open, updated, storage
- Order Capture: done in its own phase plan (v0.13.0): new order, delivered, cancelled

## WhatsApp bot integration (planned, owner 2026-10-20)
**Goal (shared with the bot repo `~/projects/order_handoff`):** a rules-first WhatsApp ordering and reorder flow for
Bluemins packaged water where **Order Capture is the order ledger** and the separate bot is only the conversation.
Steps R, 0–5, status, one prompt per step and the Insights list: **`docs/WHATSAPP_BUILD_PLAN.md`** (work from it).
Design and rules: `docs/WHATSAPP_CUSTOMER_COMMERCE_PLAN.md`. The bot side of the same goal (its Sheet / Redis
changes): the bot's `CLAUDE.md`.

**Rules for this work:**
- Built **generic, never Bluemins-only** ("no customer-specific code"): any plant could get a bot credential; the plant
  comes from server-side config bound to the credential, never from the WhatsApp message.
- The bot never touches PlantOps databases, sessions, module secrets or the SSO token. It gets **one narrow,
  rotatable credential** for an Order Capture bot API (server-to-server, rate-limited, audited).
- Staff-entered orders, amounts rules (plant staff / viewers see no amounts), notifications, CSV and the thank-you keep
  working unchanged. Order Capture keeps sending the delivery thank-you; the bot never sends a second one.

**Changes PlantOps needs, by step** (plan first; **ask** before any schema, grant, credential or Twilio change):
- **Step 0:** decide where the **area list** (served villages) and **consent** records live (Order Capture vs the bot),
  how a bot customer matches an Order Capture customer (`packages/module-kit/src/phone.ts`), and the bot credential
  design. Written to `docs/WHATSAPP_CONTRACT.md`. No code.
- **Step 2 (Order Capture, read-only):** bot credential (likely a new table or module-credential variant: **ask**);
  endpoints for customer context by phone (match, place, active products, the rate this customer gets, last delivered
  basket) and the product list. Tests: auth, tenant isolation, minimal fields, unknown phone.
- **Step 3 (Order Capture, write):** create-order endpoint reusing `src/server/orders.ts` (no second rule set):
  idempotency key, server revalidation, reference only after commit; orders marked as from WhatsApp (likely
  `source` + idempotency storage: **schema change, ask**); visible in the list, notifications, CSV and tile like any
  order.
- **Step 4 (Order Capture):** delivered event to the bot through an outbox (like `notification_outbox`), signed,
  retried, deduped by event id (**schema change, ask**); consent storage if Step 0 puts it here (**ask**).
- **Insights** (`docs/WHATSAPP_BUILD_PLAN.md` section 11): an owner-only "Customer insights" page in Order Capture
  after Step 3 (delivery time by area, cancellations, new vs repeat, reorder interval, pack mix, orders per village,
  lapsed list); group-level only, no individual scores. A **customer type** field (shop / household / office /
  institution) only after approval (**schema change**). Bot demand vs Floor Stock "Can make" only through module APIs.

## Status log

### 2026-10-03 — Phase 1: Platform core — complete
**Built** (`apps/platform` + `packages/{auth,db,types,ui}` + `apps/dev-module`, pnpm + Turborepo monorepo):
- Database (`platform` schema, migration `0001_platform_core.sql`): super_admins (+ sessions), tenants,
  tenant_plans, users, roles, user_roles, modules (registry: URL + client-secret hash), sessions,
  sso_handoff_codes, audit_log (append-only).
- Row-level security: FORCE RLS + `tenant_isolation` policy on every plant-data table; three DB logins
  (`plantops_owner` migrations, `platform_app` plant requests with RLS, `platform_super` super_admin only);
  `withTenant()` in `packages/db`; queries without a tenant fail instead of returning all rows.
- Login (plant code + username + PIN/password), 5-try lockout for 15 min, forced change of temporary secrets,
  12 h sessions, per-IP login rate limit (in-memory, per instance), JSON-only mutations (CSRF protection).
- super_admin: create plant + plan + first owner in one step, edit plan, suspend/reactivate (logs everyone out),
  add owners, reset owner passwords, change own password; `pnpm super:set-password` for recovery.
- tenant_admin: add users (temporary PIN/password shown once), multi-role assignment, reset PIN, unlock,
  disable/enable; guards for `max_users` and "at least one active owner".
- SSO: one-time handoff code (60 s, single use, bound to one module) → server-to-server exchange with module
  credentials → EdDSA token; JWKS endpoint; module endpoints for user status and plan.
  `packages/auth` gives modules `verifyToken`, `canAccessModule`, `requireRole`, `exchangeCode`,
  `fetchUserStatus`, `fetchTenantPlan`.
- Screens: plant login, change PIN/password, user management, super_admin plants list / plant detail / change
  password, home page with simple "Open <module>" buttons for the modules the user may open (replaced by the
  Phase 2 launcher tiles).
- `apps/dev-module`: **development-only placeholder modules** (Lab Records on :3001, Floor Stock on :3002) that do
  the real module-side SSO steps — exchange code, verify token via JWKS, check access, own session cookie, live
  status re-check. Replaced by the real modules from Phase 3; never deployed.
- Tests: 86 passing (`pnpm test`, real Postgres test database) — tenant isolation at DB and API level,
  role access, login/lockout/sessions, SSO handoff/exchange, token rejection (expired, tampered, wrong module,
  unsigned, HS256, foreign key), remote JWKS, modules listed per user.

**Verified end to end (2026-10-03, real HTTP against `pnpm dev`):** plant `002` (SAMPLEAQUA, Lab Records +
Floor Stock) created by super_admin in the UI → owner Sujata replaced her temporary password → added Atharv
(lab technician + store keeper) → Atharv set his PIN → opened Lab Records and Floor Stock through the one-time-code
handoff (26/26 checks: no token in URL, reused code refused, Preventive Mgmt refused because it isn't in the plan,
direct module link without login shows the login prompt, a Lab Records token is refused by Floor Stock, a
tampered token is refused, owner gets read-only access). `scripts/sso-smoke.sh` passes for both modules. All
links (:3000 login, /super/login, :3001, :3002) answer 200 from both WSL and the Windows side.

**Key decisions:** monorepo; plant code identifies the plant at login; Lab Records owns batches; Shared or
Dedicated hosting only (no per-tenant schema, no `db_mode` routing); standard JWT claims added to the token;
local dev uses the machine's Postgres (`scripts/setup-local-db.sh`) because Docker isn't installed.

**Not yet verified:** Dockerfile (no Docker on the dev machine); access from a phone (needs a deployed address or
LAN setup — `localhost` links only work on this computer); real module apps (only the placeholder exists).

### 2026-10-03 — Phase 1 additions: business details, products, user editing — complete
**Built** (migrations `0002_business_details.sql`, `0003_sku_units_per_pack.sql`; `src/server/business.ts`):
- **Business details** (`tenant_profiles`, one row per plant): logo stored in the database (PNG/JPEG/WebP
  ≤ 300 KB, type checked by its first bytes, never SVG), brand color `#rrggbb`, description,
  address/city/state/PIN code, phone. The owner edits them at `/admin/business`. super_admin can fill them in
  when creating a plant and edit them on the plant page. Any plant user can load the logo
  (`/api/business/logo`).
- **Products (SKUs)** (`tenant_skus`): name, optional SKU code (unique per plant), `volume_ml` = size of ONE
  bottle/jar, `units_per_pack` (1 = single; e.g. 24 for a case of 24 × 500 ml), pack type, active/inactive.
  No DELETE grant, so products are made inactive, never deleted. SKUs live in the platform. Modules (Floor
  Stock) will store `sku_id` as a plain reference, like `batch_id`. A module read endpoint for SKUs is still
  to add (Phase 4).
- **Plant code and usernames: super_admin only.** `PATCH /api/super/tenants/:id {code}` (open sessions stay)
  and `PATCH /api/super/tenants/:id/users/:userId {username}` (that user is logged out). The database enforces
  this: `platform_app` has column-level UPDATE on `tenants (name, updated_at)` only, so the owner can rename the
  plant but not change its code or status.
- **User details after creation:** the owner edits name, mobile, email, roles and status, and resets a
  PIN/password with a typed or random **temporary** value (`POST .../reset-secret {secret?}`; must be replaced
  at next login). super_admin does the same for any user of any plant, plus the username. Both use the same
  `applyUserUpdate` / `applySecretReset`, so the rules are identical: max users, keep one active owner, and
  PIN↔password when the owner role is added or removed. This replaced the owner-only
  `admins/:userId/reset-password` route. Secrets are never written to the audit log.
- **Branding for modules:** `GET /api/m/tenants/:tid/branding` (name, brand_color, logo_url) +
  `/api/m/tenants/:tid/logo`, module credentials required. The SSO token is unchanged.
- Both new tables have `tenant_id` + FORCE RLS (covered by the guard test). Every change is audited.
- Tests: 137 passing (platform 128, auth 9). Verified over HTTP on `pnpm dev` (plant `002`: business details,
  logo, SKUs, user edit/reset, module branding with Lab Records' credentials).

### 2026-10-03 — Phase 2: Launcher — complete
**Built:**
- **Launcher** `/home` per the mockups: greeting, plant name/logo, tiles in 2 columns, plan summary card
  (owner only). `GET /api/launcher` (tiles from `decideTiles`/`landingFor` in `src/server/launcher.ts`);
  each tile loads its own numbers from `GET /api/launcher/summary/:module`. Tile states: open, off
  (module switched off or not set up), locked ("Not enabled" / AMC "Add-on service", owner only).
- **Single-module staff skip the launcher** (straight into their module); `?launcher=1` shows it anyway (the
  module's "Account" link).
- **Direct links for phones:** `GET /sso/start?module=<id>&next=<path>` → module with a one-time code, or
  login first (`/login?next=`, also through first-login PIN change), or `/sso/blocked` with a plain reason.
  `safeNext()` only allows same-site paths (no open redirects).
- **Module session helper** in `packages/auth/src/session.ts` (+ `verifySummaryRequest`, `fetchBranding`,
  `fetchLogo`, `PlatformRequestError`); `apps/dev-module` rewritten on it (12 h session, 5-min re-check,
  summary endpoint, plant colour + logo, Account link).
- **super_admin Modules** `/super/modules`: URL (http(s) origin only), new client secret shown once (old one
  stops at once), switch off/on for all plants; audited. Migration `0004_modules_admin.sql` grants
  `platform_super` UPDATE on `modules (base_url, client_secret_hash, status)` only.
- **super_admin Plant dashboard** `/super/dashboard`: plant drop-down → that plant's owner tiles with live
  numbers + plan card, in the plant's colour, read-only.
- **Plant brand colour** on all plant screens (root layout reads the session server-side; `/super` layout
  resets to PlantOps blue).
- **Phone testing:** `pnpm dev:lan` (listens on all addresses), `pnpm lan:urls` (prints the Wi-Fi addresses
  to use), `allowedDevOrigins` from `PLATFORM_URL`. Needs WSL mirrored networking (README).
- Tests: 193 passing (platform 168, auth 25): tile rules per role, live numbers incl. module error/junk/slow,
  token separation, `/sso/start`, `safeNext`, Modules screen (URL rules, secret rotation, switch off),
  dashboard, session helper with fake clock, brand palette.

**Verified end to end (2026-10-03, `pnpm dev`):** owner Sujata (002) sees 2 open + 4 locked tiles (AMC
add-on), plan card and live placeholder numbers in plant colour #0e7490; Atharv sees 2 tiles, no plan;
opening `http://localhost:3001/` without a session → platform login → back into Lab Records with a 12 h
session, plant name and colour; reused code refused; super pages stay blue (20/20 checks).

**Verified on a real phone (2026-10-03):** WSL mirrored networking + `hostAddressLoopback`, app on
`http://192.168.1.2` (`pnpm dev:lan`); new lab user `002`/`1111` logged in from the phone, set own PIN and went
straight into Lab Records (single-module skip). Windows side reaches all three ports.

**Not yet verified:** Dockerfile. `next build` passes.

**Next — Phase 3 (Lab Records):** real module app in `apps/lab-records` built on the helpers above; its own
schema with append-only lab results; batch log, tests, pass/fail, failed-test flow, PDF, WhatsApp alert
(start Meta verification now if not done); summary badges ("3 held today"); support view (support token);
module SKU read endpoint for Floor Stock later (Phase 4).

### 2026-10-04 — Phase 3: Lab Records — complete
**Built** (`apps/lab-records` on :3001, Next.js 16; module notes in `apps/lab-records/NOTES.md`):
- **Own database section and login:** schema `lab_records`, login `lab_app` (`scripts/setup-lab-db.sh`), 11
  tables, all with `tenant_id` + FORCE RLS. Migrations `0001`–`0003`; `0003` adds `lab_tenants()`, which gives
  the daily job plant ids only.
- **Batches:** status pending → on_hold → approved / rejected, with a full event history. Products come from the
  platform.
- **Daily tests:** each plant chooses its checks and limits. Automatic pass/fail; the limit is copied into every
  result.
- **FSSAI Forms 1–4** from `refeDocs/sheets/FSSAI STI Forms.xlsx`, defined once in `src/lib/forms.ts`:
  - Form 1 has 16 fixed parameters and "tested at" (in-house or outside lab).
  - Forms 2–4 hold the sheet's columns.
  - "Verified By" by the owner or a lab lead.
- **Append-only, enforced by the database:**
  - Saving creates version 1, locked; there are no drafts.
  - A correction is a new version with a required reason (also a database check).
  - A retest is a new entry.
  - `lab_app` has no UPDATE/DELETE on result tables.
- **Failed test:** the batch goes ON HOLD in the same transaction, even if it was already approved. Release
  needs a corrective note and a passing retest; failures are judged per parameter by the most recent result.
  Approve and Reject (final, with a reason) by the owner or a lab lead.
- **WhatsApp outbox:** owners + lab leads, through the WhatsApp Cloud API template when `WHATSAPP_*` is set.
  Until then alerts are recorded as "not set up yet".
- **Daily reminder job:** `POST /api/cron/daily` + `CRON_SECRET`. It covers holds older than 24 h and, from the
  25th, a missing Form 1. At most once per plant per day.
- **Tile badges:** on hold, awaiting approval, Form 1 due, tests today.
- **Search;** the plan **history window** `limits.modules.lab_records.history_months` (hidden, never deleted);
  the **owner's full CSV export**, with formulas neutralised.
- **Print-ready registers** in the sheet layout (A4 landscape) for any date range, plus a **batch report**
  (portrait). The browser prints or saves as PDF; there is no Puppeteer.
- **Support view:**
  - Platform: migration `0005_lab_lead.sql` and `0006_support_handoff.sql` (one-time code →
    `purpose:"support"` token, exactly as defined above).
  - `packages/auth`: `verifySupportToken` and `startSupportSession`.
  - Module: read-only in both the proxy and the server guards; every page view is logged; the owner's
    "Support access" page lists them.
- **Platform additions:**
  - role `lab_lead`
  - `display_name` in the status re-check
  - `GET /api/m/tenants/:tid/alert-contacts` and `/skus` (SKUs moved up from Phase 4)
  - "Lab Records history" field on the plan screen
  - "Open … (read-only)" on the super_admin dashboard
  - `apps/dev-module` no longer serves lab_records
- **Tests: 327 passing** (platform 184, auth 32, Lab Records 111), covering:
  - append-only refusals (13 statements refused for `lab_app`)
  - isolation and the FORCE RLS guard on every table
  - pass/fail boundaries and the role matrix
  - the full hold → release → approve story
  - WhatsApp against a fake server
  - the daily job, Forms 1–4, verification, search, history window, export and printing
  - support read-only and logging

**Key decisions (with the owner, 2026-10-03):**
- **Lab lead** role: a technician who can also approve.
- **Print-ready pages, no server PDF.**
- **Owner + lab lead set limits.**
- **Saving submits and locks.**
- **Search lives inside the module.**
- **History limited by plan, never deleted.**
- **Rejected status.**
- **Hold age + daily reminder.**
- **Form 1 "tested at" + "Form 1 due".**
- The support token carries no name; the owner's log says "PlantOps support".

**Verified on `pnpm dev` (2026-10-04, plant 002):**
- Login through PlantOps from PC and phone. The login callback now redirects with a relative URL: it had been
  sending phones to `0.0.0.0`.
- Batches, daily tests and corrections; technician refused owner actions.
- Forms 2/4 saved.
- Tile numbers.
- Daily job run.
- Form 1 and Form 2 rendered to PDF through headless Chrome and compared with the sheet: same columns, same order.
- Support view through the real platform exchange: read-only, logged, Exit back to the dashboard.

**Not yet verified:**
- Owner and lab lead clicks on the live app. I don't have the owner and super_admin passwords; tests cover them.
- Real WhatsApp sending: waiting for Meta approval.
- Docker images: `apps/lab-records/Dockerfile` added, not built (no Docker on this machine).
- Any real deployment.

**Next — Phase 4 (Document Store)**, inserted by the owner on 2026-10-04; Floor Stock moves to Phase 5.
**Then Phase 5 (Floor Stock):** a real module in `apps/floor-stock` built like `apps/lab-records`:
- items, stock in/out, reorder alerts
- stock-out linked to a batch
- design the module-to-module batch lookup (Floor Stock asks Lab Records whether a batch is approved; how a
  module proves who it is to another module)
- its support view

### 2026-10-04 — Phase 4: Document Store — complete
**Built** (`apps/document-store` on :3003; module notes in `apps/document-store/NOTES.md`):
- **Platform:**
  - module `document_store` + role `document_keeper` (migration `0007_document_store.sql`)
  - `AlertContact.email` in `alert-contacts`
  - plan limit `limits.modules.document_store.storage_mb`; the plan screen's module limits are now one list
    (`MODULE_LIMIT_FIELDS`)
  - support button on the dashboard
- **`packages/module-kit`** (new): `createModule({ moduleId, label, env })` gives:
  - credentials / keys and the branding / products / plan / contacts caches
  - user and support cookies, `currentSession()`, the proxy
  - the standard routes: callback, support, logout, support-exit, plant logo
  - `handle` / `handleUpload` / `readJson`, `orNotFound` / `orHidden`, CSV, date formats
  
  **Lab Records moved onto it** with its 111 tests unchanged. `scripts/setup-module-db.sh` sets up any
  module's database login and `.env` lines.
- **Document Store:**
  - schema `document_store`, login `doc_app`; 6 tables with `tenant_id` + FORCE RLS; append-only (no DELETE;
    UPDATE only on documents' status / responsible and reminders' status)
  - documents with versions (initial / renewal / correction, reason required) and files that are never replaced
  - upload checks: PDF / JPEG / PNG / WebP by content, ≤ 10 MB, raw body (CSRF-safe), plan storage limit
  - storage: local disk, or S3-compatible (SigV4, no SDK) when `STORAGE_BUCKET` is set
  - downloads checked per plant
  - responsible person = an owner or document keeper from the platform
  - documents table with expiry status, filters, search and the last reminder per row; cards on phones
  - document page: renew, correct, change responsible, archive / restore, version history, reminder log
  - owner CSV export and ZIP bundle of the manifest plus all version files; support view read-only, with page
    **and file** views logged
  - English / Hindi / Odia interface language selector, saved as an HTTP-only browser preference (no schema change)
- **Email reminders:**
  - stages: 30 / 7 / 1 days before, on expiry (or the first run up to 6 days after), then weekly
  - each sent once per version, stage and person; a renewal restarts the schedule
  - to the owners + the responsible person, one email per person per run
  - SMTP via nodemailer; pending reminders retry after setup, including old rows marked "Email is not set up yet"
  - daily job `POST /api/cron/daily` + `CRON_SECRET`
- **Tile:** expired / expiring soon / total.
- **Tests: 411 passing** (platform 187, auth 32, Lab Records 111, Document Store 81), covering:
  - append-only refusals (10 statements) and isolation, plus the FORCE RLS guard
  - file type / size / storage-limit checks
  - reminder stage boundaries, once-only, grouping, failures
  - the fake-S3 round trip, the support view, upload route, SMTP transport, language preference and ZIP export

**Key decisions (with the owner, 2026-10-04):**
- Document Store inserted as **Phase 4** (Floor Stock → 5).
- **Email** reminders.
- Responsible = **plant user**.
- **Keep renewal history.**
- **Document keeper** role.
- **30 / 7 / 1 / 0 + weekly.**
- **PDF / photos ≤ 10 MB + plan storage limit.**
- **Extract the module kit before building it.**

**Verified on `pnpm dev` (2026-10-04):**
- Document Store runs on :3003 and reaches its database.
- Without a session → PlantOps login; an upload without a session → 401.
- The owner switched it on for plant 002 and made Techno a document keeper. Atharv (no role) is sent to "no
  access" and has no tile.
- Lab Records still works on the kit (live login, pages, logout).

**Not yet verified:**
- **Adding / renewing a document with a real file in the browser**, as Techno or Sujata. The server side is fully
  tested; nobody has done it on screen.
- Live email: no SMTP settings are configured; an account and recipient email addresses are still required.
- Real S3 bucket and a safe copy of existing volume files (setting `STORAGE_BUCKET` does not migrate them).
- The GitHub Actions daily workflow never ran until 2026-10-04: `daily.yml` was invalid YAML (an unquoted `run:`
  line containing `: `), fixed with `run: |`. The first successful run still needs to be checked in GitHub.
- Docker images (Dockerfile added, not built).
- Any real deployment.

### 2026-10-04 — Phase 4 follow-ups
- Added owner-only ZIP export with a CSV manifest and all version files; export is audited.
- Added English / Hindi / Odia interface selection. Reminder email language remains English until per-recipient
  preferences are supported.
- SMTP transport is tested against a local SMTP server. Reminders now stay pending when SMTP is unconfigured and
  retry when it becomes available.
- Real SMTP delivery and real-bucket verification remain deployment tasks requiring provider accounts. Do not
  switch the shared service to S3 until its existing volume files have been copied and verified.
- Tests: 81 Document Store tests pass; `typecheck` and production `build` pass.


### 2026-10-04 — Phase 5: Floor Stock — design approved, build starting
Full design: `/home/rocky/.claude/plans/hidden-marinating-pelican.md`; the module notes go into
`apps/floor-stock/NOTES.md` when it is built.

**What it replaces:** staff send a WhatsApp message every evening with today's production and the closing stock of
everything in the plant. Sales happen during the same day, so the stock figure is the **closing count at the end of
the day**.

**Decided with the owner (2026-10-04):**
- **Version 1 has the daily count only.** There are no stock in/out or dispatch entries yet. The app works out:
  - **Sold** = previous closing + today's production − today's closing, per finished product. A negative result
    is flagged "check the count".
  - **Used** = previous − today, per material. A rise is shown as "received (calculated)".
  - Nothing calculated is stored.
- **One count per plant per day**, for today or yesterday only:
  - It is pre-filled from the last count.
  - It locks on submit.
  - A correction is a new version with a reason.
  - It is append-only, enforced by the database (no UPDATE / DELETE on counts).
- **Sections and items are the plant's own:** each plant (tenant) configures its own list; nothing is shared
  between plants.
  - Configured in Floor Stock's **Sections & items** screen (the module owns the data). The owner reaches it
    from the dashboard through a "Set up sections" link on the Floor Stock tile. This is a small platform
    launcher change (a per-module setup path in `apps/platform/src/lib/modules.ts`), with no database change.
  - The owner can add a new section at any time. Owner and store keeper can add a new item to any section, and
    edit items.
  - Sections and items are switched off, never deleted.
  - "Hotel room" is a section; there is no separate location setting.
- **Finished-goods sections:** every finished product appears in both *Today production* and closing stock.
  Items link to platform products (`sku_id`).
- **Each item has:**
  - a main unit and an optional second number: labels as bundle + count, returnables as good + damaged
  - several lines per item, each with a free-text remark (usually a party name)
  - decimals allowed
- **Limits:**
  - Only the owner sets an item's limit; a blank limit never alerts. The server checks this; the database cannot
    tell owner from store keeper.
  - **Only the owner may switch off an item that has a limit**, so a shortage can't be hidden by switching the
    item off. Renaming or moving an item keeps its limit.
  - **Sections are owner-only:** add, rename, re-order, switch off.
  - **Only the owner may move an item to another section.** A store keeper picks the section when adding an
    item, but can't move it afterwards.
  - Every setup change (item, section, limit, on/off) is audited and shown to the owner in a **"Recent changes"**
    list on the Floor Stock screen.
  - Below the limit → an **email to the owners on submit**, once per item per day (same email service as
    Document Store), plus a **red tile badge**.
  - Store keepers are not emailed.
- **Returnable items** (20 L jar, jerry can, chiller jar, dispensers) are counted in the plant only. Who holds
  them comes later.
- **First start:** a new plant is offered a **generic template**: the 5 sections below with common RO-plant
  items, with finished goods filled from that plant's own products. The owner can edit it or skip it. Nothing
  is plant-specific in code.
- **Plant 002's own list** (entered through the screens, not code):
  1. Today production
  2. Finished goods closing stock (9 products)
  3. Raw material (empty bottle packets per product)
  4. Consumable (caps, stickers, labels per product, filters, roll, dosing chemicals, inkjet, ring, tap)
  5. Returnable items
- **Tile:** "Today's count not done" / "Counted 6:40 pm", "N items low", "Made N box".
- **"Copy as WhatsApp message"** during the switch-over.
- **Owner CSV export.**
- **Support view** read-only and logged.
- **No platform database change:** module `floor_stock` and role `store_keeper` already exist.

**Build steps:**
1. ✅ (2026-10-04) Schema `floor_stock` + login `stock_app` (`./scripts/setup-module-db.sh floor_stock stock_app
   STOCK 3002`). Migration `apps/floor-stock/db/migrations/0001_floor_stock.sql` is applied to dev + test. The
   checks were run by hand as `stock_app`: no plant → refused; plant B sees 0 of A's rows and cannot write A's;
   8 edits / deletes of counts and setup rows refused; second count per day, correction without reason and a
   negative qty refused; rename, limit and correction with reason allowed. The checks become automated tests in
   step 7.
2. ✅ (2026-10-08) App `apps/floor-stock` (:3002) on the module kit; `apps/dev-module` no longer serves
   floor_stock (or document_store). Checked over HTTP: health, platform login redirect, 401 for APIs.
3. ✅ (2026-10-08) Sections & items screen (`/setup`) with the owner-only rules, generic starter list (sizes not
   repeated when the product name has them), owner tile link "⚙ Set up sections" (`setup` in
   `apps/platform/src/lib/modules.ts`), staff tile text "Daily stock count". Store keepers may also re-order
   items within a section. 34 Floor Stock tests. Not yet clicked through on screen by the owner.
4. ✅ (2026-10-08) Daily count screen (`/count`): today or yesterday (India date), closing stock pre-filled from
   the latest version of the last count, production empty, several lines per item with remarks, submit locks,
   correction = next version with a reason (≥ 3 chars), a correction based on an old version is refused (409),
   "Copy as WhatsApp message" on the day page. Corrections are also limited to today / yesterday.
5. ✅ (2026-10-08) Views: home (today / yesterday status, low stock of the newest count), day page `/day/<date>`
   (compared with the day before only: Sold / Used / received, "check the count", "no count on <date>",
   "unit changed: not compared", old versions), History by date and by item, Recent changes (owner + support),
   owner CSV (every version, audited). Owner and store keeper (and support) see the day views; CSV owner only.
   70 Floor Stock tests. Not yet clicked through on screen with real counts (plant 002 has no sections yet).
6. ✅ (2026-10-08) Tile badges + low-stock email (owners only, once per item per day; mail sender moved into
   `packages/module-kit`, Document Store's 86 tests unchanged); daily job `POST /api/cron/daily`; GitHub step.
7. ✅ (2026-10-08) 87 Floor Stock tests (see the status note below).
8. ✅ (2026-10-08) NOTES, Dockerfile, deploy docs and `scripts/add-railway-module.sh`; v0.6.0 live at
   `stock.bluemins.life`.

**Later:**
- dispatch entries with the Lab Records batch check (a held batch must never be dispatched)
- the module-to-module batch lookup
- purchases
- a party list
- Hindi / Odia screens
- **Long-term idea (owner, 2026-10-04):** general godown stock management for any material. It would add several
  godowns with transfers, a stock in/out ledger, suppliers, and optionally rates and value. Keep the v1 design
  generic (free-text units, optional product link, no RO-only rules in code) so that this stays an addition and
  not a rewrite.

### 2026-10-08 — Phase 5: Floor Stock — complete, live (v0.6.0)
**Built** (`apps/floor-stock` on :3002; module notes in `apps/floor-stock/NOTES.md`):
- **Own database section and login:** schema `floor_stock`, login `stock_app`, 8 tables with `tenant_id` + FORCE
  RLS. Append-only counts: no UPDATE / DELETE on counts, versions and lines; nothing is ever deleted.
- **Sections & items** (`/setup`): each plant's own list, finished-goods vs stock sections, optional second number
  and product link, a starter list from the plant's products, and the owner-only rules (sections, limits, moving
  items, switching off an item with a limit), every change audited.
- **Daily count** (`/count`): today or yesterday, pre-filled closing stock, several lines with remarks, locked on
  submit, corrections as new versions with a reason; two people can't overwrite each other.
- **Views:**
  - home status
  - day page compared with the day before (Sold / Used / received, check the count, unit changed)
  - history by date and item
  - Recent changes
  - owner CSV
  - Copy as WhatsApp message
- **Low-stock email** to owners on submit, once per item per day; daily job retries; tile badges "Counted 6:40 pm"
  / "N items low" / "Made N box"; support view read-only and logged.
- **Platform:** "⚙ Set up sections" link on the owner's tile (`setup` in `apps/platform/src/lib/modules.ts`), staff
  tile text "Daily stock count". No platform database change; the SSO token is unchanged.
- **Shared:** mail sender in `packages/module-kit/src/mail.ts`. `apps/dev-module` serves only modules without an app.
- **Deploy:** Dockerfile, `scripts/add-railway-module.sh`, Floor Stock in `setup-railway-db.sh`, docs/DEPLOY.md
  "Adding a module to a running copy", daily workflow step (skipped until `STOCK_URL`).
- **Tests: 87 Floor Stock** (platform 187 and Document Store 86 still pass): isolation + FORCE RLS guard, the
  permission table, append-only refusals, count rules and concurrency, the arithmetic, views, CSV, WhatsApp text,
  email once-only / retries, tile badges, support logging.

**Decisions (2026-10-08, made while building; owner may change them):**
- Store keepers may re-order items within a section.
- Corrections are limited to today / yesterday, like new counts.
- Sold / Used compare with the calendar day before only.
- The store keeper sees Sold / Used and low stock too; CSV and Recent changes are owner-only (support read-only).
- If the platform can't be reached when a count is saved, the count is saved but no email is queued for it.

**Verified on `pnpm dev` (2026-10-08, plant 002):** health, platform-login redirect, 401 for APIs without a
session. Every screen rendered for Sujata (owner) and Atharv (store keeper) through a session signed with the
module's key and re-checked live against the platform. Store keeper refused `/changes` and the CSV.

**Live on the shared copy (2026-10-08, v0.6.0, `production` = `d248f3a`):**
- `./scripts/add-railway-module.sh shared floor_stock stock_app STOCK 3002 stock.bluemins.life` created the
  `stock_app` login, ran the migration and registered only Floor Stock with the platform.
- New Railway service `floor-stock` (Dockerfile built by Railway, so the image works), no volume (no files).
- DNS: `stock` CNAME + `_railway-verify` TXT at WordPress.com; HTTPS issued about 20 minutes after DNS.
- Checks passed:
  - `/health` with the database OK on all four apps
  - Floor Stock without a session goes to the PlantOps login
  - APIs refuse without a session, the tile without the platform's ticket, the daily job with a wrong secret
  - platform, Lab Records and Document Store redeployed without problems
- Record: `docs/deployments/shared.md`.

**Not yet verified:**
- A real count on screen, locally or live: no plant has sections yet, and nobody has entered a count in the browser.
- Live low-stock email: `BREVO_API_KEY` / `MAIL_FROM` on `floor-stock` are to be checked with a test limit.
- The daily job's Floor Stock step: GitHub variable `STOCK_URL` to add, then "Run workflow".
- super_admin → Modules shows `https://stock.bluemins.life` (it was registered by the script).

**Update 2026-10-11:** real counts on the live copy (plant 001: Bindu's count + correction, notifications to the
owner); the Daily jobs Floor Stock step is green; the launcher tile shows live numbers (so the module address is
right). **Low-stock email:** not set up, by the owner's choice (2026-10-11): Floor Stock alerts go through app
notifications (bell + browser / phone push); the email code stays and does nothing without Brevo.

**Next:**
1. The owner tries it live: switch Floor Stock on for a plant, give a store keeper the role, set up sections from
   the starter list, enter a count on a phone, and test a low-stock email.
2. Then Phase 6 (Preventive Management), planned in plan mode, or dispatch entries with the batch check if the
   owner wants Floor Stock finished first. Pending items for Floor Stock are listed in `apps/floor-stock/NOTES.md`.

### 2026-10-08 — Plant staff role — live (v0.6.1)
**Built** (commit `5f8450d`):
- Role `plant_staff`, label "Plant staff" (platform migration `0008_plant_staff.sql`, `module_id` null like
  tenant_admin). Decided with the owner: works in any enabled module **except Lab Records**.
- One rule for every app: `roleWorksIn()` + `PLANT_STAFF_EXCLUDED` in `packages/types`, used by `canAccessModule`
  and the platform's `alert-contacts`.
- Floor Stock: same rights as a store keeper. Document Store: same rights as a document keeper, and can be the
  responsible person. Lab Records refuses plant staff on its own server.
- Launcher: plant staff see a tile for each module they may open; with only one, they land straight in it.
- The SSO token is unchanged. Tests: platform 188, auth 36, Lab Records 111, Document Store 87, Floor Stock 88.

**Live (checked 2026-10-11):** v0.6.1 on the shared copy (`production` = `2b01230`), migration `0008` applied.
**Not yet done:** saving a user with the Plant staff role and using a module as that user, on screen.
**Update 2026-10-11:** plant 001's Kedar was saved with Plant staff + store keeper on the live copy and gets Floor
Stock alerts. A user with Plant staff **only** has still not been tried.

### 2026-10-11 — Nightly backups — live (v0.6.2), first run and practice restore OK
Decided with the owner: stay on Railway Hobby (no built-in backups) and run our own. `.github/workflows/backup.yml`
dumps the database with a new read-only login `plantops_backup` (SELECT only + BYPASSRLS; approved by the owner
2026-10-11) and each file-storing app copies its new files (`backupNewFiles` in `packages/module-kit/src/backup.ts`,
`POST /api/cron/backup`), all `age`-encrypted to one private Cloudflare R2 bucket. Dumps kept 30 days, files
forever. Only the public key is on servers / in GitHub. **New modules that store files** (Complaint Box, and Attendance's bill photos since v0.22.0; e.g. Complaint Box
photos) add the backup route and the five `BACKUP_*` variables. Setup checklist and restore: HANDBOOK.md
section 11. Tests: module-kit 12, Document Store 90.

### 2026-10-11 — Notifications N1: app bell + phone push, Floor Stock — live (v0.7.0, deployed 2026-10-11)
**Built** (design and later phases: `docs/notifications.md`):
- **Platform:**
  - migration `0009_notifications.sql`: `notifications` (one row per person, `level` push / bell, unique per
    module + `dedupe_key`; `platform_app` may only mark read) and `push_subscriptions` (unique per plant, so the
    same phone can be used in two plants)
  - module endpoint `POST /api/m/tenants/:tid/notifications` (recipients: active owners, minus whoever did it;
    403 if the module is off for the plant)
  - `GET /api/notifications`, `POST /api/notifications/read`, `/api/push` (key, turn on, turn off), `/n/<id>`
    (mark read → `/sso/start`)
  - `web-push` sender (24 h TTL; removes phones on 404/410; off without `VAPID_*`), `pnpm push:keys`
  - installable app: `manifest.ts`, `public/sw.js`, icons (Dockerfile now copies `public/`)
  - launcher: bell + list for owners, "Get alerts on this phone" card (iPhone install steps, blocked help,
    "Not now" for 7 days); logout turns the phone off first
- **Shared:** `NotificationInput` (`packages/types`), `sendNotification` (`packages/auth`), `kit.notify`
  (`packages/module-kit`, never throws).
- **Floor Stock:** one notification per save (low stock > check the count > corrected > saved), setup changed by
  staff (bell only), 8 pm "count not done" (`POST /api/cron/evening`, `.github/workflows/evening.yml`, migration
  `0002_counting_tenants.sql`: plant ids only, like `lab_tenants()`).
- **Tests:** platform 210, auth 36, module-kit 15, Floor Stock 103, Lab Records 111, Document Store 90; typecheck
  and production builds pass.

**Decisions (owner, 2026-10-11):** free app notifications instead of email / SMS / WhatsApp, alongside the
existing emails; shown on the launcher after login (not on the login page); owners only in N1; review fixes 1-3
(phones per plant, module in the dedupe key, bell-only level for setup changes).
**Made while building:** Floor Stock needed `counting_tenants()` because `stock_tenants()` lists only plants with
emails waiting.

**Verified on `pnpm dev` (2026-10-11, plant 002):**
- manifest, `sw.js` (no-cache) and icons served
- Floor Stock's real credentials → Sujata got the notification
- evening job reminded plant 002 once; a second run added nothing; wrong secret → 401
- launcher bell "2" and the list rendered in headless Chrome (alignment bug found and fixed)

**Not yet verified:** a real phone notification (needs HTTPS: test on the live copy, Android and iPhone),
including whether opening a notification on an iPhone asks for the login again (docs/notifications.md finding 4).

**Next:** deploy v0.7.0 (VAPID variables on `platform`, both migrations, `evening.yml`), test on phones, then
N2 (chosen people get alerts via a per-module tick box, + Lab Records) in plan mode.

### 2026-10-11 — Notifications N2: chosen people get alerts + Lab Records — live (v0.8.0, deployed 2026-10-11)
**Built** (release v0.8.0; v0.7.0 = N1 is committed `878e8aa` and tagged, neither deployed):
- **Platform:**
  - migration `0010_alert_recipients.sql` (`alert_recipients`: tenant, user, module, who ticked; FORCE RLS;
    `platform_app` / `platform_super` SELECT / INSERT / DELETE)
  - recipients = owners + ticked people + `also_user_ids`, each re-checked at send time (`notifyPlant` in
    `src/server/notifications.ts`)
  - "Gets alerts" tick boxes in `src/lib/user-form.tsx` (owner and super_admin; also on add user via the API):
    only enabled modules the person works in, 400 otherwise, ignored for owners, dropped on a role change,
    audited
  - `/notifications` page for everyone; launcher bell for everyone; turn-on card for owners and ticked people
    (`gets_alerts` in `/api/launcher`)
  - `GET /api/m/tenants/:tid/users/:uid/notifications/unread` for module headers
- **Shared:**
  - `NotificationInput.also_user_ids`
  - `fetchUnread` (auth); `sendNotification` now has a 5 s timeout
  - `kit.unread` (30 s cache) and `kit.notificationsUrl` (module-kit)
  - `NotificationsLink` (ui)
  - 🔔 in the Lab Records, Document Store and Floor Stock headers (not in support views)
- **Lab Records:** `src/server/notify.ts` (texts + 20:00 `runEvening`), wired into `entries.ts`, `approval.ts`
  and `reminders.ts` next to the WhatsApp outbox; `POST /api/cron/evening`; Lab Records step in `evening.yml`.
- **Tests:** platform 227 (+17 recipients / tick boxes / unread), Lab Records 125 (+14), module-kit 17,
  Floor Stock 103, Document Store 90, auth 36; typecheck and all four builds pass.

**Decisions (owner, 2026-10-11):**
- chosen people instead of all staff (not the older "module_staff" prompt)
- owners always receive
- ticked people get the same events as owners
- the technicians of a batch get approved / rejected even if not ticked
- lab leads only if ticked (WhatsApp unchanged)
- result corrected is bell only

**Made while building:**
- "ready for approval" fires when a pending batch has tests and nothing failing, once per round (again after
  each released hold)
- the hold notification leaves out whoever entered the failing test
- the tick boxes are sent only when the module list is known and the ticks changed, so a failed load never
  unticks anyone

**Verified on `pnpm dev` (2026-10-11, plant 002):**
- migration `0010` applied
- Sujata ticked Atharv (lab technician + store keeper) for Floor Stock; the edit form offered only Lab Records
  and Floor Stock
- a Floor Stock event reached Sujata + Atharv (2 recipients); the unread endpoint said 1
- Atharv's `/notifications` page rendered in headless Chrome
- test data, tick and sessions removed afterwards

**Not yet verified:**
- the module header bell in a real browser session
- Lab Records events end to end on `pnpm dev` (covered by tests)
- phones (needs the deploy)

**Next:** deploy v0.7.0 + v0.8.0 together (VAPID variables, migrations platform `0009` + `0010`, Floor Stock
`0002`, all four services), test on phones, then N3 (Document Store + platform events) in plan mode.

### 2026-10-11 — Notifications N3: Document Store + PlantOps events — live (v0.9.0, deployed 2026-10-11)
**Built** (release v0.9.0; v0.8.0 = N2 committed `fe2157e` and tagged; v0.7.0–v0.9.0 not deployed at the time, live since
2026-10-11):
- **Platform:**
  - migration `0011_platform_notifications.sql`: `notifications.module_id` nullable (null = a PlantOps event,
    link = platform page), unique `nulls not distinct` (Postgres 15+), `renewal_tenants()` (security definer:
    plant id + renewal date only)
  - `notifyOwnersDirect` (owners only, as `platform_app`, phones via `later()`, never throws)
  - `src/server/platform-events.ts`: lockout (`loginUser`), support opened (`createSupportHandoff`), module on /
    off and plan changes (`updatePlan`), renewal (`runPlatformDaily`)
  - `POST /api/cron/daily` on the platform (`CRON_SECRET`, new on the platform service); Platform step in
    `daily.yml` (`APP_URL`)
  - `NotificationInput.only_listed`
- **Document Store:** `src/server/notify.ts`; expiry notifications from `queueReminders` (newly inserted reminder
  rows only), responsible (`createDocument` / `setResponsible`), added / renewed (bell), storage 80% / 95%
  (`uploadFile`).
- **Tests:** platform 239 (+12), Document Store 102 (+12), Lab Records 125, Floor Stock 103, module-kit 17,
  auth 36; typecheck and builds pass.

**Decisions (owner, 2026-10-11):**
- expiry: one notification per document
- new / renewed: bell only
- plan renewal: 30 / 7 / 1 days before and on the day

**Made while building:**
- PlantOps events go to owners only (never ticked people)
- support opened is bell level
- a module switched on is a phone notification; off and other plan changes are bell
- storage warnings are keyed to the plan's MB, so a bigger plan re-arms them

**Verified on `pnpm dev` (2026-10-11):** migration `0011` applied; the platform daily job answers (wrong secret
401; no plant has a renewal date locally). Lockout, support and plan events: by tests only.

**Not yet verified:**
- the new events on screen
- phones (needs the deploy)
- Railway's Postgres version (must be ≥ 15)

**Next:**
- deploy v0.7.0 → v0.9.0 together: VAPID + `CRON_SECRET` on `platform`, `APP_URL` in GitHub; migrations platform
  `0009`–`0011` and Floor Stock `0002`; all four services
- test on phones
- then N4 (settings and reliability) in plan mode

### 2026-10-11 — Notifications N4: settings and reliability — live (v0.10.0, deployed 2026-10-11)
**Built** (release v0.10.0; v0.9.0 = N3 committed `cc68157` and tagged; v0.7.0–v0.10.0 not deployed at the time, live
since 2026-10-11):
- **Settings:**
  - `NOTIFICATION_KINDS` catalogue in `packages/types` (label, module, `urgent`, `bellOnly`)
  - platform migration `0012`: `notification_prefs` ('bell' / 'off'; no row = normal), applied in `withPrefs`
    for both `notifyPlant` and `notifyOwnersDirect`; urgent kinds ignore it; a choice never raises the level
  - `GET` / `PUT /api/notifications/settings` (own rows only; urgent, unknown or never-received kinds → 400)
  - settings section on `/notifications`; a Settings link in the bell list
- **Cleanup:** `platform.purge_old_notifications()` (security definer; the app login still has no DELETE on
  notifications), called by `runPlatformDaily`.
- **Floor Stock reminder hour:**
  - migration `0003`: `plant_settings.count_reminder`, 17:00–23:00 or off, no row = 20:00
  - owner-only `PUT /api/settings`; "Evening reminder" on `/setup`; audited `setup.reminder`
  - `runEvening` checks each plant's hour
  - `evening.yml` hourly at `30 11-17 * * *` UTC; Lab Records' `runEvening` waits for 20:00 (`NO_TESTS_HOUR`)
- **Outbox:**
  - `OutboxStore` + `kit.retryOutbox` in module-kit: kept only when unreachable / 5xx; given up after 10 tries or
    3 days
  - `notification_outbox` + `outbox_tenants()` in Lab Records `0004`, Document Store `0002`, Floor Stock `0003`;
    `src/server/outbox.ts` in each
  - retried at the start of the daily and evening jobs
- **Tests:** platform 250 (+11), Floor Stock 111 (+8), Lab Records 126 (+1, evening at 8 pm), Document Store 102
  (outbox check; the table-count guard is now 7), module-kit 19 (+2), auth 36; typecheck and all four builds
  pass.

**Decisions (owner, 2026-10-11):**
- three choices per kind
- always on: ON HOLD, Form 3/4 FAIL, document expiry, locked out
- reminder at whole hours 5–11 pm or Off
- cleanup through a database function (no DELETE grant)

**Made while building:**
- bell-only kinds (setup changed, result corrected, added / renewed, support viewed, module off, plan changed)
  offer just Bell / Off
- 4xx refusals and invalid input are not kept in the outbox

**Verified on `pnpm dev` (2026-10-11):**
- all four migrations applied
- Sujata set "Stock count saved" to Bell only; turning off ON HOLD was refused ("urgent and always on")
- the platform daily job ran the cleanup (0 old rows)
- the settings screen rendered in headless Chrome
- test setting and session removed afterwards

**Not yet verified:**
- a live platform outage and catch-up across real services (covered by tests)
- phones
- Railway

**Next:** deploy v0.7.0 → v0.10.0 together, test on phones. N5+ notifications come with each new module phase.

**Live (2026-10-11):** v0.7.0–v0.10.0 deployed together on the shared copy (record: `docs/deployments/shared.md`);
first real notifications for plant 001 the same day (desktop Chrome / Firefox). Android confirmed with the test push
(v0.11.1, 2026-10-11); iPhone not yet tested.

### 2026-10-11 — Floor Stock "Can make" — live (v0.11.0)
**Built** (release v0.11.0; design, mock-ups and build prompt: `docs/FLOOR_STOCK_CAN_MAKE_PLAN.md`; notes in
`apps/floor-stock/NOTES.md`):
- After every count (and correction), the Floor Stock **home page** and **day page** show how many boxes / bottles
  of each finished product the stock is enough for, and which material runs out first. Worked out when the page
  opens, never stored.
- **Owner-only setup on Sections & items:** "Contents" on raw material / consumables (1 packet = 25,000 g, damage
  %, labels' loose count) and "Recipe" on finished goods (what 1 bottle needs). Bottles per box from the PlantOps
  product. Store keepers see it read-only; audited in Recent changes.
- **Shared materials** (one preform for BM 1L and DM 1L) shown as one "make one OR the other" group with the
  shared total.
- **Database:** Floor Stock migration `0004_recipes.sql`, three **new** tables (`material_contents`, `recipes`,
  `recipe_lines`) with `tenant_id` + FORCE RLS, no DELETE. **No existing table changed.** Platform and SSO token
  unchanged.
- **Tests:** Floor Stock 146 (+35: 19 arithmetic with the owner's example, 16 database); the 111 earlier ones
  unchanged. Typecheck and build pass.

**Decisions (owner, 2026-10-11):** pieces / weight per counted unit; labels' second number = loose pieces; damage
allowance per material (preform 0.01%); owner sets it in Sections & items; OR group for shared materials; new tables
only.
**Made while building:** amounts at most 2 decimals (use g for small amounts); recipe measure must match the
material's contents and a contents change that would break a recipe is refused; nothing shows until a recipe exists;
the Recipe panel puts each material on its own row (names were cut off on phones).

**Verified on `pnpm dev` (2026-10-11, plant 002):** owner set Contents and Recipes through the real API (store
keeper refused, no session 401); a count by Atharv showed SampleAqua1L up to 116 box / SampleAqua 500ml up to 104 box
sharing Screw cap blue (2,500 bottles), as worked out by hand; a correction changed it and the old version kept its
numbers; Recent changes listed every change; setup and home screens checked in headless Chrome at phone width.
Test data removed afterwards.

**Not yet verified:** real phones.
**Update 2026-10-11:** plant 001's owner entered Contents (9 materials) and Recipes (8 products) on the live copy
and checked the home page against a count.

**Live (2026-10-11):** migration `0004` applied on the shared copy, `v0.11.0:production` deployed; health checks OK
(`docs/deployments/shared.md`).

**Next:** none for "Can make"; open Floor Stock items are in `apps/floor-stock/NOTES.md`.

### 2026-10-11 — Android phone notifications: diagnosis + "Send a test" — live (v0.11.1)
**Reported:** phone notifications on Android (installed app) don't work.
**Found (live database, read-only):** all four Android phones of plant 001 (bluemins, anmol, kedar ×2) are
correctly signed up with Google's push service (FCM), but they were turned on at 16:09–16:40 IST, after the day's
last notification (14:20). Nothing had been sent to them yet; nobody gets a notification for their own action, and
there was no way to test. Desktop delivery already works.
**Built** (release v0.11.1, platform only, no migration): "Send a test to this phone" on `/notifications`
(`POST /api/push/test`, `sendTestPush` in `src/server/notifications.ts`): one push to the asking device only, no
bell row, 5 per minute; an expired phone (404 / 410) is removed. Platform tests 254 (+4); typecheck and build pass.
**Live (2026-10-11):** `v0.11.1:production` deployed; `/api/push/test` answers (401 without login).
**Verified (2026-10-11):** the owner confirmed the test push arrives on Android (installed app). Android phone
notifications work.
**Not yet verified:** iPhone (iOS 16.4+, added to the Home Screen first).

### 2026-10-11 — Where things stand (end of day)
**Live on the shared copy: v0.11.1** (`docs/deployments/shared.md`).

**Completed today:**
- App notifications N1–N4 live (v0.7.0–v0.10.0); working on desktop (Chrome, Firefox) and **Android** (installed
  app, confirmed with the test push).
- Floor Stock in real use by plant 001 (counts, corrections, low-stock / corrected notifications).
- Floor Stock "Can make" live (v0.11.0); plant 001's owner entered Contents (9 materials) and Recipes (8 products)
  and checked the result against a count.
- "Send a test to this phone" on `/notifications` live (v0.11.1).
- Decided by the owner: **no Brevo email for Floor Stock**; low-stock alerts go by app notifications only.

**Open:**
1. **iPhone notifications:** not tested (iOS 16.4+, PlantOps added to the Home Screen first, then the test button).
2. **Floor Stock day page and "Copy as WhatsApp message"** not yet tried by the owner on the live copy
   (`apps/floor-stock/NOTES.md`, Pending). Deferred for later (owner, 2026-10-13).
3. **A user with only the Plant staff role** not yet tried (Kedar also holds store keeper).
4. **Five Floor Stock decisions made while building** await the owner's OK (`apps/floor-stock/NOTES.md`,
   "Decisions to confirm with the owner"). Deferred for later (owner, 2026-10-13).
5. **Document Store reminder emails:** Brevo set up 2026-10-04, live sending never confirmed (the owner's no-Brevo
   decision covers Floor Stock only so far).

**Next phase:** Phase 6 (Preventive Management) in plan mode when the owner is ready. Complaint Box was built next
instead (owner, 2026-10-11; status note below). **Order Capture:** design, phase plan
and mock-ups approved by the owner 2026-10-12 (`docs/ORDER_CAPTURE_PHASE_PLAN.md`, build prompts per phase); to be
built after Complaint Box is deployed and tried, before Phase 6.

### 2026-10-11 — Complaint Box — live (v0.12.0, deployed 2026-10-12)
Built ahead of Phase 6, decided by the owner 2026-10-11. Design, phases and build prompts:
`docs/COMPLAINT_BOX_PHASE_PLAN.md`; module notes: `apps/complaint-box/NOTES.md`.

**Built** (`apps/complaint-box` on :3004, on `packages/module-kit`):
- **Platform:**
  - migration `0013_complaint_box.sql` (module + role **Complaint desk**; plant staff work in it too)
  - plan limit "Complaint Box storage (MB)"
  - tile 📢 with the owner's "⚙ Item list" link
  - six `NOTIFICATION_KINDS`
  - super_admin "Open … (read-only)" for Complaint Box **and Floor Stock** (it was missing)
- **Module schema** `complaint_box`, login `complaint_app` (migration `0001`):
  - 7 tables with `tenant_id` + FORCE RLS, **no DELETE anywhere**
  - complaint details locked after saving (only the status moves); history, files and audit append-only
  - database checks (Indian mobile, lengths, resolve / reopen need text, file type / size, reference unique per plant)
- **Item list** (owner): starter list from the plant's products + Dispenser / Delivery / Other with tick boxes;
  switch off, never delete; complaint count per item; Recent changes.
- **Logging (phone):**
  - customer, mobile (Indian-mobile rule), place, item, optional batch, description
  - up to 5 photos shrunk on the phone (≤ 1600 px JPEG) + one video ≤ 30 MB
  - reference C-0001… per plant, safe when phones save together
  - files: type by content, size / count / plan storage limit; added by whoever logged it (or the owner) within
    24 h; private storage with byte ranges (iPhone video)
- **Inbox:**
  - list with status / item / date filters and search (ref, name, mobile digits, place)
  - "Open N days", amber after 3; tap-to-call `tel:+91…`
  - complaint page with photos / video and history
  - notes (+ photos), In progress (staff), Resolve with quick picks / Reopen (owner)
  - 409 "just changed by …"
  - owner CSV
- **Notifications (N5+ from day one):**
  - new (push), resolved (to whoever logged it only), reopened, updated (bell), storage 80 / 95 %
  - still open (daily job: day 3, 10, 17… from logging / reopening)
  - outbox + retry
- **Standard pieces:** tile "N open / N open over 3 days / N new today"; support view read-only with page + file
  views on the owner's Support access page; nightly encrypted file backup (`files/complaint_box/…`).
- **Shared code:** file storage moved from Document Store into `packages/module-kit/src/storage.ts` (+ `sniffVideo`).
  Document Store's 102 tests passed unchanged.
- **Deploy pieces:**
  - Dockerfile
  - `add-railway-module.sh` now refuses when the platform doesn't know the module yet (its registration used to
    change 0 rows silently), and writes only the variables a module needs
  - `setup-railway-db.sh` includes Complaint Box for new copies
  - `daily.yml` / `backup.yml` steps skipped until `COMPLAINT_URL`
- **Tests:** Complaint Box 190; platform 264, auth 41, module-kit 33, Lab Records 126, Document Store 102,
  Floor Stock 146.

**Decisions (owner, 2026-10-11):**
- design "all as suggested"
- files added by whoever logged it (or the owner) within 24 h
- note text required; note photos by their author within 24 h
- days open from logging / last reopening, amber after 3
- CSV one row per complaint

**Made while building:**
- audit table named `audit_log` (like the other modules)
- reference stored as a number, shown as C-0001
- the still-open reminder sends the latest step reached, so a missed day catches up
- no customer phone numbers in notifications

**Bugs found by the checks and fixed:**
- `crypto.randomUUID()` crashed the form on plain-`http` phone testing
- a reopened complaint kept its old day count
- the reminder title showed the step instead of the real days

**Verified on `pnpm dev` (plant 002, headless Chrome at phone width; all test data removed after each check):**
- real platform logins for a temporary owner, complaint desk user and support handoff
- complaint with two 4032×3024 photos (stored 1600×1200) + an MP4; byte-range video
- failed upload + Try again
- note, In progress, Resolve ("Replaced"), Reopen, a stale change (409)
- CSV; support read-only
- Sujata's real inbox got the new / note / still-open notifications
- tile numbers through the platform
- the Support access page

**Live (2026-10-12):** `v0.12.0:production` (`a375c8f`); `complaints.bluemins.life/health` answers with the
database OK; the live database has the `complaint_box` schema, so `backup.yml` now also checks it is in each nightly
dump (`91f32c3`). The owner has tried it on a phone (confirmed 2026-10-13).

**Not yet confirmed (not recorded at deploy time):** GitHub variable `COMPLAINT_URL` with a green Daily jobs /
Nightly backup run, the first real R2 copy of complaint files, the volume at `/data`; iPhone HEIC photos and Safari
video in particular. `.env.railway.shared.complaint_box.paste` (holds the database password) is still on Rocky's
computer: delete it once its values are in Railway and the password manager.

### 2026-10-13 — Order Capture Phase 0 (readiness) — done
- Complaint Box live and tried on a phone (above).
- Floor Stock's open items **deferred for later** by the owner (2026-10-13): the day page / "Copy as WhatsApp
  message" check and the five "Decisions to confirm" (`apps/floor-stock/NOTES.md`).
- `docs/ORDER_CAPTURE_PHASE_PLAN.md` re-checked against the code; it still matches. Wording fixes made: active
  products only, the reference lock, `ORDER_URL` in `daily.yml`'s comment, Order Capture in `setup-railway-db.sh`,
  and **Order Capture reads PlantOps products (Business details → Products), not Floor Stock**, so what matters is
  that every product sold exists there with the right units per pack / pack type.
- **Next:** Order Capture Phase 1 (platform registration) when the owner says "start".

### 2026-10-13 — Order Capture — live (v0.13.0, deployed 2026-10-13)
Built ahead of Phase 6, decided by the owner 2026-10-12. Design, phases and build prompts:
`docs/ORDER_CAPTURE_PHASE_PLAN.md`; module notes (one dated note per phase): `apps/order-capture/NOTES.md`.

**Built** (`apps/order-capture` on :3005, on `packages/module-kit`):
- **Platform:**
  - migration `0014_order_capture.sql`: module + role **Order desk**; **plant staff do NOT work in it**
    (`PLANT_STAFF_EXCLUDED` = Lab Records + Order Capture)
  - three `NOTIFICATION_KINDS`
  - tile 🧾 "Take an order" with the owner's "⚙ Rates" link
  - super_admin "Open Order Capture (read-only)"
- **Module schema** `order_capture`, login `order_app` (migration `0001`):
  - 8 tables with `tenant_id` + FORCE RLS, **no DELETE anywhere**
  - an order's reference, customer copy and saved lines never change: a change is a new version of the lines
  - history, audit and support views append-only; a customer's phone is fixed
- **Rates** (owner): unit ("box" for a pack of several, else the pack type) and default rate per **active PlantOps
  product**; Recent changes.
- **Customers** (owner + Order desk): name, phone, place; one customer per phone per plant (any spelling of the
  number); switched off, never deleted; owner's **CSV upload** with a preview that follows the plan's duplicates
  table (nothing saved until confirmed; rejected rows downloadable).
- **New order** (phone):
  - customer by phone (found / new with the order), lines with whole quantity and a rate pre-filled from the
    customer's last non-cancelled order, else the default
  - live total; references O-0001… per plant, safe when phones save together
  - a repeated save never makes a second order
  - totals in whole paise
- **Order list and handling:**
  - Pending (oldest first, **amber from 2 days**) / Delivered / Cancelled; search and dates
  - order page with history and every version
  - Change (new version), Mark delivered (note, Zoho invoice no.), Cancel (reason, final), Undo delivered (owner,
    reason)
  - 409 "just changed by …" when two people act at once
  - owner CSV
- **Notifications (N5+ from day one):** new order (push), delivered (to whoever entered it, bell), cancelled (bell),
  outbox + daily job.
- **Standard pieces:** tile "N pending · N pending over 2 days · N new today"; support view read-only with the owner's
  Support access page; no files (no volume, nothing extra to back up).
- **Shared code:** the Indian-mobile phone rule moved into `packages/module-kit/src/phone.ts`, used by Complaint Box
  too (its 190 tests unchanged).
- **Deploy pieces:** Dockerfile (no volume); `setup-railway-db.sh` includes Order Capture for new copies; `daily.yml`
  step skipped until `ORDER_URL`.
- **Tests:** Order Capture 224; platform 272, auth 49, module-kit 52, Lab Records 126, Document Store 102,
  Floor Stock 146, Complaint Box 190.

**Decisions (owner, 2026-10-12):** the plan as written, incl. Order desk only (no plant staff), cancelled is final,
whole quantities, each product once per order, CSV upload with the duplicates table, bell-only delivered /
cancelled.

**Made while building (in NOTES.md per phase):**
- `order_lines.line_no` and `order_events.invoice_no` (approved with the migration)
- letter case counts in the upload
- full phone numbers in the upload preview
- a product switched off since can stay in a changed order
- Change / Undo send no notification
- "The owner has been notified." on the saved screen for non-owners

**Bugs found by the checks and fixed:**
- a search for "+91 …" found nothing
- the customer list's buttons jumped beside / below the name

**Verified on `pnpm dev` (plant 002, headless Chrome at 390 px, real platform logins; all test data removed):** the
owner's sample order (₹510), change / deliver / undo / cancel, the upload of every duplicates case, Sujata's bell
"New order O-0001: ₹510", the tile numbers, a real support handoff.

**Live (2026-10-13):** `v0.13.0:production` (`77a39ce`) at `orders.bluemins.life`, service `order-capture` (no volume).
Checks passed: `/health` OK, platform login redirect, APIs and tile 401 without a session / ticket, cron 401 with a
wrong secret, the other services healthy (`docs/deployments/shared.md`). `backup.yml` now checks the dump has
`order_capture` data.

**Not yet verified:** the Daily jobs run with the Order Capture step; the first nightly backup with the schema; the
owner's phone checklist for plant 001 (switch on, rates, customer upload, Order desk user, sample order, notification,
deliver, cancel, CSV); iPhone.

### 2026-10-13 — Order Capture: order note + owner's pending summary (v0.13.1)
- **Order note:** optional free text on a new order, fixed once saved. Order Capture migration `0002_order_note.sql`
  (one column, no UPDATE grant, approved by the owner). It is shown on the order page, the list and the CSV, and in the
  "New order" notification.
- **Pending summary:** owner-only card on the Pending tab with the total value and quantity / rate / amount per
  product. No schema change.
- Details: `apps/order-capture/NOTES.md`; tests 232 Order Capture.

### 2026-10-13 — Installed app in the plant's own look (v0.13.3)
- The installed app shows the plant's logo (on a white square) and name, in its brand colour, for a logged-in plant
  user. PlantOps "P" before login, for super_admin, and for plants without a PNG / JPG logo.
- Code: `apps/platform/src/server/app-icon.ts`; routes `/manifest.webmanifest` (replaces `manifest.ts`) and
  `/plant-app/<token>/manifest.webmanifest` + `/icon/<180|192|512|512m>`.
- **Access decision (owner, 2026-10-13):** phones fetch icons without the login cookie, so these routes need no login.
  They use a signed link instead (HMAC with a key derived from the SSO private key; no new setting) and show only
  the name, colour and logo.
- Already-installed phones must remove the app and add it again.
- Tests: platform 281 (+9).

### 2026-10-14 — Plant staff view Order Capture, WhatsApp copy, Permissions screen (v0.14.0)
Asked by the owner 2026-10-14; mock-ups approved the same day. No database change; the SSO token is unchanged.
- **Order amounts only for the owner and Order desk** (and PlantOps support, read-only). Plant staff get the orders
  with no rates or totals: removed on the server, not just hidden.
- **Plant staff view Order Capture:** `PLANT_STAFF_VIEW_ONLY` + `viewOnlyIn()` in `packages/types`, used by
  `canAccessModule`. They see the order list and each order (customer, phone, place, products, quantities, note,
  history) and can't enter, change, deliver or cancel; no customer list, Rates or CSV. They stay out of
  `roleWorksIn` for Order Capture, so they are never ticked for its alerts (the new-order alert carries the amount).
  A plant-staff-only user who also works in Floor Stock now sees the tile screen.
- **"Copy as WhatsApp message"** on the Pending tab: tick orders (Select all / Clear apply to the orders shown),
  then one message for the day's delivery; the rate per product line and each order's amount only for people who
  see amounts (no grand total since 2026-10-17, owner).
- **Owner's Permissions screen** (`/admin/permissions`, "Permissions" on the dashboard): read-only grid of users ×
  switched-on modules with each person's role there, "View only, no amounts", 🔔 for alerts, disabled users greyed,
  and a key. Worked out with the same rules the servers use (`src/lib/permissions.ts`); changes stay on Manage users.
- Details: `apps/order-capture/NOTES.md` (v0.14.0 note and the updated permission table).
- **Tests:** Order Capture 243 (+11), platform 294 (+13), auth 50 (+1).

**Not yet verified:** on screen with real logins (pending); not deployed.

### 2026-10-14 — Order Capture: WhatsApp thank-you on "Delivered" via Twilio (v0.15.0)
Asked by the owner 2026-10-14; plan `/home/rocky/.claude/plans/cozy-snuggling-pearl.md`, details
`apps/order-capture/NOTES.md`.
- "Mark delivered" panel: tick box (ticked by default) "Send a WhatsApp thank-you to <customer>". PlantOps sends the
  plant's approved Twilio template (`{{1}}` = customer name) after the answer; replies go to the Twilio number.
  Once per order ever; status in the order's History; daily job retries (3 tries / 24 h).
- Config on `order-capture` only: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_SENDERS` (per plant
  id: sender + template SID). Plants not listed have no tick box.
- **Schema (approved by the owner):** Order Capture migration `0003_customer_messages.sql`, one new table with
  FORCE RLS, no DELETE. Platform and SSO token unchanged.
- **Tests:** Order Capture 258 (+15). Typecheck and build pass.

**Not yet verified:** on screen; a real Twilio message (set the three variables, deliver an order to your own number).
Not deployed (v0.14.0 isn't either).

### 2026-10-14 — Order Capture: notes after an order is saved — live (v0.16.0)
- **"+ Add a note"** on the order page: owner and Order desk, any status (pending, delivered, cancelled), ≤ 300
  characters, never changed afterwards. The note typed with the order stays fixed; the Note box lists it with every
  added note (who / when); History shows "Note by …". Plant staff and support read only.
- Order Capture migration `0004_order_notes.sql` (approved by the owner): `order_events.kind` also allows `note`, text
  required; still append-only. New kind `order_capture.note` (bell only; owners + ticked people, not the author).
- Tests: Order Capture 262 (+4), platform 294. Details: `apps/order-capture/NOTES.md`.
- **Live (2026-10-14):** migration applied, `v0.16.0:production` (`4a0a749`), health checks OK. v0.15.0 (WhatsApp
  thank-you) was already live. **Not yet verified:** a note on screen and its notification.

### 2026-10-15 — Roles: what Plant staff means (decided) + clearer role buttons (v0.16.1)
**Decided by the owner (2026-10-15):**
- One role per module: Lab Records = Lab technician / Lab lead; **Document Store = Document keeper** (not Store
  keeper); Floor Stock = Store keeper; Complaint Box = Complaint desk; Order Capture = Order desk; Preventive Mgmt =
  Maintenance technician; Marketing Contacts = a new **Sales team** role (Phase 9).
- **Plant staff = "this person is an employee".** Every employee can hold it next to their work role (e.g. Store
  keeper + Plant staff). With Attendance & Salary (Phase 8) it gives:
  - **own attendance and overtime only**; **salary is visible to the owner only**
  - the Order Capture view (orders without amounts) stays
  - **no work in Floor Stock, Document Store or Complaint Box** any more; **not Marketing Contacts** either
- **When:** first planned together with Attendance & Salary; **brought forward by the owner the same day** (v0.17.0,
  below) after seeing a Plant-staff-only user open Floor Stock, Document Store and Complaint Box.
- To settle in the Phase 8 plan: who marks attendance (the person, the owner, or a supervisor), and whether an owner
  appears in attendance.

**Built (platform only, no database or permission change):** Add / Edit user role buttons now show the module each
role opens; roles for modules the plant hasn't switched on are hidden (a role someone already holds stays, greyed,
"not switched on", so it can be removed); Plant staff lists what it opens in this plant, worked out from
`roleWorksIn` / `viewOnlyIn` (`roleChoices` in `apps/platform/src/lib/permissions.ts`). Mobile is "optional, for
Lab Records WhatsApp alerts" only for owners / lab leads. Tests: platform 298 (+4).
**Live (2026-10-15):** `v0.16.1:production` (`8a9c749`), checks OK. **Not yet verified:** on screen.

### 2026-10-15 — Plant staff = employee, applied now (v0.17.0)
**Asked by the owner 2026-10-15** (reeta, Plant staff only, could open Floor Stock, Document Store and Complaint Box).
No database change; the SSO token is unchanged.
- `packages/types`: `PLANT_STAFF_EXCLUDED` replaced by the allow-list `PLANT_STAFF_MODULES = ["attendance_salary"]`;
  `roleWorksIn("plant_staff", m)` is true only there. The Order Capture view (`viewOnlyIn`) is unchanged.
- Floor Stock (`canCount`) and Document Store (`canManage`, responsible-person choices) now use `roleWorksIn`
  instead of naming `plant_staff`; Complaint Box already did. Each module's own server refuses a Plant-staff-only
  login (403).
- Launcher: a Plant-staff-only user of a plant with Order Capture lands straight in Order Capture (view only).
- Role buttons: Plant staff reads "Employee · <what it opens here>".
- "Gets alerts" ticks for modules a person no longer works in are kept in the table but skipped at send time (the
  existing re-check); they disappear from the form when the person's roles are next saved.
- **Who it affects on the live copy (plant 001, read-only check 2026-10-15):** reeta (only Order Capture view
  left); bindu and Gaja lose Document Store + Complaint Box; Dillip loses Floor Stock + Document Store (and his
  Floor Stock alerts); Ramu loses Document Store. Anmol and Kedar keep everything. No document has a Plant staff
  person as responsible.
- Tests: platform 299, auth 52, Complaint Box 190 (Kedar in the test plant is now Complaint desk + Plant staff; a
  Plant-staff-only person is refused everywhere), Floor Stock 146, Document Store 102.
- **Live (2026-10-15):** `v0.17.0:production` (`232f02c`), checks OK. The owner had already moved everyone off Plant staff
  except Gaja (Store keeper), so only she lost Document Store + Complaint Box. **Not yet verified:** a Plant-staff-only
  login being refused by Floor Stock on the live copy.

### 2026-10-15 — Attendance (Attendance & Salary version 1) — built (v0.18.0)
Built ahead of Phase 6, decided by the owner 2026-10-15. Design, phases and build prompts:
`docs/ATTENDANCE_PHASE_PLAN.md`; module notes: `apps/attendance-salary/NOTES.md`.

**Built** (`apps/attendance-salary` on :3006, on `packages/module-kit`):
- **Platform** (no migration; module row since `0001`):
  - `OWNER_ONLY_ALERTS = ["attendance_salary"]` in `packages/types`: no "Gets alerts" tick box (form and API refuse
    it); `notifyPlant` ignores ticks there; `also_user_ids` + `only_listed` still reach the worker
  - three `NOTIFICATION_KINDS` (+ flag `aboutYou`: in an owner-only module a non-owner sees only those in settings)
  - tile "Mark attendance", owner link "⚙ Location & QR"; no 🔔 on the Permissions screen for staff
  - `attendance_salary` in `SUPPORT_READY`; `alertChoices` moved to `src/lib/permissions.ts`
- **Module schema** `attendance_salary`, login `attendance_app` (migration `0001`): 6 tables with `tenant_id` + FORCE
  RLS, no DELETE; UPDATE only on the plant settings and the outbox retry columns. A scan stores distance and
  accuracy, **never coordinates**. One access table (`src/server/access.ts`).
- **Marking:** QR on the wall (`/scan?k=`), one big Mark IN / OUT, browser location; the server decides time and IN /
  OUT and checks key, circle (200 m), accuracy (≤ 500 m), double tap (2 min), with a per-person lock. **The QR key
  is never stored** (HMAC of `ATTEND_SESSION_SECRET` + plant + QR date; hash in the database): reprint any time;
  "Make a new QR" stops old prints; changing the secret does too.
- **Worker:** own month calendar and day view (24-hour bar, "added by owner: …", cancelled crossed out).
- **Owner:** Today board, Staff (people who left keep their history), person pages with **Fix** (add a time /
  cancel a mark, reason required, never in the future, cancel once, 409 if the day changed), month CSV, Recent
  changes, Location & QR settings + A4 print.
- **Pairing rules** in one pure function (`src/lib/sessions.ts`): blocks on the India date they start, "no exit"
  after 16 h, "no entry", "changed"; nothing stored.
- **Notifications (N5+):** corrected (worker only, phone + bell), outside (owners, bell, once per person per day),
  no exit (owners, bell, daily job 07:00); outbox + `kit.retryOutbox`; Attendance step in `daily.yml`.
- **Tile:** owner "N in now / N not marked today (from 11:00) / N no exit", "Set location & QR" until set up; workers
  no badge. Support view read-only and logged.
- **Tests:** Attendance 151, platform 312 (+13).

**Decisions (owner, 2026-10-15):** printed QR + location check; one QR, the app decides IN / OUT; only the owner
fixes, with a reason; everyone with Plant staff is tracked; 500 m accuracy, 2-minute double tap, 16-hour rule,
200 m circle; owner-only alerts; Plant staff keeps the Order Capture view; "no exit" only after 16 h; a "Get alerts
on this phone" link for workers; the QR drawn by the server and reprintable; workers' tiles without a badge.

**Made while building:** the double-tap check before the "changed" 409; future dates 404; a fix may be on the page's
day or the next morning (night shifts); the day stamp for stale fixes; "Set location & QR" tile badge; no
notification when an owner fixes their own marks.

**Verified on `pnpm dev`** (plant 002, temporary users, all removed afterwards): login through the platform (worker
lands in Attendance, store keeper refused); scan screen in Chrome at 390 px with a faked location (1.4 km refused,
40 m saved); settings and print; worker month and day; owner Today, Staff, a fix through the screen, Recent changes,
CSV; Sujata's real bells ("outside", "no exit") and the worker's "corrected"; the tile numbers.

**Not yet verified:** real phones (location needs https: Android, iPhone, Google Lens); the live deployment.

**Next:** go live on the shared copy (`add-railway-module.sh`, service `attendance-salary`, DNS, `ATTENDANCE_URL`,
deploy), then the owner's checklist at plant 001 (docs/HANDBOOK.md "Attendance: QR and location").

### 2026-10-16 — Floor Stock "Made from" (preform → empty bottle) — built (v0.19.0)
**Reported by the owner:** "Can make" ignored the preforms: BM 1L showed 66 box from 2 pkt of empty bottles while
12 pkt of Preform 18.5 were in stock. Plant 001's setup was also checked (read-only): caps without Contents (fixed by
the owner the same day: D Blue = 8,000 pcs per box) and labels counted in pieces under the unit "bundle" since 12 Oct
(the count is pre-filled from the day before; the owner to correct the count).
- **Built:** a stock item counted in pieces can be "made from" other materials, one step deep (owner only, Sections
  & items, audited). "Can make" adds what the preform can still make to the bottles counted; only the preform's
  damage allowance counts (owner, 2026-10-16). Details: `apps/floor-stock/NOTES.md`.
- **No database change** (a recipe on a stock item); platform and SSO token unchanged.
- Tests: Floor Stock 158 (+12, incl. plant 001's 16 Oct numbers). Typecheck and build pass.
**Not yet verified:** on screen; not deployed. After deploying, the owner sets "Made from" on the five Empty Bottle
items.

### 2026-10-17 — Salary (Attendance & Salary version 2) — built (v0.20.0)
Decided by the owner 2026-10-16. Design, rules, phases and build prompts: `docs/SALARY_PHASE_PLAN.md`; module notes
(rules, tables, access table, phase notes): `apps/attendance-salary/NOTES.md`; how to use it: `docs/HANDBOOK.md`
"Attendance: salary at month end".

**Built** (in `apps/attendance-salary`; no new app):
- **Database:** migration `0002_salary.sql`, five new tables (`salary_settings`, `salary_advances`,
  `salary_visibility`, `salary_payments`, `salary_payment_undos`) with `tenant_id` + FORCE RLS, `attendance_app` SELECT
  + INSERT only (nothing is ever changed or deleted); `salary_tenants()`. No existing table changed; SSO token
  unchanged.
- **The rules** in one pure file, `src/lib/salary.ts`, used by the server, the CSV and the browser's checking panel:
  every day counts, present / half / absent by shift hours, ÷ 30, paid leave (default 2, lapses), overtime per person
  in exact minutes, advances and negative carry, full vs part month, paid months frozen with "changed after payment"
  flowing to the next month once. Money in whole paise.
- **Owner:** Salary box + history, "Can see own salary", advances with corrections on Staff → person; **Salary tab**
  (totals, table / phone list, "No salary set", checking panel, CSV); **Mark paid** / Undo. Audit + Recent changes.
- **Worker:** present / half / absent and overtime (only with Gets overtime) on their calendar, never money; with the
  owner's tick, their own slips for paid months (`/my/salary`); 404 in every other case.
- **Access:** five rows in the one access table (`salary_view`, `salary_edit`, `salary_pay`, `salary_export`,
  `see_own_salary`); PlantOps support read-only, page views logged.
- **Notifications (N5+):** `attendance_salary.salary_review` (owners, last day 07:00 IST, daily job) and
  `attendance_salary.salary_paid` (the worker only, only with the tick); outbox.
- **Tests:** Attendance 258 (+107 since v0.18.0), platform 312.

**Decisions (owner, 2026-10-16):** the plan as written (÷ 30, overtime per person, advances carry, checking panel,
paid tick, staff permission); Joined on / Last day optional; overtime in exact minutes; support sees salary read-only;
a past from month needs a reason; review on the last day at 07:00.

**Made while building (in NOTES.md per phase):** a correction lowers the month of the entry it corrects; a month not
over shows the salary minus absences so far; money as plain whole-paise numbers (not BigInt); the PC checking panel is
a right-hand drawer and the table widens past the page column; each advance has its own Correct button; "Paying now"
shows the exact amount; the mark-paid dialog is drawn over the whole page.

**Verified on `pnpm dev`** (plant 002 with Attendance switched on only for each check, temporary users, all removed
afterwards): every screen at 390 and 1280 px; the worked example (₹9,040) on screen; the panel's "+₹120"; mark paid
for a worker with and without permission and what each sees; undo and pay again; the review notification with a faked
31 Oct.

**Not yet verified:** real phones; the live deployment; the owner's checklist at plant 001 (in
`docs/deployments/shared.md` once live).

### 2026-10-17 — Salary extras Part A: per-day pay — built (v0.21.0)
Asked by the owner 2026-10-17. Design, phases and build prompts: `docs/SALARY_EXTRAS_PHASE_PLAN.md`; module notes
(A1 and A2): `apps/attendance-salary/NOTES.md`.

**Built** (in `apps/attendance-salary`; no platform change, SSO token unchanged):
- **Database:** Attendance migration `0003_per_day_pay.sql` (approved by the owner), the first change to an existing
  salary table: `salary_settings.pay_basis` ('monthly' default / 'per_day'), `day_rate_paise` (≤ ₹1 lakh),
  `monthly_paise` may be empty; one check (monthly = salary, no day rate; per day = day rate, no salary, 0 paid leave).
  Existing rows read as monthly; grants unchanged (SELECT + INSERT).
- **Rule 15** in `src/lib/salary.ts`: earned = day rate × (present + ½ half days), rounded once; no paid leave; no
  full / part month difference; overtime, advances, carry and paid months unchanged. `RULES_VERSION` 2; `readFrozen`
  reads months frozen with `rules: 1` as monthly.
- **Screens:** Salary box **Pay: Monthly / Per day** with the day rate (the server saves 0 leave whatever is sent);
  Salary tab "per day" tag, "₹450 / day", leave "—"; checking panel "Day rate" box; CSV "Pay basis" / "Day rate";
  slip "24 present + 2 half days (25 days) × ₹450"; history / Recent changes "per day ₹450 · 8 h · …".
- **Tests:** Attendance 288 (+30 since v0.20.0): worked example A (₹9,850), the database checks, a per-day month from
  real marks, an old `rules: 1` slip, the API rules, the tab / CSV / panel / slip.

**Decisions (owner, 2026-10-17):** the plan as written (two releases, per day = day rate × present days, half = half,
no paid leave, overtime unchanged). **Made while building:** CSV headers in the file's existing wording ("Pay basis",
"Day rate"); the total row's Salary shows "—" when everyone is per day; `PayInput.monthlyPaise` is 0 for per-day
people.

**Verified on `pnpm dev`** (plant 002 with Attendance switched on only for the check, a temporary owner + per-day
worker with worked example A's September marks, headless Chromium at 1280 and 390 px; all removed afterwards): Per day
saved through the Salary box, the Salary tab and panel, the CSV, marked paid at exactly ₹9,850, the worker's slip.

**Not yet verified:** the live deployment; the owner setting one per-day person at plant 001.

### 2026-10-17 — Salary extras Part B: field duty and expense claims — built (v0.22.0)
Asked by the owner 2026-10-17. Design, phases and build prompts: `docs/SALARY_EXTRAS_PHASE_PLAN.md`; module notes
(B1-B5): `apps/attendance-salary/NOTES.md`.

**Built** (in `apps/attendance-salary`; SSO token unchanged):
- **Database:** Attendance migration `0004_claims.sql` (approved by the owner): `salary_settings.km_rate_paise` (TA per
  km) / `da_day_paise` (DA per day); `salary_claims`, `salary_claim_decisions` (decided once, cancelled once, reason for
  not approved / cancelled), `salary_claim_files` (bill photos, + sha256 and unique storage key, approved with the
  migration); FORCE RLS, `attendance_app` SELECT + INSERT only. 14 tables.
- **Rules 16-19** in `src/lib/salary.ts` (`claimTotals`): only approved claims; TA = km × rate (rounded once), DA = days
  × rate, expenses added up; remaining adds them; `RULES_VERSION` 3; paid months freeze the counted claims.
- **Worker (My claims):** field duty and expenses with up to 3 photos (shrunk on the phone), 31 days back, one field
  duty a day, withdraw while waiting; km and own amounts only, never TA / DA rupees.
- **Owner:** TA / DA rates in the Salary box; Claims tab with the waiting count (approve / not approve with reason /
  cancel, 409 on a stale claim); claims on the person page and entries for someone (approved at once); Salary tab
  columns, banner, panel boxes, CSV, mark-paid warning; slip lines; review count; tile badge; support read-only.
- **Files:** `packages/module-kit` storage in Attendance's own folder (`ATTEND_STORAGE_DIR`) or bucket; nightly backup
  `POST /api/cron/backup` + `backup.yml` step (on with the GitHub variable `ATTENDANCE_BACKUP_FILES`).
- **Platform:** three `NOTIFICATION_KINDS` (claim_new, claim_decided `aboutYou`, storage), "Attendance & Salary storage
  (MB)" on the plan screen. No platform migration.
- **Tests:** Attendance 364 (+59 since v0.21.0), platform 313.

**Decisions (owner, 2026-10-17):** the plan as written (two releases, 31 days back, what a worker sees, an owner's own
claims approved at once, 3 photos per expense, TA / DA for monthly people too). **Made while building:** owners may add
photos to an entry they made (it is approved at once); the worker's link is `/my/claims?m=`; CSV headers in the file's
wording; the backup step waits for `ATTENDANCE_BACKUP_FILES`; `age-encryption` as a test dependency.

**Verified on `pnpm dev`** (plant 002 with Attendance switched on only for each check, temporary owner + worker, headless
Chromium at 390 and 1280 px; all rows, photo files and notifications removed afterwards): a worker's field duty and
expense with a real photo (stored 1600 × 1067), the same day twice refused, the owners' "new claim" bells, approve and
not approve through the Claims tab with the worker's "your claim" bells, the Salary box rates, the Salary tab / panel /
CSV with TA / DA / expenses, the mark-paid warning, paying, and the worker's slip.

**Not yet verified:** the live deployment; real phones (a photo from Android / iPhone); the owner's checklist at plant 001.

### 2026-10-17 — Attendance: claims only for field staff — live (v0.22.1)
Owner's "Field staff" tick in the Salary box (from a month): only ticked people send their own field duty / expense
claims and see My claims (also anyone with a claim on record); a TA / DA rate needs the tick; the owner's entries for
someone are not limited. Attendance migration `0005_field_staff.sql` (rows with a rate ticked once; on the live copy
nobody had one, so nobody is ticked yet). Live 2026-10-17 (`024b57e`). Plan `docs/ATTENDANCE_ROLES_PHASE_PLAN.md`
Phase C; notes in `apps/attendance-salary/NOTES.md`.

### 2026-10-17 — Attendance: Office staff and Supervisor — live (v0.23.0)
Asked by the owner 2026-10-17. Design, mock-ups, phases and prompts: `docs/ATTENDANCE_ROLES_PHASE_PLAN.md`; one dated
note per phase (R1-R5) in `apps/attendance-salary/NOTES.md`; how to use it: `docs/HANDBOOK.md` "Attendance: office
desk and supervisor".

**Built:**
- **Platform:** migration `0015_attendance_roles.sql` (roles `office_staff`, `supervisor`, both Attendance). Role
  buttons say what each does; both on the Permissions screen (🔔 for supervisors); launcher tiles "Attendance desk" /
  "Today board" with the summary request's new **`desk` view** (attendance numbers, never claims or money);
  `NOTIFICATION_KINDS` gain `roles` / `noOwners`, so a Supervisor's settings list the scan and not-marked alerts, owners
  never get every scan, and Attendance's "about you" kinds are for Plant staff only.
- **Attendance:** migration `0006_desk_and_staff_type.sql` (`punches.source` 'desk' + its check,
  `salary_settings.staff_type`, `plant_settings.not_marked_hour` + a column UPDATE grant, approved by the owner).
  - Access as a set of capacities; only Plant staff (`isEmployee`) are tracked.
  - **Office staff:** `/desk` "Mark for someone" (scan rules, office phone's location, never yourself), Fix (never
    their own), their person page with advances and "still to recover" but no salary, advances (7 days back, ≤ ₹1
    lakh, correct own entry the same day). Owners get `advance_given` (phone) and `desk_fix` (bell).
  - **Supervisor:** read-only Today board; `scan` bell after every saved mark (supervisors only, never owners);
    `POST /api/cron/morning` sends `not_marked` (owners + supervisors) at the plant's hour (Settings: 08:00-11:00 or
    Off); `evening.yml` has a morning line for it.
  - **Permanent / Temporary** in the Salary box; Salary tab "TEMP" tag and a "Manpower cost" card split by type; CSV
    "Staff type". The salary rules don't change.
- **SSO token unchanged.**
- **Tests:** Attendance 414, platform 320, auth 53 (others unchanged); typecheck and all builds pass.

**Decisions (owner, 2026-10-17):** the plan as written (mock-ups approved; scan alert bell only; desk view for tiles;
not-marked counts the board's list); the `not_marked_hour` column grant.
**Made while building (in NOTES.md):** an owner opening "Mark for someone" is told to use Fix; Settings is "not found"
for Office staff / Supervisors; the day view names who added a time; the desk tile says "Not set up yet" before the
location and QR exist.

**Verified on `pnpm dev`** (plant 002, temporary users and sessions, all removed): `/desk` with a real tap and a faked
location, the Office person page and advances, `/salary` 404 for Office staff, the owner's day "by … (office)", the
Supervisor's board and bell, Settings with the alert hour, the Salary box and tab with the split, Manage users,
Permissions, the Office staff launcher tile and the Supervisor's notification settings.

**Live (2026-10-17):** migrations platform `0015` and Attendance `0006` applied, `v0.23.0:production` (`0f28102`), live
checks OK (`docs/deployments/shared.md`). **Not yet verified:** real phones; the first morning run; the owner's
checklist at plant 001 (in the deploy record).

### 2026-10-17 — Attendance: "Ask for DA" on a field duty — live (v0.24.0)
Asked by the owner 2026-10-17 (a field-duty person sometimes eats at home). The Field duty form has a tick box "Ask for
DA (food allowance) for this day", ticked by default; unticked = TA for the km only, no DA that day. Attendance
migration `0007_claim_wants_da.sql` (approved by the owner): `salary_claims.wants_da`, existing field duties = yes, so
nothing counted or paid changes; still SELECT + INSERT only. DA = approved field-duty days that asked for DA × rate
(`RULES_VERSION` 4). Shown on claim cards, the owner's card, the slip, panel, CSV ("DA days") and the "new claim"
alert. Platform and SSO token unchanged. Notes: `apps/attendance-salary/NOTES.md`. Tests: Attendance 418 (+4).
**Live (2026-10-17):** migration `0007` applied, `v0.24.0:production` (`cea5736`), checks OK
(`docs/deployments/shared.md`). **Not yet verified:** on screen.

### 2026-10-17 — Job applications — live (v0.25.0, deployed 2026-10-17)
Asked by the owner 2026-10-17. Design, mock-ups, phases and build prompts: `docs/JOB_APPLICATIONS_PHASE_PLAN.md`; one
dated note per phase in `apps/job-applications/NOTES.md`; how to use it: `docs/HANDBOOK.md` "Job applications".

**Built** (`apps/job-applications` on :3007, on `packages/module-kit` with `homePath: "/applications"`):
- **Platform:** migration `0016_job_applications.sql` (module + role **HR desk**); tile 📋 "Applications" with the
  owner's "⚙ Openings"; plan limit "Job applications storage (MB)"; two `NOTIFICATION_KINDS`; `GET
  /api/m/plants/by-code/:code` (Job applications only, `{ tenant_id, name }`, one 404 for every refusal); `code` in the
  branding answer; `SUPPORT_READY`.
- **Module schema** `job_applications`, login `jobs_app` (migration `0001`): 9 tables with FORCE RLS, SELECT + INSERT
  and listed column UPDATEs, **no DELETE**. The first deletes in any module are security-definer functions only:
  `purge_applications` (12 months, the applicant's consent) and `remove_application` (owner's Remove now, with a
  reason); their files are queued in `file_removals` and deleted from storage **and the backup bucket** by the daily job.
- **Public page:** openings by group, one page per position, apply form (one PDF ≤ 5 MB or 1–3 photos shrunk on the
  phone, consent `v1`), reference J-0001… Spam rules: trap field, 20 sends per connection per hour (owner, 2026-10-17),
  one per phone per position per 30 days, files checked by their bytes, Turnstile when its keys are set (refused when
  Cloudflare can't be reached). Figtree font served by the app itself.
- **Owner / HR desk:** list with status chips, search and position filter; application page with Call / WhatsApp,
  resume, status (409 "Just changed by …"), notes, history, "Applied before"; owner Openings (switch, order, page
  message, Copy link, QR poster), Recent changes, CSV, Remove now, Support access.
- **Shared code:** `packages/module-kit` gains `photo.ts` (moved from Complaint Box), `rateLimit` / `clientIp` /
  `readBody`, `plantByCode`, `homePath`, and deletes used only here (`FileStorage.remove`, `S3Client.delete`,
  `removeBackupCopy`); `packages/auth` `fetchPlantByCode`.
- **Tests:** Job applications 122, platform 331, module-kit 69, auth 57, Complaint Box 190 (unchanged).

**Decisions (owner, 2026-10-17):** the plan as written (bare address = plant 001, HR desk, the owner's four columns +
group + short tag, "just send your resume", 12 months); Phases 4–6 built together; 20 sends an hour; Turnstile down =
refused.
**Made while building (in NOTES.md):** the plant code added to the branding answer; files written inside the save's
transaction; Recent changes in the form's order; photos (not PDFs) locked down when served.

**Verified on `pnpm dev`** (plant 002, temporary users, all removed): every screen at 390 px against the mock-ups; a
real photo send and a PDF send; Sujata's bells; tile numbers; status, 409, note, CSV, Remove now; the daily job
deleting the removed file.

**Live (2026-10-17):** `v0.25.0:production` (`1ea1c09`) at `https://jobs.bluemins.life`, new service
`job-applications` (volume at `/data`, `JOBS_DEFAULT_PLANT=001`); migrations platform `0016` and Job applications
`0001`; GitHub `JOBS_URL` / `JOBS_BACKUP_FILES`; Daily jobs and Backup green; every live check passed; plant 001 has
switched it on (5 positions). Record: `docs/deployments/shared.md`.

**Pending** (`docs/deployments/shared.md`, "Pending: Job applications"):
- Turnstile keys added but not active on the form yet
- delete the `.paste` file and update the password manager copy of `.env.railway.shared`
- a Daily jobs run with a (!) icon
- the owner's plant 001 checklist (openings, QR poster, HR desk, test sends from Android and iPhone, status / note /
  CSV, Remove now)
- not yet seen live: the volume across a redeploy, the daily job deleting a file and its R2 copy, Railway's address
  header for the 20-per-hour limit

### 2026-10-17 — Stability plan started (no new features)
Decided by the owner 2026-10-17: with v0.25.0 live, the next stretch is stability and bug fixing, not new modules.
Plan, issue list, live checklist, how to analyse each module, performance / uptime targets and build prompts:
`docs/STABILITY_PLAN.md` (phases S0–S6). Bug fixes ship as small patch releases (v0.25.x).
**No email anywhere (owner, 2026-10-17):** Brevo is dropped. Every alert, including Document Store expiry reminders,
goes by app notifications only (bell + phone push via the installed PWA). The mail code stays in
`packages/module-kit` unused; no module queues email when no mailer is set (patch B-02 in the stability plan).

### 2026-10-18 — Stability S1: B-01 on cron-job.org; B-02 (v0.25.1) and B-03 (v0.25.2) built, not deployed
Current status, open items and next steps: **`docs/STABILITY_PLAN.md` section 0** (read it first).
- **B-01, timed jobs:** GitHub's scheduler started the daily jobs 4–7 h late, ran the hourly evening jobs about twice a
  day (some after midnight, doing nothing) and never the morning ones. Since 2026-10-18 **cron-job.org** (free) calls
  the 11 `/api/cron/*` addresses at the exact minute, India time, with `x-cron-secret` (job list: HANDBOOK section 10).
  `daily.yml` keeps a schedule as a safety net (jobs are dedupe-safe); `evening.yml` becomes manual-only once the
  cron-job.org evening runs are confirmed. A new module with a timed job adds a cron-job.org job.
- **B-02, no email (v0.25.1):** without email settings, Document Store reminder rows and Floor Stock low-stock rows are
  recorded as "App notification only (email is off)" (`EMAIL_OFF`, `emailIsOn()` in `packages/module-kit/src/mail.ts`);
  the rows stay because they are the once-per-stage / once-per-day record the notifications rely on. Document pages say
  "sent in the app (bell + phone)". Brevo removed from the setup script and docs.
- **B-03, repeated logins (v0.25.2):** each successful plant login writes `user.login` to `platform.audit_log` (device,
  browser, installed app or tab, module link or login page, what happened to the previous session cookie; no IP); the
  login button no longer allows a second login while the next page loads. Cause to be read from the live records.
- **Railway cost** (owner, 2026-10-18): about $6.43 estimated for 29 Sep – 29 Oct, nearly all memory; it grows with the
  number of services. Rule: no new Railway service for fixes, jobs or safety nets; raise the $10 compute limit (Railway
  stops services at it). Details: `docs/STABILITY_PLAN.md` section 9.
- **B-05 + B-04 (v0.25.3, built 2026-10-18, not deployed):** Floor Stock treats a count before 5 am IST as last night's
  (`countDay()`); Attendance waits up to 20 s for good GPS (`bestLocation()`) and refuses rougher than ±150 m (was 500 m;
  owner), printed QRs unchanged. Plus a dead-code clean-up (knip). No migrations.
- Tests: platform 347, Document Store 107, Floor Stock 172, Attendance 423, module-kit 69; typecheck and builds pass.

### 2026-10-19 — View-only roles: Stock viewer, Document viewer, Order viewer — live (v0.27.0)
Asked by the owner 2026-10-19 (no role could only look at Floor Stock). Design and decisions:
`docs/VIEW_ROLES_PHASE_PLAN.md`; notes in each module's NOTES.md.
- **Shared rule** (`packages/types`): `VIEW_ROLE_MODULE`, `viewOnlyIn()` widened, `getsAlertsIn()`, `VIEWER_ALERTS`
  (Floor Stock, Document Store), summary view `"viewer"`, notification fields `no_viewers` / `if_ticked`.
- **Platform:** migration `0018_view_roles.sql`; labels, role buttons, Permissions screen; "Gets alerts" and the
  send-time check use `getsAlertsIn`; `alert-contacts` lists a module's viewers.
- **Floor Stock:** migration `0005_viewer_sections.sql` (FORCE RLS, no DELETE); "Who sees what" on Sections & items
  (owner, audited); every read filtered on the server; each ticked viewer's own count alert with only their items;
  viewer tile shows the count status only.
- **Document Store:** read-only for Document viewers (no schema change); never responsible.
- **Order Capture:** Order viewer = the existing view without amounts (tests only).
- **SSO token unchanged.** Tests: platform 366, auth 67, Floor Stock 187, Document Store 109, Order Capture 284.

**Decisions (owner, 2026-10-19):** one view role per module (Floor Stock, Document Store, Order Capture); alerts only
if ticked; Stock viewer sees only the sections ticked for them; "Can make" only when every section of the recipe is
theirs. **Made while building:** Order viewers can never be ticked (the new-order alert has the amount); Stock viewers
don't open Sections & items; "setup changed" never goes to viewers; "count not done" goes to ticked viewers unchanged.

**Live (2026-10-19):** migrations platform `0018` and Floor Stock `0005` applied, `v0.27.0:production` (`3d15b82`), live
checks OK (`docs/deployments/shared.md`). **Not yet verified:** on screen with real logins (the owner's checklist).

### 2026-10-20 — Attendance: "Mark days" (several days ON / OFF at once) — v0.28.0
Asked by the owner 2026-10-20 (some people don't mark IN / OUT). On Staff → person, the owner taps **Mark days**, picks
days on the calendar (today or earlier, up to 31) and marks them all ON / OFF / Clear in one save (all or none; one
row and one Recent changes line per day). Mock-up approved; notes in `apps/attendance-salary/NOTES.md`. No migration;
SSO token unchanged. Tests: Attendance 443 (+2).

### 2026-10-21 — Business details: customer support phone and hours (v0.28.1)
Asked by the owner 2026-10-21 for the WhatsApp bot's "talk to a person" reply. Business details gains **Customer
support phone** and **Support hours** (free text ≤ 60, days included as the owner types them), owner and super_admin,
audited. Platform migration `0019_support_contact.sql` (approved by the owner): two columns on `tenant_profiles`, no
grant change. Order Capture passes them to the bot from Step 2 (`support` in `docs/WHATSAPP_CONTRACT.md` 3.2); Step 1
uses the bot's own `SUPPORT_PHONE` / `SUPPORT_HOURS`. SSO token unchanged. Tests: platform 369. **Live (2026-10-23):**
migration `0019` (applied 2026-10-21), `v0.28.1:production` (`3fd9a0c`); the build waited for the Railway outage of
2026-10-21 to end. Checks OK (`docs/deployments/shared.md`). Plant 001's support phone and hours saved by the owner the same day.

### 2026-10-23 — WhatsApp Step 2: the bot reads from Order Capture (v0.29.0)
Plan approved by the owner 2026-10-21 (`docs/WHATSAPP_BUILD_PLAN.md` section 7); notes in `apps/order-capture/NOTES.md`.
- **Order Capture bot API** (`src/server/bot.ts`): `POST /api/bot/v1/context` and `/alerts`, outside the session proxy.
  Key `ocb_…` checked by SHA-256 against `ORDER_BOT_KEYS` (plant from the entry only; `pnpm --filter order-capture
  bot:key`); plan must have Order Capture; limits per key / phone / address; audit rows `bot.*` kept out of Recent
  changes; errors `{ error: { code, message } }`.
- **Platform:** branding answer carries `support_phone` / `support_hours`; kinds `order_capture.handoff` and
  `order_capture.feedback_low`. No migration; SSO token unchanged.
- **Bot** (`order_handoff` 3.2.0): last delivered order + REPEAT, Order Capture labels / units, support contact for
  known customers, staff alerts; today's flow when Order Capture can't answer. Orders still go to the Sheet.
- **Tests:** Order Capture 306 (+22), platform 369, bot 49 (+16).


### 2026-10-23 — Attendance: lunch break and short days (v0.29.1)
Asked by the owner 2026-10-23 after checking Reeta's and Damayanti's October ("8 h + 1 h lunch; under 8 h must not be a
half day; add the short hours ÷ 8"); "build as recommended". **Rule 21** in `apps/attendance-salary/src/lib/salary.ts`:
work = time at plant − lunch (full break from 5 h at the plant; an OUT / IN break counts towards it); ≥ work hours =
full day + overtime; less = short day, the month's short-day work ÷ work hours = days paid (exact); no half days; same
for monthly staff (paid leave covers short time first). Named **salary band `PV_SALARY_DAY_STAFF`** (owner; a name
only, everyone on it; Salary box, tab, slip, CSV, saved with a paid month). Attendance migration `0009_lunch_break.sql` (approved:
`salary_settings.lunch_minutes`, default 0). Screens: Salary box lunch field, calendar work hours / "short", day page
"Work for salary", Salary tab / panel / slip / CSV. Notes: `apps/attendance-salary/NOTES.md`. Tests: Attendance 453
(+9 `short-days.test.ts`, half-day tests updated). **Verified locally** (plant 002, Reeta's real October marks copied
to a temporary person, headless Chromium at 390 / 1280 px, all removed): ₹5,157 remaining, 19.74 days, 8h 50m OT.
**Live 2026-10-23** (`production` = `3f45acc`, v0.29.2 with the band name; migration 0009 applied). Owner to do: set 8 h work + 1 h lunch from October for Reeta, Damayanti and the
others (Reeta's setting says 9 h since 20 Oct), and decides Damayanti's 9 paid OFF days (1-5 Oct before joining?).

### 2026-10-23 — Attendance: three salary types; OFF days are not paid (v0.29.3)
Salary types (owner): picked first in the Attendance Salary box (not on the platform's Add user: salary stays in the
module) — **PV_SALARY_DAY_STAFF** (per day; Reeta, Damayanti, Joshobanti), **PV_SALARY_MONTHLY_STAFF** (monthly, leave
per person; Ramu 0, Bindu / Gaja / Anmol 2), **PV_SALARY_FIXED_MONTHLY** (full salary whatever the attendance, no
overtime; Kedar, Dillip, Prakash). Attendance migration `0010_fixed_monthly.sql` (pay basis 'fixed'). **Live 2026-10-23** (`production` = `5f0501b`).
The owner: "days off means no payment"; for monthly staff "unpaid, leave covers it". Rule 22 in
`apps/attendance-salary/src/lib/salary.ts`: an OFF day mark is a day off without pay (per day: ₹0; monthly: like an
absent day, paid leave first, then salary ÷ 30). Was a paid day off since v0.28.0. No migration; texts say "not paid".
Notes: `apps/attendance-salary/NOTES.md`.

### 2026-10-24 — WhatsApp Step 3: bot orders into Order Capture — built (v0.30.0, bot 3.3.0)
Design `docs/WHATSAPP_BUILD_PLAN.md` section 8; owner "build" 2026-10-24 (after both bot alerts were confirmed live).
- **Order Capture:** `POST /api/bot/v1/orders` through the staff form's own save (`saveOrder` in
  `src/server/orders.ts`): existing switched-on customers only, the key's products, 1–200 boxes, Rates default rate
  (else ₹0), note "WhatsApp order. Price to agree by phone. Deliver to: …", entered by "WhatsApp"; the idempotency key is
  the order's request key (same key = same order); `GET /api/bot/v1/orders/by-key/<key>`; `ORDER_BOT_ORDERS=off`. The
  order shows in the list, alerts, CSV, tile and Recent changes like any other. **No schema, grant or SSO change.**
- **Bot 3.3.0:** landmark once (SKIP) → summary → exact YES → Order Capture; reference only after its answer; unknown
  answers finished by key in the background; others and the off switch → Sheet `lead`. `BOT_ORDERS` off (default) /
  pilot (staff numbers) / on.
- **Tests:** Order Capture 320 (+14), bot 68 (+19). Not deployed; release and pilot steps in the build plan section 8.
**Live (2026-10-24):** Order Capture v0.30.0 (`production` = `a7bf54c`, no migration), checks OK
(`docs/deployments/shared.md`). Bot 3.3.0 waits for its Railway variables (`BOT_ORDERS=pilot`, pilot phones).

### 2026-10-24 — WhatsApp Step 4: reorder reminders — live, off until set (v0.31.0, bot 3.4.0)
Design `docs/WHATSAPP_BUILD_PLAN.md` section 9 (owner, 2026-10-24: Order Capture sends the reminder itself; 10:30 IST;
area list deferred until the bot takes new customers).
- **Order Capture v0.31.0:** migration `0005_reminders.sql` (approved): append-only `customer_consents` (every
  Yes / No / Stop, kept forever) and `reminder_groups` (30 % holdout drawn once); `customer_messages` holds reminders
  and skip reasons. Staff tick "Agreed to WhatsApp reminders"; bot `POST /api/bot/v1/consent`; daily reminder job
  `POST /api/cron/reminders` (15 days after delivery, consent, no newer order, caps 100 customers / ₹500 / 8 weeks, a
  Twilio refusal stops it and alerts owners); owner page "Reminder pilot". New kind `order_capture.reminder_failed`.
- **Bot 3.4.0:** asks once after an order (again only 90 days after a no), records STOP / START, handles the reminder's
  three buttons.
- **Tests:** Order Capture 343 (+23), bot 82 (+14), platform 369.
- **Live 2026-10-24:** migration applied, `production` = `e15c585`, bot `7e308ae`; checks OK. **Not sending yet:** the
  owner sets `REMINDER_COST_PAISE`, the template SID in `TWILIO_WHATSAPP_SENDERS`, the cron-job.org job,
  `REMINDER_PILOT_START`, then `ORDER_REMINDERS=on` (build plan section 0).

### 2026-10-24 — Attendance: "See as worker" slip preview (v0.31.1)
Asked by the owner 2026-10-24 (see what staff will see before ticking "Can see own salary"). Staff → person → "See as
worker: <month> slip" opens the person's slip exactly as My salary draws it (shared `slipCard()`), with a note on the
tick and paid state; an unpaid month shows what Mark paid would save now. Owner + support only (`salary_view`). No
migration; SSO token unchanged. Notes: `apps/attendance-salary/NOTES.md`. Tests: Attendance 464 (+3). **Live 2026-10-24** (`production` = `226ac26`);
not yet tried on screen.

### 2026-10-25 — Order Capture: broken WhatsApp / bot settings are loud (v0.31.3)
Found by the owner 2026-10-25: the "Send a WhatsApp thank-you" tick box had vanished. Cause: on 24 Oct
`TWILIO_WHATSAPP_SENDERS` was replaced by the fragment `"reminder_content_sid": …` (the build plan said "add … to the
entry"), so the thank-you **and** the reminders were off silently. The owner restored the full value the same day.
Fix: a broken WhatsApp setting now shows a red note on the order page and the Reminder pilot page, and `/health` lists
broken WhatsApp / bot settings under `warnings` (still 200). New rule (`docs/STABILITY_PLAN.md` section 6 item 5):
settings steps give the complete value and check every older feature that reads it. No migration; SSO token
unchanged. Notes: `apps/order-capture/NOTES.md`. Tests: Order Capture 355 (+12). Not deployed.

### 2026-11-01 — Order Capture: brand tags on orders (v0.32.0) — built, not deployed
Asked by the owner 2026-11-01 (all orders in one list; tell Bluemins / Mr.Charge / Hemex apart). The owner sets a
**Brand** per product on Rates, pre-filled with a guess from the product name (the words before the size); an empty box
= no tag. Coloured tags on each order card, brand chips above the list (`?brand=`), a "By brand" table in the owner's
pending summary, a Brand column at the end of the CSV. Order Capture migration `0006_product_brand.sql` (approved by the
owner): `product_rates.brand` + UPDATE on that column only. Platform and SSO token unchanged. Notes:
`apps/order-capture/NOTES.md`. Tests: Order Capture 367 (+12). **Not yet verified:** on screen; not deployed.

### 2026-11-01 — Attendance: paid months locked for Office staff (v0.32.1)
Asked by the owner 2026-11-01. Once a month is marked paid for a person, Office staff (and Supervisors fixing Office
staff) can't add or cancel that person's times in it (server 403 + a note instead of Fix); the owner still can (it
flows to the next month); Undo paid opens it. No migration; SSO token unchanged. Notes: `apps/attendance-salary/NOTES.md`.
Also: paying on the last day leaves that day uncounted (it moves to the next month); the owner marks paid on the 1st.

### 2026-11-01 — Arrange launcher tiles + sortable Salary table (v0.33.0)
Asked by the owner 2026-11-01. **Launcher:** "↕ Arrange tiles" (↑ / ↓, Done / Cancel / Usual order), saved per person
to their account (`PUT /api/launcher/order`, `applyTileOrder` in `apps/platform/src/server/launcher.ts`); only modules
the person can open are kept; locked tiles stay last. Platform migration `0020_tile_order.sql` (approved: one row per
person, FORCE RLS, no audit: a display choice). **Attendance:** the Salary tab's PC table sorts by any column heading
(`SORT_BY` in `src/app/salary/salary-table.tsx`; "—" last, per-day rate × 30); not remembered, phone list unchanged.
SSO token unchanged. Tests: platform 374 (+6).

### 2026-11-01 — Job applications: "+ Add applicant" (v0.33.1)
Asked by the owner 2026-11-01 (few resumes; mostly calls, details typed in by the owner). Owner and HR desk add someone
who phoned or walked in: position, name, mobile, place, optional note, a required "they agreed to be kept 12 months"
tick; next J-number, same list / status / notes / CSV / 12-month removal. Resume optional (PDF or ≤ 3 photos), on the
form or later on the application's page; pages added, never replaced. New access row `add`; marked by
`consent_version 'plant-v1'`; history and Recent changes from audit rows; CSV "Came in" column. **No migration**;
platform and SSO token unchanged. CVs belong here, not in Document Store (it never deletes). Notes:
`apps/job-applications/NOTES.md`. Tests: Job applications 134 (+12). **Live 2026-11-01** (`production` = `781bda6`); not yet tried on screen.

### 2026-11-01 — Bank remarks, owner only (v0.34.0)
Asked by the owner 2026-11-01: each month they add Remarks / Party to the SBI statement for the accountant. Platform page
`/admin/bank-remarks` ("Bank remarks" on the owner dashboard), **owners only, refused on the server** for everyone else
(`ownerPageAccess` in `apps/platform/src/server/page-guard.ts`; owner: "no user, no staff access"). The Excel is read and
written in the browser (SheetJS `xlsx` 0.20.3); nothing is sent to or stored by PlantOps. Rules in
`src/lib/bank-remarks.ts`: your rules → remembered lines (payer name or description without reference numbers) → the
payer's name for money in (NEFT / UPI / IMPS) → a close guess → "To check"; remembered remarks live in the browser
(`localStorage`, per plant) with a backup file. Generic for any plant's owner. No migration; SSO token unchanged.
Tests: platform 392 (+18). Verified locally (temporary plant, headless Chromium at 390 / 1280 px, test files with
made-up lines; removed afterwards): teach from a remarked month, fill the next, edit, warning, download, rules page.
**Not yet verified:** the owner's real SBI export (name reading is built from the SBI layout in their screenshot).

### 2026-11-01 — Attendance: "Work starts at" — live (v0.35.0)
Asked by the owner 2026-11-01: Anmol, bindu, Gaja and Ramu scan at ~8:50 but plant work starts at 9:00. Optional **Work
starts at** in the Salary box; **rule 23** in `apps/attendance-salary/src/lib/salary.ts`: time before it on that India
date isn't counted (an 8:50 IN counts from 9:00), a later IN counts from the IN, empty = from the IN as before. Calendar
"Counted from 09:00", day page "Before 09:00 (not counted)"; real scan times unchanged. `RULES_VERSION` 8. Attendance
migration `0011_work_start.sql` (approved by the owner): `salary_settings.work_start_minutes`, null for existing rows,
grants unchanged. SSO token and platform unchanged. October was already paid for the four, so the owner sets it from
November. Notes: `apps/attendance-salary/NOTES.md`. Tests: Attendance 482 pass (+9). The date-dependent tests that turned GitHub's Tests red from 25 Oct
(Lab Records Form 1 from the 25th; Attendance on the 1st / after a 31-day month) are fixed in the tests (2026-11-02). **Live 2026-11-01** (`production` = `f79dab1`, migration 0011 applied);
the owner set 09:00 from November for Anmol, bindu, Gaja and Ramu (08:00 for reeta).

### 2026-11-01 — Order Capture: dates follow the tab — live (v0.35.1)
Reported by the owner 2026-11-01 (Delivered "today" showed only orders also entered today). The From / To dates now use
the day entered (Pending), delivered (Delivered) or cancelled (Cancelled); the first box is labelled "Entered from" /
"Delivered from" / "Cancelled from". No migration; SSO token unchanged. Notes: `apps/order-capture/NOTES.md`. Tests:
Order Capture 368 (+1). **Live 2026-11-01** (`production` = `a7fd238`).

### 2026-11-04 — Order Capture: phone calls + Delivery staff — built (v0.36.0)
Agreed with the owner 2026-11-04 (design, mock-ups, four decisions): `docs/CALLS_PHASE_PLAN.md`; one dated note per
phase in `apps/order-capture/NOTES.md`; how to set it up (MacroDroid): `docs/HANDBOOK.md` "Order Capture: phone calls".
- **Platform:** migration `0021_delivery_staff.sql` (role); `NO_ALERT_TICK_ROLES`, `DESK_ROLES.order_capture`, kind
  `order_capture.call` (`roles`, `noOwners`); a kind for named roles is offered only to them in settings; role button,
  Permissions line, tile "Calls".
- **Order Capture:** migration `0007_calls.sql` (`call_events`, `call_attended`, `ignored_number_changes`; FORCE RLS,
  SELECT + INSERT only). `POST /api/calls/v1` (key `occ_…` in `ORDER_CALL_KEYS`, outside the login proxy; ring rules,
  limits, bot error shape); "Customer called" to Delivery staff (first ring, again after 10 min); `/calls` (waiting,
  Attended, new caller → customer list via the shared `insertCustomer`), `/calls/ignored` (owner), `/calls/numbers`
  (owner + support); tiles (owner calls badge once the plant has a call; Delivery staff `desk` view).
- **Decisions (owner, 2026-11-04):** the plan as written; Delivery staff + Plant staff = Calls only; a new caller's
  number shown in the alert. **Made while building:** 🔔 for Delivery staff on Permissions (they do get an alert);
  Attended rows stay out of Recent changes; the owner keeps "N new today" until the plant's first call.
- **Found while building:** Odisha landlines (`0674 …`) read as mobiles under the shared `normalisePhone` rule (still
  dial correctly).
- **Tests:** platform 398, auth 70, Order Capture 455. Verified on `pnpm dev` per phase (curl calls, headless Chromium at
  390 / 1280 px, tiles through the platform; all test data removed).
- **Not yet:** deployed; MacroDroid on the owner's phone; the owner's checklist at plant 001 (plan Phase 5).

### 2026-11-06 — Attendance: how far back Office staff and Supervisors can fix — built (v0.36.1)
Reported by the owner 2026-11-06 (Office staff could add attendance for others many days back); owner's choice: set it
per person when giving the role. Manage users shows **"Attendance: can fix times up to N days back"** (0-31) for Office
staff / Supervisors (not owners); no number = 2. Platform migration `0022_fix_days_back.sql` (approved: one table, FORCE
RLS, SELECT / INSERT / DELETE). Attendance gets it as `fix_days_back` in the user status re-check (Attendance only,
kept in the module session by `packages/auth`) and refuses older add / cancel fixes on its own server; the day page shows
a note instead of Fix. Owners unlimited; paid-month lock unchanged. SSO token unchanged. Notes:
`apps/attendance-salary/NOTES.md`. Tests (all pass): platform 403 (5 new), Attendance 480 (6 new), auth 70. **Live 2026-11-06** (v0.36.2, `production` =
`79e8c81`; v0.36.1's build failed on a test type error). **Not yet:** on screen.

### 2026-11-06 — Sales ledger + Zoho import: plan approved; step L1 (Items) built (v0.37.0)
Asked by the owner 2026-11-06: "order entry → invoice → payment → order close, like Zoho Books", everything from Zoho
(items, customers, invoices, payments) in Order Capture, one page per customer. Plan, decisions and the Zoho files'
facts: **`docs/ZOHO_IMPORT_PHASE_PLAN.md`** (phases L1–L6). Decided: PlantOps makes a **bill** (statement of account,
never a tax invoice; Zoho stays for GST invoices, its number saved on the bill); imported invoices become bills; payments
imported; Zoho contacts without a mobile kept as "no phone yet"; numbers `B-0001` / `P-0001`; Owner + Order desk bill and
take payments, only the owner cancels; payments to the oldest bills first. Both migrations approved (platform `0023`,
Order Capture `0008` in L2).
**L1 built:** HSN + purchase rate on products (platform migration `0023_sku_hsn_cost.sql`), "Import Zoho items" on
Business details → Products (Zoho wins on name / SKU / HSN / purchase rate / status where Zoho changed since the last import, owner edits kept otherwise (v0.37.1, migration `0024_zoho_item_links.sql`, live 2026-11-06 `f30bc31`); PlantOps keeps size / pack / units;
owner only; preview → confirm). Modules get `hsn`, never `cost_rate`. Tests: platform 415 (+12). **Live 2026-11-06** (`production` = `ec66d49`, migration 0023 applied). Dry run of plant 001's
real `Item.csv` against the live products: 8 updated, 2 added, 6 kept, 50 purchase items skipped.
**L2 + L3 built (v0.38.0, not deployed):** Order Capture migration `0008_ledger.sql` (7 tables: bills, bill lines,
payments, allocations, adjustments, Zoho contacts, imports), money rules `src/lib/ledger.ts`, owner-only **Customers →
Import from Zoho** (Contacts + Invoices + Payments Received CSVs; preview must match Zoho; re-import adds only what's
new; contacts' opening balances become `OB-…` bills; never creates customers, links only a unique same mobile) and
**Customers → Match Zoho customers** (owner: every Zoho contact and customer in one of three lists; link / unlink / add
as new customer). Plant 001's real files checked: billed ₹33,97,724.12, received
₹32,93,400.02, due ₹1,04,896.26 = Zoho; 224 contacts linked, 880 to match; 42 of 86 delivered orders linked. Tests: Order Capture 503 (+48). **Live 2026-11-06** (`production` = `599c7d9`, migration 0008 applied).
Next: L4 customer page + Bills / Payments tabs + statement + "Match after import" (owner, 2026-11-06).
**L4 + L5 built (v0.39.0):** Orders | Bills | Calls; Bills and Payments lists (owner CSV); a bill's page; a customer's
account (Bills / Orders / Payments / Statement with print + CSV); **Make bill** (B-0001…, advance used first) and
**Receive payment** (P-0001…, oldest bills first or ticked, rest = advance) for owner + Order desk; owner cancels a bill
or payment with a reason; "Closed" orders; Undo delivered refused while a bill is open; bell alerts for payments and
cancellations (3 new `NOTIFICATION_KINDS`). No migration. **Live 2026-11-06** (`production` = `12e954e`). Next (owner to order): credit notes, aging / sales reports,
payment reminders, walk-in bills, Zoho GST send queue.
**Decided by the owner (2026-11-06): from 6 Nov 2026 plant 001's bills and payments are made in PlantOps** (Make bill,
Receive payment); Zoho only for GST invoices (number typed on the bill). Zoho holds everything up to 5 Nov (imported
6 Nov). No more Zoho invoice / payment imports. 6 orders delivered on 6 Nov need PlantOps bills; orders delivered up
to 5 Nov are billed in Zoho (42 linked, the rest to link by hand). Proposed guard (asked): Make bill refused before
the Zoho export date; re-imports skip invoices / payments dated on or after it.

### 2026-11-07 — Make bill like Zoho + "Needs GST invoice" → Zoho (v0.41.0 live, v0.42.0 built)
Asked by the owner 2026-11-07 ("no difference between delivered and bill"; "a tick mark … sent / imported to Zoho";
"see it in one screen and then export"). Plan, decisions, mock-ups: `docs/BILL_FIELDS_PHASE_PLAN.md`.
- **v0.41.0 (B1, live 2026-11-07, `5b3e6e6`):** platform migration `0026_gst_fields.sql`: plant GSTIN on Business
  details (shape + state + check character, `packages/types/src/gst.ts`) and GST rate per product (0/5/12/18/28/40, set
  by the owner; the Zoho items import never touches it because Zoho's item rates were out of date). Modules get
  `gst_rate` with products, `gstin` with branding.
- **v0.42.0 (B2–B4, live 2026-11-07, `4c9116e`):** Order Capture migration `0009_bill_fields.sql`; Make bill with bill date,
  terms, salesperson + vehicle (separate, from the last bill), line descriptions, discounts, adjustment, notes, private
  note; the GST tick (auto with a GSTIN; CGST + SGST / IGST; rates incl. GST or on top); Bills → GST invoices to make
  (one screen, Download for Zoho as a Zoho-import CSV, sent / done); Rates → Bill settings. SSO token unchanged.
  Tests: platform 423, Order Capture 626. Notes: `apps/order-capture/NOTES.md`. **Live 2026-11-16** (`1239a0c`, migration `0025` applied first).
- **Next:** the owner tries one GST bill and imports the file into Zoho once.

### 2026-11-07 — Reports (B5): Sales by Item / Customer (v0.43.0, live 2026-11-07, `7bfc55a`)
Owner 2026-11-07: a Reports card on the dashboard (**owner only**), Sales first; month / quarter / salesperson are
**filters**, not separate reports. Plan + mock-ups: `docs/REPORTS_PHASE_PLAN.md`. Order Capture `/reports` +
`/reports/sales/item|customer` (filters, CSV, print; PlantOps + Zoho bills; `src/lib/report.ts`); platform dashboard
card (`ReportsCard`, `/api/launcher/reports`, summary view `reports`). No migration; SSO token unchanged.
**Every future report goes into this Reports section** (owner). Next: the owner checks Oct 2026 against Zoho;
later sections (Receivables, Payments, GST, Stock, Attendance) when the owner orders them. **Renamed "Order Capture" →
"Sales" on screen (owner, 2026-11-07; v0.43.1):** the module id `order_capture`, `apps/order-capture`,
`orders.bluemins.life`, roles and data keep their names; docs may still say Order Capture (= the Sales module).

### 2026-11-07 — Customers card + customer page like Zoho, Part 1 (v0.44.0, live 2026-11-07, `1eed8f9`)
Owner 2026-11-07; plan + mock-up `docs/CUSTOMER_PAGE_PHASE_PLAN.md`. Owner-only **Customers** card on the dashboard
beside Reports (summary view `customers`: customers, money due, Zoho contacts to match). Sales customer page tabs
**Overview** (contact, Billing & GST, Zoho contacts, timeline) / **Transactions** (Bills + Payments tables with filters
and totals) / Orders / **Statement** (quick ranges, plant name + GSTIN). Sales header says "Sales". No migration; SSO
token unchanged. Tests: Sales 656, platform 425. **Then Part 2** (v0.45.0, below: owner edits all fields incl. mobile with a reason,
comments, contact persons, shop location "📍 Save my location here" incl. Delivery staff, Zoho Contacts fill): Sales
migration `0010` to show the owner first.

### 2026-11-07 — Customer page Part 2 + GST details (v0.45.0, live 2026-11-07, `56610a8`)
Owner approved migration `0010` (Sales). **Rule D8:** in Sales the customer's name is the calling name everywhere; the
GST details (legal name, GSTIN, treatment, billing address, state) are separate and used only by GST bills and the Zoho
file ("Customer Name" = legal name). Owner Edit of every field (mobile with a reason), Comments, Contact persons, shop
location ("Save my location here" for owner / Order desk / Accounts / Delivery staff; pasted Maps link by the owner;
Shop locations screen without money). Make bill's GST details saved on the customer; GST bills keep a bill-to copy.
SSO token unchanged. Tests: Sales 693, platform 425. Migration `0010` applied on the shared copy before the deploy.
**Next:** the owner tries 📍 on a phone and one GST bill → Zoho import; Part 3 = Zoho Contacts fill (empty fields only).

### 2026-11-07 — Match Zoho: link all contacts with no mobile to one customer (v0.45.1, live 2026-11-07, `13d4537`)
Owner 2026-11-07: staff couldn't take payments on unlinked Zoho contacts (Receive payment is per customer). Match →
To match gets "Link all N to one customer" (owner): the customer with the typed mobile (or a new one); every unlinked
contact without a mobile is linked, one `zoho.match` audit row each (unlink one by one later). Plant 001: ~346 → Retail
Customer 7999293831; staff tick the bill on Receive payment. No migration; SSO token unchanged.

### 2026-11-07 — Match Zoho: "Link by mobile" (v0.45.2, live 2026-11-07, `6a1ac31`)
Owner button on Match → To match: a contact whose mobile is a customer's is linked to it; a contact with a mobile no
customer and no other unmatched contact has becomes a new customer (Zoho name, place from the brackets) and is linked;
mobiles shared by several contacts stay for the owner. Plant 001: 102 + 343 linked, 80 left. No migration.

### 2026-11-07 — Link by mobile: one customer per shared mobile (v0.45.3, live 2026-11-07, `cdda2ca`)
Owner: "first take all to PlantOps, then a strategy to merge". Contacts sharing a mobile no customer has → one new
customer per mobile (named after the contact billed last), all linked. Plant 001 before the press: 1,056 of 1,104
linked, 48 left on 21 mobiles; 766 customers. No migration. Next: the merge strategy with the owner.

### 2026-11-07 — Sales: WhatsApp thank-you only for chosen brands (v0.45.4, live 2026-11-07, `05eb98b`)
Owner: no thank-you tick for Mr.Charge orders, only Bluemins. Optional `"thanks_brands": ["Bluemins"]` in the plant's
`TWILIO_WHATSAPP_SENDERS` entry: the tick shows only when the order has a product of those brands (Rates brand, else the
name's guess); else a plain note, and the server refuses. No migration; SSO token unchanged. Tests: Sales 700. Owner to add `thanks_brands` on Railway.

### 2026-11-07 — Sales: "Buying & paying" on a customer's page (v0.47.0) — live 2026-11-07 (`f6cddcb`)
Owner 2026-11-07. Top of a customer's Overview: average days to pay (+ "usually within", late bills, oldest unpaid,
paying slower / faster lately), usual gap between orders, next order expected / late, usual order, products stopped,
bills per month April–March with last year (year picker), this FY so far vs last year, customer since, average bill.
Bill value throughout (Zoho history + PlantOps); unbilled orders count as purchases (not for Marketing staff). Pure rules
`apps/order-capture/src/lib/customer-insights.ts`; nothing stored; no migration; SSO token unchanged. Notes:
`apps/order-capture/NOTES.md`. Tests: Sales 854 (+13). **Next:** "Due to reorder" list on the Customers screen.

### 2026-11-08 — Sales: free boxes on the order (v0.48.0) — built, not deployed
Owner 2026-11-08 (O-0100 "12+1 free" could only go in the note). Plan + mock-ups `docs/FREE_BOXES_PHASE_PLAN.md`.
"+ Add free boxes" on New order / Change (any product, quantity only, never charged; worth = the customer's rate);
shown with a FREE tag on the order, list, WhatsApp copy (load totals count them), pending summary, CSV; Make bill copies
it at ₹0 (worth as the discount; Zoho file row price = discount); Sales by Item gets a Free column. Sales migration
`0011_free_lines.sql` (approved: `free` on order and bill lines, checks, one paid + one free line per product). Platform
and SSO token unchanged. Notes: `apps/order-capture/NOTES.md`. **Next:** deploy (migration first), then fix O-0100.


### 2026-11-08 — Drop (customer app) Phase 1: switch, extra phones, login — live (v0.49.0, 2026-11-09)
Plan `docs/CUSTOMER_APP_PHASE_PLAN.md` (approved by the owner 2026-11-08, decisions D1–D6; background
`docs/CUSTOMER_APP_PLAN.md` sections 18–20); mock-ups https://claude.ai/artifact/N3Mz1ucytpBxbJqbje8ypE. Phase 0 done:
D-U-N-S requested for PureVibe Enterprises (ref DR110820263662512338; Play Console organisation account when it
arrives), WhatsApp login template `drop_login_code_v1` (`HX701c5de329b39705cfa1c152c931c4b7`) approved, Firebase project
`drop-purevibe` with Android app `life.bluemins.drop`. Sales migration `0012_drop_access.sql` (approved): Drop switch +
brands, extra phones (one shop per phone, also a database trigger), login codes (HMAC only) and 90-day app sessions
(SHA-256 only). Staff: Drop card on the customer's Overview (owner) and `/customers/[id]/drop` (Order desk: extra phones),
Customers → Drop shops. An extra phone is the same shop for the bot, Calls, New order and the customer list. Customer
API `/api/app/v1/login/start|verify`, `logout`, `session` (header `x-drop-app`; same answer for every number). New
settings on `order-capture`: `DROP_APPS`, `DROP_CODE_SECRET`, `login_content_sid` in `TWILIO_WHATSAPP_SENDERS`. Platform
and SSO token unchanged. Tests: Sales 921. Notes: `apps/order-capture/NOTES.md`. **Live 2026-11-09** (`2e21f24`, migration
`0012` applied, settings set; deploy record `docs/deployments/shared.md`); no shop switched on yet. Rates brands set by the
owner (Bluemins, Mr.Charge, Hemex, Bluemins 20L; empties none). Next: Phase 2 (Home data), then design Phase 4 content
(owner: brand-wise content push, see the phase plan's Phase 4 note).

### 2026-11-09 — Attendance: a person's own holiday list (v0.53.0) — built, not deployed
Asked by the owner 2026-11-09 for Ramu (plant 001), from the plant's 2026 holiday sheet. Staff → person → **Holidays**
(owner; support reads): paste the sheet from Excel with **Start from** (owner: from November 2026, so Dussehra is not
paid) or add one day; per choice group the owner marks one festival as **choice leave**. **Rule 24** in
`apps/attendance-salary/src/lib/salary.ts`: a Paid holiday is a paid day (worked = the day + 1 extra day's pay, at most
a full day); a choice leave is paid when not worked; months already marked paid can't change. The month calendar shows
the Paid holidays only ("🎉 Diwali"); choice leave only on the salary page, slip and CSV. Attendance migration
`0012_person_holidays.sql` (approved: one append-only table, FORCE RLS, SELECT + INSERT). Platform and SSO token
unchanged. Notes: `apps/attendance-salary/NOTES.md`. Tests: Attendance 500 (+20). Owner after deploy: paste Ramu's list
from November, then cancel the 8 h added on 8 Nov (he didn't work Diwali).

### 2026-11-09 — Drop Phase 5: the customer app — live (v0.54.0, Drop 0.2.0)
`apps/drop` (Capacitor 8 + React 19 + Tailwind 4 + Konsta UI; plan `docs/CUSTOMER_APP_PHASE_PLAN.md` Phase 5): login
(phone + WhatsApp code), Home, Points, Polls; session in Android secure storage; plant name / colour / logo / support
phone from the new Sales `GET /api/app/v1/look` and `/logo` (no login, public things only). Debug-signed APK sent to a
few shops directly (Play comes in Phase 7). Fixed before release: a crash on tab switch (an effect returned
`scrollTo`'s Promise). Drop icon, themed icon and splash. Also v0.53.1: owner's Sales front page links Drop polls,
"Fill in a sample poll", poll pages show the last open day. No migration; SSO token unchanged. Tests: Sales 1,018,
Drop 12. **Next:** Phase 6 (push notifications) in plan mode.


### 2026-11-09 — Drop Phase 6: push notifications + the bottle's look — live (v0.55.0, Drop 0.3.1)
Sales migration `0015_drop_push.sql` (approved: `app_devices`, `app_push_outbox`; FORCE RLS, SELECT + INSERT, removal /
retry columns only). FCM HTTP v1 without an SDK (`FCM_SERVICE_ACCOUNT` on `order-capture`); pushes for order received /
delivered (the shop's Drop brands, sizes and boxes, never money), new poll, free box, points ending (1 Dec, 15 Jan);
sent after the answer and by `POST /api/cron/drop-push` (cron-job.org, every 5 min, POST). Platform kind
`order_capture.drop_push_failed`. Drop 0.3.1: push (asks after login, tap opens the tab) and the label's look (owner's
mock-up https://claude.ai/artifact/WAxBV11GadnCSzAgm8KED8: brand colour #2a3a9a in Business details, sky-blue water,
square ribbed bottles in three sizes, icon B with the water wave). **Verified on the owner's Android phone:** sign-up
21:54, "New poll" push 22:00, new icon on the home screen. SSO token unchanged. Tests: Sales 1028, platform 426, Drop
12. **Next:** Phase 7 (privacy policy, Play Store after the D-U-N-S number, pilot shops); rotate `CRON_SECRET` (it
appeared in a screenshot).

### 2026-11-10 — Reports: Receivables (v0.56.0) — live 2026-11-10 (`34b1660`)
Owner 2026-11-10 (from Zoho's Receivables list, "filters like Sales by Item"). Reports → **Receivables**: Customer
Balances, Aging Summary, Aging Details, Bill Details; period or "as of", age by due / bill date, 15- or 30-day bands,
salesperson / place / vehicle, group by, CSV + print. With GST; opening balances count; cancelled bills / payments left
out completely (owner). Plan `docs/REPORTS_PHASE_PLAN.md` section 6; `apps/order-capture/src/lib/receivables.ts`. Owner
only (support reads). No migration; SSO token unchanged. **Checked 2026-11-10** on a local copy of plant 001's rows
against Zoho's AR Aging Summary 05/11/2026 (₹1,06,306.26 vs PlantOps ₹1,06,196.26: the ₹110 = three bills changed in
PlantOps after the import + one opening balance; plan section 6). The three bills: changed on purpose by the owner, PlantOps is right (2026-11-10). **Next:** the owner opens Receivables live.

### 2026-11-10 — Reports: Order to Payment (v0.57.0) — live 2026-11-10 (`b45b4db`)
Owner 2026-11-10 (mock-up with plant 001's orders approved: https://claude.ai/artifact/VUbSpP5peyr332yuX9pSCS). Reports →
Sales → **Order to Payment**: Board (a column per stage) and List (stage cards + table, CSV, print): Pending → Delivered,
not billed → Billed, not paid → Part paid → Paid, days waiting, overdue; filters period / customer / salesperson /
place / brand / only overdue / show cancelled. **Zoho and PlantOps bills are one ledger** (owner: "do not
differentiate"): an old order whose Zoho bill isn't linked to it shows as Delivered, not billed (plant 001: 36 orders,
₹1,37,790) until linked; a "link a bill to an order" action is the follow-up. Owner only (support reads). No migration;
SSO token unchanged. Plan `docs/REPORTS_PHASE_PLAN.md` section 7. Tests: Sales 1054 (+13).

### 2026-11-10 — Link bills to orders (v0.58.0) — live 2026-11-10 (`9a9e80a`)
Owner 2026-11-10 ("let's fix it"; the owner works through them as time allows). `/bills/link` (from Order to Payment):
every delivered order without a bill with up to 3 suggested Zoho bills, link by bill number, "Link all N sure matches"
(plant 001: 11); order page "Link the bill" and Unlink with a reason. Owner only (support reads); linking moves no money
(a Retail Sales bill stays in its account); Zoho-imported bills only. No migration; SSO token unchanged. Plan
`docs/REPORTS_PHASE_PLAN.md` section 8.


### 2026-11-10 — Reports: Order flow check (v0.59.0) — live 2026-11-10 (`5d6e109`)
Owner 2026-11-10: the order measures of `docs/ORDER_FLOW_LEAN_ANALYSIS.md` (sections 2 and 4.5) on a page so they can
repeat the check themselves. Reports → Sales → **Order flow check** (`/reports/flow-check`): same / next day, pending over
2 days, changed after saving, delivered with a bill (each with target + first check), pending now, delivery speed, week
by week, who enters / delivers, time of day, cancels, look-alike places. Owner only (support reads). No migration; SSO
token unchanged. Tests: Sales 1088 (+11). **Next:** the owner runs it, then picks from what's left (daily action agent,
pending vs stock, place list, purchase list).

### 2026-11-10 — Purchases P1: Zoho import + Purchases tab in Sales (v0.60.0) — live 2026-11-10 (`8897061`)
Owner 2026-11-10 ("add all the purchases to PlantOps"; plan `docs/PURCHASES_PHASE_PLAN.md`, decisions in its section 1).
A **Purchases** tab inside Sales (owner, Accounts; support reads; Store keepers later, P5): Purchase bills, Payments made,
Vendors, a vendor's page, a purchase bill's page; owner-only **Import from Zoho** (Vendors, Items, Bill, Vendor_Payment
CSVs; preview must match every Zoho balance; again = nothing new). Zoho's bills 1–46 → PB-0001…, payments PM-…; payments
kept as Cash / Petty Cash (owner corrects later). Sales migration `0016_purchases.sql` (approved): seven new tables, FORCE
RLS, no DELETE. Platform and SSO token unchanged. Plant 001's real files checked by a test: 16 vendors, 46 bills =
₹22,02,844.00, all paid. Tests: Sales 1123. Notes: `apps/order-capture/NOTES.md`. **Live 2026-11-10:** migration `0016` applied; plant 001's Zoho
purchases imported (16 vendors, 46 bills ₹22,02,844.00, all paid; `docs/deployments/shared.md`). **Next:** the owner opens Purchases, then P2 (enter vendors, purchase bills and payments; mock-ups first).

### 2026-11-10 — Purchases P2: Accounts enters purchases (v0.61.0) — live 2026-11-11 (`e3f94ea`)
Owner 2026-11-10 ("start building it; the account guy will add the data"). Owner + Accounts: add / edit vendors, **Record
purchase bill** (items, GST % per line, CGST + SGST or IGST from the vendor's state, rounding, live total, "Paid now"),
**Pay vendor** (oldest first or ticked, rest = advance used by the next bill), correct a payment's mode (the imported Cash
/ Petty Cash ones). Owner only: cancel a purchase bill / payment with a reason. Owners get bells (3 new
`NOTIFICATION_KINDS`). No migration; SSO token unchanged. Notes: `apps/order-capture/NOTES.md`. **Next:** P3 (Payables +
Reports → Purchases).

### 2026-11-10 — Purchases P3 + P5 (v0.62.0) — live 2026-11-11 (`e3f94ea`)
Owner 2026-11-10 ("P3, P4 and P5 together"; decisions in `docs/PURCHASES_PHASE_PLAN.md` section 1, 10–13: expenses in the
Cash book only, vendor credits later, Floor Stock link later). **Payables** (`/purchases/payables`, owner + Accounts: owed
per vendor by days late, less advances) and **Reports → Purchases** (owner: by item, by vendor, GST paid per month).
**Store keepers open Sales for "Purchases received" only** (date, vendor, item, quantity; never prices): `PAGE_VIEW_ROLES`
/ `pageViewIn` in `packages/types`, `canAccessModule` allows it, Sales `Who = "store"`, tile "Purchases received" with the
new summary view `purchases` (counts only), never Sales alerts. No migration; SSO token unchanged. **Deploy Sales before
the platform.** Notes: `apps/order-capture/NOTES.md`. **Live 2026-11-16** (`1239a0c`, migration `0025` applied first).

### 2026-11-11 — Cash book C1: petty cash in Sales (v0.63.0) — live 2026-11-11 (`c799a2d`)
Owner 2026-11-10: replace the WhatsApp group "RB payments" (petty cash) with a **Cash** tab in Sales. Plan, decisions,
mock-ups: `docs/CASHBOOK_PHASE_PLAN.md` (C1–C5; C2 20 L customers, C3 van report, C4 Attendance advances, C5 reports).
C1: owner starts the book with the cash counted; owner + Accounts enter expenses, staff cash, money in / out (C-0001…,
cash day + work day "for 7 Nov", ≤ 7 days back, only after the last close) and close the day by counting the box
(expected = last count + in − out; a difference needs a reason); owner cancels entries and corrects the last close (new
version, reason); month cash book; owner's expense types and vehicles. Sales migration `0017_cash_book.sql` (approved:
4 new tables, FORCE RLS, no DELETE, `cash_tenants()`). Kinds `order_capture.cash_closed` (bell), `cash_short` (≥ ₹100),
`cash_expense` (≥ ₹2,000), `cash_not_closed` (Sales daily job 07:00). Staff cash takes a typed name until C4. SSO token and
platform database unchanged. Tests: Sales 1227 (+15 cash), platform order-capture 13. Checked locally at 390 / 1280 px.
**Next (owner 2026-11-11):** C2 (20 L customers from the Pure Pani pending report, as opening balances + collections;
migration `0018` approved, incl. `bills.source` 'opening') then C3 (van report per brand per product); the owner starts
using the cash book after C3. Handover: `docs/CASHBOOK_PHASE_PLAN.md` section 0.

### 2026-11-11 — Cash book C2: 20 L customers and collections (v0.64.0) — live 2026-11-11 (`6ab6284`)
Owner 2026-11-11 (C2 "as recommended", migration approved). **Cash → 20 L → Import list** (owner): the 20 L pending report
(Excel, read in the browser) → preview → confirm: Sales customers with a "20 L" mark and what they owe as an opening bill
`OB20-<ref>` (no B-number, never a sale; Receivables and statements count it); rows whose mobile is already a customer
add to them; rows with no real mobile (plant 001: 17 empty + 10 placeholders, ₹4,036) left out unless a mobile is typed;
the same file again adds nothing. **+ Collection** on the day sheet (owner, Accounts): customers + amount + Cash / Online;
the cash goes into the cash book at once (kind `collection`, C-number). **Owner, 2026-11-11: a collection must not update
billing directly**: each line waits in **Cash → To post** until the owner or Accounts posts it (a payment, Receive
payment's rules, maybe on another customer) or turns it down with a reason. Sales migration `0018_jar_customers.sql`
(approved, widened the same day): `jar_imports`, `jar_customers`, `collection_lines`, `collection_posts` (FORCE RLS, SELECT
+ INSERT only), `bills.source` + `'opening'`, `cash_entries.kind` + `'collection'`. Platform and SSO token unchanged. Notes:
`apps/order-capture/NOTES.md`; plan `docs/CASHBOOK_PHASE_PLAN.md` sections 0 + 6b. Tests: Sales 1,253 (+26). The owner
imported the 20 L list and tested it (2026-11-11).

### 2026-11-11 — Cash book C3: van report (v0.65.0) — live 2026-11-11 (`755687e`)
Owner 2026-11-11 ("Build C3", migration `0019` approved, "not paid" lines wait in To post). **+ Van report** on the cash
day sheet: vehicle, who drove, trip day, boxes sold per product grouped by brand (rate = last van report, else Rates;
optional loaded / returned placeholder), not paid, collected from customers (Cash / Online), online, meal, tiffin, diesel,
toll; cash to hand in worked out live (Mini 21 Oct = ₹1,150 and 7 Nov = ₹5,200 from the chat), cash handed in, short /
extra (₹100+ → `cash_short` alert). One `van` cash entry for the cash handed in; collected lines (C2) and **"not paid"
lines wait in Cash → To post** (posting a not-paid line = a B-number bill "Van sale (Mini, 7 Nov)", no GST, vehicle and
salesperson set). Report page with Copy as WhatsApp message; Cash → Vans list. Sales migration `0019_van_reports.sql`
(4 new tables, FORCE RLS, SELECT + INSERT only; `cash_entries.kind` + `'van'`). Platform and SSO token unchanged. Notes:
`apps/order-capture/NOTES.md`; plan `docs/CASHBOOK_PHASE_PLAN.md` sections 0 + 6c. **Next:** the owner starts the cash book (vehicles Mini + Pickup, Accounts for Anmol and Bindu); C4 (Attendance advances).
**v0.65.1 (owner, testing live, 2026-11-11):** the van form takes **one "Total sales on the trip" amount** (no products ×
rates); a new customer is entered as a Sales order first. No migration.

### 2026-11-11 — Cash book: where things stand (end of day)
**Live:** C1 (day sheet, close the day, cash book), C2 (20 L customers + collections), C3 (van report), Sales v0.65.1.
**Owner done 2026-11-11:** 20 L list imported and tested; vehicles Mini + Pickup; Anmol and Bindu = Accounts; **cash book
started**. **From 2026-11-12:** run alongside the WhatsApp group "RB payments" for about a week, comparing cash in hand each
evening.
**Rule (owner, 2026-11-11):** nothing entered in the cash book changes a customer's bills by itself: collections and
van "not paid" lines wait in **Cash → To post** until the owner or Accounts posts them.
**Next sessions (handover: `docs/CASHBOOK_PHASE_PLAN.md` section 0):**
1. **C4:** staff cash "Advance against salary" → Attendance advances automatically (Attendance migration `0013`
   `salary_advances.source_ref` + a Sales→Attendance key `atc_…`; plan section 5), "Open with staff" list, staff names
   from Attendance. Plan first; **ask** before the migration and the key.
2. **C5:** Reports → Cash (cash book by period, expenses by type incl. van meal / diesel, van sales, shorts), the cash
   tile, then stop the WhatsApp group.
3. Open: Pickup report of 1 Nov is ₹1,000 off in the chat (₹9,780 worked out vs ₹8,780 posted).


### 2026-11-12 — Staff app for Android ("PureVibe" APK) — live (v0.66.0), plan closed
Owner 2026-11-11 / 11-12: an APK so employees install PlantOps without "Add to Home Screen", shared on WhatsApp (no Play
Store). Plan `docs/STAFF_APP_PHASE_PLAN.md` (complete). A Trusted Web Activity (Bubblewrap) around `app.bluemins.life`
plus the 7 module addresses; package `life.bluemins.plantops`, named **PureVibe** on the phone with its own icon (water
drop, one for all brands); separate from the customer app Drop. Every app serves `/.well-known/assetlinks.json`
(`assetLinksResponse()` in `packages/auth`, outside each login gate; `STAFF_APP_SHA256` on each service, empty = 404).
Screens and pushes still come from the server, so every release reaches the app with no reinstall. `apps/staff-app/`
holds the manifest, icons and build notes (not deployed); key in `~/projects/android-tools/keys/`. No database,
permission, tenant or SSO token change. Tests: auth 90. **Leftovers (TODO, low):** Job applications redeploy (still 404),
the phone checklist, HANDBOOK section.

### 2026-11-12 — Cash book C4: staff advances linked to Attendance + "With staff" — live (v0.67.0)
Plan for everything left in the cash book (C4–C8) approved by the owner 2026-11-12: `docs/CASHBOOK_PHASE_PLAN.md` section 9.
- **Sales:** an "Advance against salary" goes to a picked employee (Plant staff) and is sent to Attendance after the save
  (sent ✓ / refused with the reason + owners' bell `order_capture.cash_advance_failed` + Send again / waiting, retried by
  the daily job). "Took back" for an advance names it, ≤ what is left, after Attendance's yes. Cancelling an advance
  sends a correction. **With staff** (`/cash/staff`): plant-spending cash per person (given − brought back − spent) with
  "+ Spent from this cash", open advances with their Attendance status. Migration `0020_staff_cash_link.sql` (approved:
  `attendance_sends`, `staff_cash_spends`, `cash_entries.returns_entry_id`, "Took back" purpose; FORCE RLS, no DELETE).
- **Attendance:** `POST /api/cashbook/v1/advances` with a per-plant key `atc_…` (`ATTEND_CASHBOOK_KEYS`, SHA-256 only;
  `pnpm --filter attendance-salary cashbook:key`); same rules as the owner's advance form; a return refused once that
  month is paid (owner). Migration `0013_cash_book_link.sql` (approved: `salary_advances.source_ref`, unique per plant).
- **Decisions (owner, 2026-11-12):** cash advances only in the cash book (Attendance's form for bank / UPI); a cash return
  for a paid month refused; advances typed before the link stay as they are. The owner also imports the 20 L "Remaining"
  report each month (C5, next).
- SSO token unchanged; platform: one notification kind. Tests: Sales 1,275 (+12), Attendance 506 (+6), platform 428;
  typecheck and all three builds pass. **Live 2026-11-12** (`8444a57`; Railway variables set, Attendance accepts plant 001's
  key). **Not yet:** the owner's test advance between the two live services.

### 2026-11-12 — Cash book C5: 20 L month update — live (v0.68.0)
Owner 2026-11-12 ("I will import customer remaining each month"). Cash → 20 L → **Month update** (owner only): the other
app's Remaining report per month; per 20 L customer the report's Remaining minus PlantOps' 20 L due (OB20 + earlier
month bills) becomes a **20 L month bill** `J20-<ref>-<YYYY-MM>` (source `jar_month`, dated the month end, due the same
day); same = nothing; lower / negative = flagged; customers who also buy boxes (or share a customer with another 20 L
ref) are **left for the owner** to type an amount. Once per month; "Undo <month>" cancels its bills (not while one has a
payment). Sales migration `0021_jar_months.sql` (approved: `bills.source` + `jar_month`, `jar_imports.kind` / `month`, new
append-only `jar_month_lines`, FORCE RLS). Platform and SSO token unchanged. Notes: `apps/order-capture/NOTES.md`. **Live 2026-11-16** (`1239a0c`, migration `0025` applied first).
Tests: Sales 1,281 (+6, `test/jar-month.test.ts`); typecheck and build pass. **Live 2026-11-12** (migration `0021` applied, `production` = `f650a1a`). **Next:** C6 (cash payments into the cash book only when ticked, owner 2026-11-12); handover: `docs/CASHBOOK_PHASE_PLAN.md` section 0. The owner runs November's month update at the start of December.

### 2026-11-13 — Sales: one pending order per customer (v0.68.1) — built, not deployed
Owner 2026-11-13. Staff (owner + Order desk) can't enter a new order for a customer who has a pending one: 409 naming it,
and the New order screen shows the pending order with "Change O-0123". No override (owner). The WhatsApp bot may still
add a second order (owner: "staff only"). Checked under the per-plant save lock. No migration; SSO token unchanged.
Notes: `apps/order-capture/NOTES.md`. Tests: Sales 1,286 (+5).

### 2026-11-13 — Sales: Accounts may undo a delivery and cancel bills / payments (v0.68.2)
Owner 2026-11-13. Accounts (not only owners) may Undo delivered (still refused while the order has an open bill), cancel a
bill and cancel a payment, each with a reason. Order desk alone still can't. No migration; SSO token unchanged. Notes:
`apps/order-capture/NOTES.md`. Tests: Sales 1,286.

### 2026-11-13 — Sales: Zoho GST invoices file fixed (B-26, v0.69.0)
Owner 2026-11-13 (raised to P1). Zoho's import left the required **Invoice Date** unmapped: the BOM at the start of the
file was glued to that column name. The Zoho file now has no BOM; "Salesperson" uses Zoho's import name; **Invoice Date =
the day the file is made** (the Zoho import day; due date from the bill's terms); **Salesperson on GST invoices** set once
on Rates → Bill settings (owner: "Dillip"). Invoice numbers stay B-numbers; Zoho auto-generates INV numbers (owner). Sales
migration `0022_gst_salesperson.sql` (approved: one column on `bill_settings`). Platform and SSO token unchanged. Notes:
`apps/order-capture/NOTES.md`.

### 2026-11-14 — Plant board: a whiteboard for every role (v0.70.0) — live 2026-11-14 (`4820407`)
Asked by the owner 2026-11-14 ("a white board, anyone of any role can write; staff plan the next day"); mock-up
https://claude.ai/artifact/2wTvFMEyHQBDS153j5EiNZ. Inside the **platform** (`/board`), no new service (owner: no extra
cost). Every logged-in plant user, any role (Plant staff only too), reads and writes: cards for today up to 7 days
ahead, ≤ 300 characters; the writer edits / removes their own card while its day hasn't passed; the owner removes any;
anyone ticks done (shows who). Board shows 7 days back. Opens on Today before noon IST, Tomorrow after. No notifications
(owner). Launcher card "Plant board" for everyone (`/api/board/summary`), and a 📝 link next to the 🔔 in every module
header (`BoardLink` in `packages/ui`, `kit.boardUrl()`), so staff who skip the launcher reach it. Platform migration
`0028_plant_board.sql` (approved: `board_cards`, FORCE RLS, SELECT + INSERT and UPDATE on text / done / removed columns
only, no DELETE; a removed card keeps its row; edits and removals audited `board.edit` / `board.remove`). Not in the
support view. SSO token unchanged. Code `apps/platform/src/server/board.ts`. Tests: platform board 9.

### 2026-11-14 — Field day log Phase 1: lookup ticket + 📍 Map on orders (v0.71.0) — live 2026-11-15 (`def19db`)
Phase 0 done the same day (`docs/FIELD_DAY_PHASE_PLAN.md`: ❓ points decided as proposed, mock-ups approved,
https://claude.ai/artifact/EutRdTDJaBw7tHpHLXcUCq). Phase 1 = the Sales / platform half; Attendance's screens are Phases 2–3.
- **Lookup ticket** (owner's choice over a per-plant key): `LOOKUPS` / `lookupAllowed` / `LookupTicketPayload` in
  `packages/types` (only Attendance → Sales, scopes `customers` and `customer_location`); platform
  `POST /api/m/tenants/:tid/lookup-ticket` (module credentials, plant active, both modules on; 60 s, `purpose: "lookup"`,
  answers the target's base URL; nothing stored); `fetchLookupTicket` / `verifyLookupRequest` in `packages/auth`.
  Never a login, summary or support token. **SSO token unchanged.**
- **Sales:** `GET /api/plantops/customers?q=` (name / place / phone search, never the phone in the answer) and
  `POST /api/plantops/customers/:id/location` (field visit, once per visit, ±150 m). Sales migration
  `0023_field_visit_location.sql` (approved: `customer_locations.visit_id` + unique per plant + two checks; no grant change).
  📍 Map on the order page and a map line per shop in "Copy as WhatsApp message", for everyone who sees the order;
  Recent changes now words location saves. The plan's customer CSV columns dropped (Sales has no customer CSV).
- Tests: Sales 1,296 (+9), platform 442 (+5), auth 96 (+6); typecheck and both builds pass. Checked on `pnpm dev` (plant 002,
  modules switched on and a temporary shop only for the check, all removed): ticket, name / phone search, two saves =
  one row, order page and WhatsApp copy at 390 px, Recent changes.
- **Live 2026-11-15** (with v0.72.0; Sales `0023` applied first).
- **Next:** Phase 2 (Attendance migration `0014_field_day.sql`, shown first; access rows; server functions).

### 2026-11-15 — Plant board: carry forward, closing by owner / Supervisor, removed cards stay (v0.71.1) — built, not deployed
Asked by the owner 2026-11-15. Anyone of any role still adds cards (unchanged).
- **Carry forward:** a card not closed by the end of its day shows on **Today** under "From earlier days" with a "↪ From
  Fri 14 Nov" tag (any age), until closed or removed; cards closed or removed today stay there for the day. The row keeps
  its own date; its past day shows "Still open: also shown on Today". The launcher's "N open today" counts them.
- **Only the owner or a Supervisor** closes (ticks done), reopens or removes a card (server 403 for everyone else;
  others see the tick as a status only). The writer still edits their own text while the card is open.
- **Each card shows** Added by … · time, Changed by … · time, ✓ Closed by … · time.
- **Removed cards stay visible** on their day, crossed out, "✕ Removed by … · time" (not counted as cards).
- Supervisor is the Attendance role, so a plant without Attendance has only the owner to close / remove.
- No migration (existing columns); SSO token unchanged. Code `apps/platform/src/server/board.ts`, `src/app/board/page.tsx`.
  Tests: platform board 10.

### 2026-11-15 — Sales: simpler product picker + brands a customer buys (v0.72.0) — live 2026-11-15 (`def19db`)
Asked by the owner 2026-11-15 (mock-up https://claude.ai/artifact/JWrek4DzXeTiHb62Xa1JD1). New order / Change order / free
boxes: products grouped by their Rates brand, two per row, short names, the customer's "Bought before" products first with
their last rate. **Brands they buy** card on the customer's Overview (and `/customers/[id]/brands` for Order desk): the
order screens then list only those brands, with "Show all brands" for a one-off; none ticked = every brand. Owner + Order
desk set it; Accounts, Marketing staff, support read; audited `customer.brands`. Sales migration
`0024_customer_brands.sql` (approved: one append-only history table, FORCE RLS, SELECT + INSERT). Separate from Drop's
brands. Platform and SSO token unchanged. Notes: `apps/order-capture/NOTES.md`. Tests: Sales 1,322 (+10); typecheck and
build pass. **Live 2026-11-15** with v0.71.0 (migrations `0023` + `0024` applied; `production` = `main`). **Not yet:** on screen.

### 2026-11-15 — Field day log Phases 2–4: the Field staff's day in Attendance (v0.73.0) — live 2026-11-15 (`e20111b`)
Owner 2026-11-15 ("Phases 2, 3 and 4 together"; plan approved, mock-ups https://claude.ai/artifact/EutRdTDJaBw7tHpHLXcUCq).
Documentation only: claims, TA / DA and salary unchanged.
- **Attendance migration `0014_field_day.sql`** (approved): `field_events` (start / visit / end), `field_event_files` (meter
  photos), `field_event_cancels`; FORCE RLS, `attendance_app` SELECT + INSERT only. The start / end row points to its photo
  and a correction to the row it replaces (reason required).
- **Worker** (Plant staff with the Field staff tick): "Field day" tab `/my/field`: Start (location, place, km, meter
  photo), Shop visited (Sales customer search by name / place / phone through the lookup ticket, or a typed shop + phone;
  meeting notes; "Save this location as the shop's location"), End; fix km / remove a visit with a reason, same day only.
  Today only; an End after midnight closes last night's round; worse than ±150 m is saved as "rough".
- **Owner / Supervisor (read-only) / support:** Today board "In the field", person → Field days month list, day page
  (Google Maps links, notes, photos, crossed-out fixes), owner's visits CSV and fixes on any day, "Field day meter: 84.3 km"
  under a field-duty claim. Access rows `field_own` / `field_view` / `field_fix`; Office staff never.
- **Sales:** one read-only endpoint `POST /api/plantops/locations/by-visit` (lookup ticket) so the day pages show whether a
  visit's shop location was saved. No Sales schema change. Platform and SSO token unchanged.
- The plan's storage limit now counts claim and field photos together. Tests: Attendance 525, Sales 1,324. Checked on
  `pnpm dev` (plant 002, temporary data, all removed) at 390 / 1280 px. Notes: `apps/attendance-salary/NOTES.md`.
- **Deploy order:** Attendance `0014`, then Sales, then Attendance (done; migration applied first).

### 2026-11-15 — Field day Phase 5: "not ended" bell + Sales customer list (v0.74.0) — live 2026-11-15 (`d23e783`); field day plan DONE
Kind `attendance_salary.field_not_ended` (owners, bell only): "Ravi's field day was not ended (started 9:12)", sent by
Attendance's 07:00 daily job, one per person and day, linking the day page. No migration; SSO token unchanged; platform
gets the kind only. HANDBOOK "Attendance: field day". Left out on purpose and listed in `docs/TODO.md` Later (owner
2026-11-15): route / tracking, a map in the page, new Sales customers from the field, visit ↔ order, use in claims / pay.
Tests: Attendance 526, platform 443. Owner's phone checklist: `docs/deployments/shared.md` (v0.73.0 row).
**Same release, Sales customer list** (owner 2026-11-15, mock-up https://claude.ai/artifact/HNdcc6s2cmdrs8js4inGoH): two
compact lines per customer (~10 per phone screen); owner only "Due ₹4,250" / "Advance ₹500" / "No due" (`listBalances`,
same figure as the Account page; others never receive amounts); Switch off moved inside Edit with "Are you sure?". No
migration. Sales 1,327 tests. Notes: `apps/order-capture/NOTES.md`. **Live 2026-11-16** (`1239a0c`, migration `0025` applied first).

### 2026-11-15 — Sales: customer list compact + owner sees what each customer owes (v0.73.1)
Asked by the owner 2026-11-15 (mock-up https://claude.ai/artifact/HNdcc6s2cmdrs8js4inGoH). Sales → Customers: two lines per
customer (name | place; Edit | phone + Account ›); **owner only** (support read-only): "Due ₹… / Advance ₹… / No due" under
the place, the Account page's balance (`listBalances`, right `ledger_totals`; nobody else receives the amounts); Switch off
moved inside Edit with a confirm. No migration; SSO token unchanged. Notes: `apps/order-capture/NOTES.md`. **Live 2026-11-16** (`1239a0c`, migration `0025` applied first).

### 2026-11-15 — Sales: customer list letter filter (v0.74.1)
Asked by the owner 2026-11-15 (mock-up https://claude.ai/artifact/8FbuyrPndBxpWq3ysuAmVJ). Sales → Customers: a row of
**All · A–Z · #** chips under "+ Add customer" (scrolls sideways on a phone; letters without customers greyed; `#` = names
not starting with A–Z); works with search and "Show switched-off", kept in the address (`?l=`). No migration; SSO token
unchanged. Notes: `apps/order-capture/NOTES.md`. **Live 2026-11-16** (`1239a0c`, migration `0025` applied first).

### 2026-11-16 — Reports: Business Overview + Business charts (v0.76.0) — built, not deployed
Owner 2026-11-16 (sales / expense charts "value and time" + other analysis; Zoho's Reports Center and Home dashboard as
reference; mock-up https://claude.ai/artifact/2Aa4wMGUFDgPb6CjexjjrF, "go"). Plan `docs/REPORTS_PHASE_PLAN.md` section 9.
**Reports → Business Overview** (new first section): customers owe / you owe vendors, cash flow (running money in −
out, not a bank balance), income and expense by bill or by payment, top expenses. **Business charts**: sales by period
(+ last year), by brand, orders by weekday, top customers, expenses by group and type, sales vs expenses, money in vs
out, customers owe over time; month / week / day, brand, GST filters, tables, CSV, print. Sales = bills + van cash
sales; expenses = purchases + cash book + staff-cash spending + van costs. Owner only (support reads). No migration;
SSO token unchanged. Tests: Sales 1,343 (+12). **Release 2 = salary** from Attendance's paid months (a Sales →
Attendance lookup scope: waits for the owner's yes).

### 2026-11-16 — Business charts release 2: salary (v0.77.0) — built, not deployed
v0.76.0 is **live** (2026-11-16, `1c03c07`). Release 2 (owner's yes 2026-11-16): Sales reads Attendance's salary
**totals only** through a platform lookup ticket (`LOOKUPS`: `order_capture → attendance_salary: ["salary_totals"]`;
Attendance `GET /api/plantops/salary-totals`). Paid months' cost = expense "Salary"; salary paid + advances = money out;
missing salary is said, never ₹0. No migration; SSO token unchanged. Deploy Attendance and Sales together (the platform
only needs the shared types, also redeployed). Plan `docs/REPORTS_PHASE_PLAN.md` section 9.

### 2026-11-16 — Plant board: priority + cards for specific people (v0.78.0) — live 2026-11-16 (`0a5af02`)
Asked by the owner 2026-11-16 (answers to four questions, "build it and test it").
- **Priority** Urgent / Normal / Low (default Normal): the writer picks it when adding; afterwards only the owner or a
  Supervisor changes it (audited `board.priority`). Open cards sort Urgent → Normal → Low; red "Urgent" / grey "Low" tags.
- **For specific people:** only the owner or a Supervisor picks people when adding ("For: Everyone / 🔒 Pick people").
  Such a card is seen only by those people, its writer and the plant's owners: filtered on the server for the day list,
  carried-forward cards, close / remove (404 otherwise) and the launcher numbers. Closing stays owner / Supervisor. The
  people are fixed once saved (no DELETE grant; to change, remove the card and add a new one). No notifications.
- Platform migration `0029_board_priority_people.sql` (approved 2026-11-16): `board_cards.priority` (+ UPDATE on that
  column, unique `(tenant_id, id)`), new `board_card_people` (FORCE RLS, SELECT + INSERT only). Existing cards = Normal,
  for everyone. SSO token unchanged. Tests: platform 449 (board 14); typecheck and build pass.
- **Live 2026-11-16** (migration `0029` applied first). **Not yet verified:** on screen.

### 2026-11-16 — Reports: Day report + 9 pm notification (v0.79.0) — built, not deployed
Owner 2026-11-16 ("a daily report at the end of the day"; mock-up https://claude.ai/artifact/EenMuXKx7ffECUk2wQ41Fv, "build
it"). Sales → Reports → Business Overview → **Day report** (`/reports/day?d=`, owner only, support reads): Needs you, four
headline numbers (sales vs last week, money received, delivered, customers owe), sections Orders / Bills & payments /
Cash book / Purchases plus **Stock, Attendance (never money), Complaints and Job applications**, each read through a
60-second lookup ticket, scope `day_report` (`LOOKUPS` + `DayReportPart` in `packages/types`; shared route
`packages/module-kit/src/day-report.ts`; owner's yes for all four 2026-11-16). Copy as WhatsApp, Print. **9 pm
notification** `order_capture.day_report` (push) to the plant's **owners only** (owner 2026-11-16) via `POST
/api/cron/day-report` (cron-job.org row 14, 21:00 IST); plants with a cash book. Plant board later. No migration; SSO
token unchanged; platform gets the kind only. Plan `docs/REPORTS_PHASE_PLAN.md` section 10. **Deploy:** the four modules
first, then Sales, then the platform (types); add the cron-job.org job.

### 2026-11-16 — GST tag on bill lists + "GST bill" tick on purchase bills (v0.80.0)
Owner 2026-11-16 (mock-up https://claude.ai/artifact/YKz2FrpVFtu49SprDaW2Fo). A blue **GST** tag on Sales → Bills and
Purchases → Purchase bills rows. Sales bill = made with the GST tick, taxed in Zoho, or a Zoho GST invoice no. typed (a
sales bill's tick changes its amounts, so a wrong one is cancelled and made again). Purchase bill = the new **GST bill**
tick only (owner: not from the GST amounts): pre-ticked on "+ Purchase bill" when the vendor has a GSTIN; owner / Accounts
tick or untick it on a saved bill any time (a label, audited `purchase.bill_gst`); existing bills start unticked. Sales
migration `0025_purchase_gst_tick.sql` (approved: one column, UPDATE grant on it only). Platform and SSO token unchanged.
Notes: `apps/order-capture/NOTES.md`. **Live 2026-11-16** (`1239a0c`, migration `0025` applied first).

### 2026-11-16 — Sales: brand filter on the customer list (v0.81.0)
Owner 2026-11-16 (mock-up https://claude.ai/artifact/Xe7FYe8DnR4APvLu8RzxXy, Option A). Sales → Customers: a **Brand** row
above the letters (All · each brand with its count · No brand yet), using the same rule as the brand tags (ticked "Brands
they buy", else earlier orders); works with letter, search and switched-off; `?b=` in the address. `customerBrandIndex`
in `apps/order-capture/src/server/customer-brands.ts`. No migration; SSO token unchanged. **Live 2026-11-16** (`83325bd`). Notes:
`apps/order-capture/NOTES.md`.

### 2026-11-20 — Sales: bill copy on purchase bills (v0.82.0) — live 2026-11-20 (`8c22328`, with v0.83.0)
Owner 2026-11-20 ("staff shall be able to add the soft copy"; choices as recommended, mock-up
https://claude.ai/artifact/Ep8fsTZwj4rzcECa4yiKs5 OK). On "+ Purchase bill" and later on the bill's page, the owner or
Accounts attach the vendor's bill: one PDF ≤ 10 MB or up to 3 photos (shrunk on the phone); also on Zoho-imported bills;
not on cancelled bills. Owner, Accounts and support (logged) see them; Store keepers never (prices). Never deleted.
📎 on the Purchase bills list. **Sales now stores files:** `ORDER_STORAGE_DIR` (Railway volume `/data`, `/data/sales`) or
`ORDER_STORAGE_BUCKET`, nightly backup `POST /api/cron/backup` (`backup.yml` "Sales files", on with
`ORDER_BACKUP_FILES=on`), plan limit "Sales storage (MB)" (platform plan screen). Sales migration
`0026_purchase_bill_files.sql` (approved: one table, FORCE RLS, SELECT + INSERT only). SSO token unchanged. Notes:
`apps/order-capture/NOTES.md`. Tests: Sales `test/purchase-files.test.ts` (8).

### 2026-11-20 — Sales: write off dues, batch no. on delivery, Business Overview by month (v0.83.0) — live 2026-11-20 (`8c22328`)
Owner 2026-11-20 (list agreed, "go and build it"; mock-ups https://claude.ai/artifact/YcBpa2f8NdCh4GxTeHhCMt,
https://claude.ai/artifact/HwDgeAgGF1k1KwkwprzFwr). **Write off dues** (owner only, no undo): a customer's unpaid bills get
a `write_off` adjustment (table and kind since `0008`, no schema change); bills show "Written off", the customer page / list
a red tag, New order a warning (not a block), Reports → Receivables → **Written off**; a later payment stays as advance.
**Batch no.** on Mark delivered replaces the Zoho invoice no. box (optional, one per order, capitals; order, History,
Delivered list, bill page, CSV); Sales migration `0027_delivery_batch.sql` (approved; applied on the shared copy
2026-11-20 by v0.82.0's migrate run). **Business Overview:** a Month choice, day by day. SSO token and platform unchanged.
Ships together with v0.82.0 (owner). Notes: `apps/order-capture/NOTES.md`. Tests: Sales `test/write-off-batch.test.ts` (15).

### 2026-11-20 — Sales: change many customers at once + brand tags from bills (v0.84.0) — live 2026-11-20 (`8d1526a`)
Owner 2026-11-20 (762 customers "No brand yet"; mock-up https://claude.ai/artifact/5qiMi1ZN47SAHKMiUNK8mz, "build as
recommended"). Sales → Customers → **Select** (owner only): tick customers or "Select all shown" (follows the filters),
then one change per save: Brands they buy (Add / Replace), Place, Payment terms, Drop app on / off; at most 500; each
customer through the one-customer rules and its own Recent changes line; skipped ones listed with the reason. The list's
brand tags and filter now also use **past bills** (Zoho bills through the matched contact). No migration; SSO token and
platform unchanged. Notes: `apps/order-capture/NOTES.md`. Tests: Sales 1,401.

### 2026-11-22 — Floor Stock: "Consumable not updated correctly" (v0.85.0) — built, not deployed
Owner 2026-11-22 (staff must update raw material / consumables with production; "warn only"; "everyone sees it"; mock-up
https://claude.ai/artifact/Skk5Sn1LBoBzUCmDbrwsJc with the owner's wording). A material whose recipe product was made
that day but whose closing is still the last count's number is flagged: amber note + expected number on `/count`, a
"Go back and fix / Save anyway" sheet on Submit (never refused), and after saving on the day page, home, tile badge, the
count notification and the WhatsApp copy. Made-from items (empty bottle ← preform) only when both are unchanged. Rule
`apps/floor-stock/src/lib/not-updated.ts`; no migration; platform and SSO token unchanged. Notes:
`apps/floor-stock/NOTES.md`. Tests: Floor Stock 200 (+10).

### 2026-11-23 — Sales: Accounts desk (v0.86.0)
Owner 2026-11-23 (mock-up https://claude.ai/artifact/CGpGYjfaZdGYaUeCgwSHG6). A launcher card and `/accounts` in Sales for
owners and **Accounts** (support reads): Today's work, how many orders are at each stage (a stage opens its orders with Make
bill / Receive payment), and **Customer dues** (one card per customer, most overdue first, Call / WhatsApp / Receive
payment / Statement). Counts and per-customer amounts only: no plant-wide ₹ total, no CSV (owner). Summary view
`accounts_desk`. No migration; SSO token unchanged. Notes: `apps/order-capture/NOTES.md`. Tests: Sales 1,423, platform 451.
**Next:** Promise to pay (one new append-only table, approved by the owner 2026-11-23).

### 2026-11-23 — Sales: Promise to pay (v0.87.0)
Owner 2026-11-23. On Accounts desk → Customer dues, owners and Accounts note when a customer will pay (date ≤ 90 days,
optional amount, note). State is worked out from payments (Promised, Due today, Kept, Paid late, Promise broken, Date
changed); broken and due-today customers come first in the call list. Never changes a bill, payment or due. Sales migration
`0028_payment_promises.sql` (approved: one append-only table, FORCE RLS, SELECT + INSERT). Platform and SSO token unchanged.
Notes: `apps/order-capture/NOTES.md`. Tests: Sales 1,440.

### 2026-11-24 — Plant answers Phase 1: foundation + "Bills over 30 days" — live (v0.88.0, `0d26868`)
Owner 2026-11-24 (Phase 0 done: D10 never copy staff answers, D11 8:30 am / 7 actions, D12 question finder; Phase 1 choices
as recommended). Plan `docs/MORNING_REPORT_PHASE_PLAN.md`. Sales → Reports → **Plant answers** (owner; support reads,
logged, no Copy, no private questions): the 27 questions, M2 working (Receivables rules, matches Aging Summary to the
paisa), Copy as WhatsApp without amounts or phones. No AI. Switched on per plant by `PLANT_ANSWERS_PLANTS` on
`order-capture` (plant 001 only for the trial). No migration; platform and SSO token unchanged. Tests: Sales 1,488 (+24).
Checked on `pnpm dev` (plant 002, temporary bills, removed afterwards) at 390 / 1280 px, Accounts refused, support read-only.
**Live 2026-11-24:** `PLANT_ANSWERS_PLANTS` = plant 001 on `order-capture` (set by the owner); the owner checked M2 live
(42 bills, ₹58,550 = Aging Summary 31–45 + Over 45). Open: the owner's Copy test. **Next session:** Phase 2 plan (money
cards M1, M3–M5); handover in the plan's section 0.

### 2026-11-28 — Plant answers Phases 2 + 3: money and order cards (v0.89.0) — built, not deployed
Owner 2026-11-28: Phase 2 "start" (M6 "cash in the box + sold today" added, P2-a…f as recommended, a note beside every
number), Phase 3 "go ahead"; mock-up https://claude.ai/artifact/G2h1tbTPDDNX4jmmUHtPJi. Plan `docs/MORNING_REPORT_PHASE_PLAN.md`.
- **Sales:** M1 who owes most / paying slower, M3 money in this week, M4 why cash is short (no Copy), M5 sales up or down,
  M6 cash in the box + sold today (no Copy), O1 pending orders waiting too long + stock, O2 late to reorder, O3 stopped a
  product, O4 orders by place, O5 a customer's usual order. Each uses its report's own rules and is tested against that
  report on the same rows. Every number has a note saying what it is. No migration.
- **New lookup scope `stock_levels`** (approved by the owner 2026-11-28): Sales → Floor Stock, the last count's
  finished-goods closing stock per product, counts only (`LOOKUPS`, `StockLevels` in `packages/types`; Floor Stock
  `GET /api/plantops/stock-levels`). SSO token unchanged.
- **G4 fixed place list:** approved in principle; plan in the phase plan ("G4"), waiting for the owner's choices, then
  mock-up and migration before code.
- Tests: Sales 1,513, Floor Stock 202, platform 452. **Deploy order:** Floor Stock, platform, Sales.

### 2026-11-28 — Plant answers Phases 4 + 5: stock cards + 8:30 morning report (v0.90.0) — built, not deployed
Owner 2026-11-28: plan approved (P4-a…e, P5-a…d as recommended), mock-up OK (https://claude.ai/artifact/TLZ4DyBSEDRjPQsczoLMNw),
migration approved. **S1–S4** in Sales (what to make, materials running out "at this rate", last night's count +
materials not updated, over 60 days of stock without ₹) from Floor Stock's own rules through a new lookup scope
`stock_answers` (`StockAnswers` in `packages/types`; Floor Stock `GET /api/plantops/stock-answers`, days of stock in
`src/lib/runway.ts`). **Morning report:** priority rules pick at most 7 actions (`rankRules`); Sales migration
`0029_morning_reports.sql` (`morning_reports` once per plant per day + `morning_report_marks` Useful / Not useful; FORCE
RLS, SELECT + INSERT only); `POST /api/cron/morning-report` (cron-job.org row 15, 08:30 IST, safe twice); kind
`order_capture.morning_report` (owners, push); page `/reports/answers/morning`. Copy has no ₹, phones or staff names.
SSO token unchanged. Tests: Sales 1,531, Floor Stock 208, platform 453; typecheck and builds pass. Not yet checked on
`pnpm dev` in a browser. **Deploy:** Sales migration `0029`, then Floor Stock → platform → Sales, then cron row 15.

### 2026-11-28 — Books F1: other expenses, cost groups, Profit & Loss (v0.91.0) — live 2026-11-28 (`b5f2d95`, with F2 + F3)
Owner 2026-11-28: break-even planner decisions BE-D1…BE-D18 recorded with why, mock-up OK; F1 mock-up OK
(https://claude.ai/artifact/QLq6ztGnmjQ7WMVxs477wc), F1-a…F1-j as recommended, migration approved. Plan
`docs/FINANCIALS_PHASE_PLAN.md` (section 3 "F1 in detail", section 8 break-even). Sales: **Books** tab (owner only, D3;
support reads, logged): start date (plant 001: 1 Apr 2026), other expenses paid from bank / UPI / card (cash refused →
cash book; "looks like PB-… Save anyway?"), repeat expenses confirmed once a month, bill copies, **Sort your costs** (one
list of cost groups with a starter guess); **Reports → Profit & Loss** by month (salary from Attendance, blank when not
paid, never ₹0; stock change from F2; depreciation / interest from F4 / F5). Sales migration `0030_books_f1.sql` (two
`pl_group` columns, four new tables, FORCE RLS, no DELETE). Platform and SSO token unchanged. Notes:
`apps/order-capture/NOTES.md`. Tests: Sales 1,591; build passes; not yet clicked through in a browser. **F2 + F3 planned together** (mock-up https://claude.ai/artifact/Nh8jvz95zzVsGF2twyhhUH), waiting for the owner.

### 2026-11-28 — Books F2 + F3: stock prices, stock value, bank accounts (v0.92.0) — live 2026-11-28 (`b5f2d95`)
Owner 2026-11-28: F2 + F3 planned together, mock-up OK (https://claude.ai/artifact/Nh8jvz95zzVsGF2twyhhUH), F2-a…F2-j /
F3-a…F3-f as recommended, migration `0031` and lookup scope `stock_quantities` approved. Sales Books: **Stock prices**
(purchase item ↔ Floor Stock item link; price = latest bill × Floor Stock's Contents; typed prices; finished goods from
the recipe + extra per box), **Stock value** (by group, opening stock per group on the start date), **Bank accounts**
(last 4 digits, month-end balances from statements, corrections with a reason, statement copies; expenses pick the
account); the P&L's cost of goods = what was used where stock is known at both ends. Floor Stock: read-only endpoint
`/api/plantops/stock-quantities` (counts only). Platform: `LOOKUPS` gains `stock_quantities` (types only). Sales migration
`0031_books_f2_f3.sql`. SSO token unchanged. **Live 2026-11-28** with F1 (migrations `0030` + `0031` applied; `docs/deployments/shared.md`). **Next session:** the owner's
8 setup steps, then Attendance salary split (ask) → Break-even planner BE1; handover `docs/FINANCIALS_PHASE_PLAN.md` section 0.

### 2026-11-29 — Setup checklist on Business details, SC-1 + SC-2 (v0.93.0) — live 2026-11-29 (`3ce683c`)
Owner 2026-11-29: a page of what's left before each feature works, updated automatically, owner only reviews (mock-up
https://claude.ai/artifact/P6S6mX9abAcQxCTZF8r4do, kept up to date until SC-4). Plan `docs/SETUP_CHECKLIST_PHASE_PLAN.md`
(SC1–SC4). **Business details → Setup checklist** (owners; super_admin reads it on the plant page, without the phone-alerts
step): cards per feature, each step Done / In progress / To do / Waiting / Couldn't check, worked out live, never stored.
Platform steps from its own tables; Sales' from `GET /api/plantops/setup` with the summary request token's new view
`"setup"` (approved). Catalogue `SETUP_STEPS` / `SETUP_FEATURES` in `packages/types`. No migration; SSO token unchanged.
**Deploy Sales before the platform.** Next: SC-3 (Floor Stock, Attendance), SC-4 (super_admin "PlantOps work").


### 2026-12-04 — Shop map SM1 + SM2 + SM3 (v0.94.0)
Owner 2026-12-03/04 (plan + mock-ups `docs/SHOP_MAP_PHASE_PLAN.md`, https://claude.ai/artifact/Kz4ySYrWzB1K9EjJRQQcTc; D1–D9
"all as recommended"). Sales only, no migration, SSO token and platform unchanged; one npm package (`leaflet`).
**SM1:** "Save my location here" warns before a pin that looks wrong (another shop you pinned within 25 m in the last 30
min, or over 50 km from the other pins) and saves on "Yes, I'm inside this shop"; customer list counter + Has / No
location filter; **Locations to check** (owner, Order desk, support): far pins, two shops on one spot, rough GPS, places
spelled two ways. **SM2:** `/map` (OpenStreetMap, free; Directions open Google Maps) for the shop-location roles, dots by
last order or bill; By place with "Sales 90 d" for the owner only. **SM3:** `/route`: pending orders in a short order
from the phone's location, Google Maps 9 stops per link, products and quantities only; **Delivery staff may use it**
(D5, widens their role). Notes: `apps/order-capture/NOTES.md`. **Next:** fix plant 001's 3 wrong pins, staff pin shops on
rounds; SM4 (public "Find Bluemins", Sales migration `0032`, ask first) at about 50 Bluemins shops.

### 2026-12-04 — Sales: pending summary for staff, boxes only (v0.94.1)
Owner 2026-12-04 (mock-up https://claude.ai/artifact/L5buNAQkzCyhheFfAeYAoR). The Pending tab's "All pending orders" card
also shows for Order desk, Accounts, Plant staff (view), Order viewer and support, with boxes only: total, rates and
amounts removed on the server (access row `pending_quantities`). Owner's card unchanged; plant 001 = 17 people. No
migration; SSO token unchanged. Notes: `apps/order-capture/NOTES.md`.

### 2026-12-04 — Sales: Places, merge look-alike spellings (v0.95.0, G4 step 1)
Owner 2026-12-04 (mock-up https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G, "build step 1 first"). Customers → **Places**
(owner; support reads): every place with its customer count and the look-alike spellings (Locations to check's rule);
**Merge…** gives every switched-on customer with the other spellings the right name (same change as Select → Place, one
Recent changes line each). Also fixed: Recent changes showed "customer.details" raw. No migration; SSO token and platform
unchanged. Notes: `apps/order-capture/NOTES.md`. **Live 2026-12-04** (`fbdc5d3`). **Next:** G4 step 2, the place list
(Sales migration, shown first); the Plant answers trial runs a few more days (handover `docs/MORNING_REPORT_PHASE_PLAN.md`
section 0).

### 2026-12-05 — Sales: "20 L" filter on Bills (v0.95.1)
Owner 2026-12-05. Sales → Bills: chips **All bills · 20 L (OB20 / J20) · Other bills** next to Due / Overdue / …; 20 L =
opening dues `OB20-…` and month bills `J20-…`. No migration; SSO token and platform unchanged. Notes:
`apps/order-capture/NOTES.md`.

### 2026-12-05 — Sales: Find a bill + bill status timeline (v0.96.0) — live 2026-12-05 (`c372b9e`)
Owner 2026-12-05 ("when I provide the bill number or invoice number, I wish to see the complete status"; decisions and
mock-up `docs/FIND_BILL_PHASE_PLAN.md`). **Find a bill** box (Accounts desk, Bills, Purchase bills → `/find`): any sales or
purchase bill by B-, INV-, Zoho bill no., PB- or the vendor's invoice no.; one match opens it. Sales and purchase bill pages
get a status box and a dated timeline (order → delivered → bill → Zoho / INV → payments → paid). **Copy as WhatsApp
message** at the bottom (for staff: with who did each step; owner chose names over a customer-safe text). Owner + Accounts (support
reads; access row `find_bill`). No migration; SSO token and platform unchanged. Notes: `apps/order-capture/NOTES.md`.

### 2026-12-05 — Owners stay logged in for 7 days (v0.96.1)
Owner 2026-12-05 (logins ran out every day). A plant **owner's** (tenant_admin) platform login lasts 7 days and every
use restarts the 7 days (`OWNER_SESSION_DAYS` in `apps/platform/src/server/auth.ts`; the new expiry is written at most
once an hour; the owner's cookie is kept up to 400 days, the session row decides). **Staff keep the 12-hour shift**;
super_admin 8 h. Logout, disabling a user and resets still end it at once. Module sessions stay 12 h and renew silently
through `/sso/start` while the platform login is alive. No migration (`platform_app` already has UPDATE on sessions);
SSO token unchanged. Tests: platform 465 (+4, `test/owner-session.test.ts`). Owners log in once more after the deploy.

### 2026-12-05 — Sales: "Order again" (v0.97.0)
Owner 2026-12-05 (mock-up https://claude.ai/artifact/UCX2GoVzD6BXz1ZtdnQK72). **↻ Order again** on a pending or delivered
order (and on a customer's Orders tab), Owner + Order desk: opens New order with that customer and the old order's charged
products and quantities at **today's rates**; the note says only "Copied from O-0123" (old note and free boxes not copied);
switched-off products and brands the customer doesn't buy are left out and named. Saved as a normal new order with its own
number; every New order rule stays. No migration; SSO token and platform unchanged. Notes: `apps/order-capture/NOTES.md`.

### 2026-12-05 — Sales: Make bill needs a salesperson (v0.97.1)
Owner 2026-12-05 (Sales by Item: 100 November bills "Not mentioned"). Make bill has no "None" any more (server refuses
it while the people list can be read); the box starts from the customer's last bill, else who took the order, else your
own last pick. No migration; SSO token unchanged. Notes: `apps/order-capture/NOTES.md`.

### 2026-12-05 — Sales: Edit bill details, with a reason (v0.98.0) — built, not deployed
Owner 2026-12-05 (mock-up https://claude.ai/artifact/3Yq81xhj5dQktDMYyhumAQ). Owners and **Accounts** change a saved bill's
details (salesperson, vehicle, reference no., terms / due date, notes, private note) with a reason; **never its money**
(cancel and make again). Every old value kept (`bill_edits`), "Details changed" on the bill's timeline, Recent changes,
owners' bell `order_capture.bill_edited`. Bills → **No salesperson** sets many at once (suggestions from the customer's
other bills or who took the order; one reason). Sales migration `0032_bill_edits.sql` (approved: column UPDATE on those
bill columns only + append-only `bill_edits`, FORCE RLS). SSO token unchanged. **Deploy:** migration `0032` first, then
Sales, then the platform (kind label). Next: Accounts fixes the 100 November bills (Bills → No salesperson).

### 2026-12-05 — Attendance: Month plan for owner + Supervisor (v0.99.0) — built, not deployed
Asked by the owner 2026-12-05 (staff tell the Supervisor their leave in advance; mock-up
https://claude.ai/artifact/6dNMnGChREw6RCWfzXPmt8; "all as recommended"). Attendance → **Month plan**: one row per Plant staff
person, a box per day (Working / Weekly off / Leave / Holiday + note), this month + the next 2, editable today and later;
days gone by show who came and flag "absent, not planned" / "came on a planned day off"; "On duty" row amber below the
owner's minimum (Settings, default 7); "Copy weekly offs from last month". **Owner + Supervisor only** (support reads;
staff never see it, owner's choice). **Only for planning:** never attendance, alerts or salary. Attendance migration
`0015_month_plan.sql` (approved: `plan_days` append-only + `plant_settings.min_on_duty`). Platform and SSO token unchanged.
Plan `docs/MONTH_PLAN_PHASE_PLAN.md`; notes `apps/attendance-salary/NOTES.md`. Tests: Attendance 544. **Deploy:** migration
`0015` first, then `attendance-salary`.


### 2026-12-06 — Sales: the place list, G4 step 2 (v0.100.0) — live 2026-12-06 (`c261bc5`)
Owner 2026-12-06 (migration approved; G4-a…d 2026-11-28; mock-up https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G screens
3–4). Sales migration `0033_places.sql` (`places`: FORCE RLS, SELECT + INSERT, UPDATE on `active` only, one spelling per
plant). The place box on Add / Edit customer, New order's new customer, Calls' new caller and Select → Place suggests from
the list and asks once about a new name ("Did you mean Barpali?" / Add as a new place: owner, Order desk, Accounts,
Marketing staff / Keep it: Delivery staff); never refuses. Customers → Places (owner): start the list once, + Add, switch
off / on, "On customers, not on the list" with Merge / Add. Customers keep their place as text: bot, CSV, Drop, field day
and reports unchanged. Platform and SSO token unchanged. Notes: `apps/order-capture/NOTES.md`. Migration `0033` applied on
the shared copy before the deploy. **Owner next:** Customers → Places → Start the list; switch off "Not set" / "Unknown".

### 2026-12-06 — Attendance: Arrange staff, one staff order for every list (v0.101.0) — live 2026-12-06 (`75bd4a4`)
Owner 2026-12-06 (lists were A–Z only; mock-up https://claude.ai/artifact/SWHFzV7sWp8gjQ4K1EoeUU; choices as recommended).
Staff → **↕ Arrange staff** (owner only; ↑ / ↓, Done, Cancel, Usual order A–Z): one order for the plant that Today, Mark
for someone, Staff, Month plan, Salary, Claims and the CSV follow for everyone; new people go at the end (A–Z). Salary
table headings still sort one view only. Attendance migration `0016_staff_order.sql` (approved: `staff_orders`, one row
per arrangement, newest wins, FORCE RLS, SELECT + INSERT only). Platform and SSO token unchanged. Notes:
`apps/attendance-salary/NOTES.md`. Migration `0016` applied on the shared copy before the deploy. **Owner next:** Staff → Arrange staff.

### 2026-12-06 — Floor Stock: Machine log (v0.102.0) — live 2026-12-06 (`54c3638`)
Owner 2026-12-06 (plan + mock-up `docs/MACHINE_LOG_PHASE_PLAN.md`, https://claude.ai/artifact/1GtrfAKGhHaaFtwjMiuUxk; in
Floor Stock, not Preventive Management, no new service). The date each of sand filter media, charcoal filter media,
220 filter (I), 210 filter (I), 210 filter (II) was changed and the inkjet printer got new make-up solution (the plant's
own list, starter list of these six; packaging machine and ink later). Owner + store keepers log (today or up to 365 days
back, note, up to 3 photos); owner sets "change every N days" (amber "Due" on the home card + one owners' bell from the
daily job) and cancels wrong entries with a reason; owners get a bell when someone logs a change; never changes stock.
Floor Stock migration `0006_machine_log.sql` (approved: 4 tables, FORCE RLS, no DELETE, `machine_tenants()`). Floor Stock
now stores files: volume `/data` (`STOCK_STORAGE_DIR=/data/stock`), backup step, plan limit "Floor Stock storage (MB)".
Platform: two `NOTIFICATION_KINDS` + the plan field. SSO token unchanged. Tests: Floor Stock 225, platform 465.
Clicked through on `pnpm dev` before the deploy. **Live 2026-12-06** (migration `0006` applied, volume + variables set by the owner; deploy record `docs/deployments/shared.md`). **Owner next:** Floor Stock → Machine log → ⚙ List → Use this list, type the real "change every" days, log past changes. Note: the same migrate run also applied Attendance `0017_plan_shares.sql` (another session's unfinished work; see the deploy record).

### 2026-12-06 — Attendance: Month plan shared with chosen people (v0.103.0) — live 2026-12-06 (`686d211`)
Owner 2026-12-06 ("make it public, but only with specific people", "like enabling field staff"; mock-up
https://claude.ai/artifact/2K2gB5Lv3DxAt8nQv6BHWv; "no notes, table ok, build it"). Staff → person → **"Can see Month
plan"** (owner only; nobody ticked at the start). A ticked person (Plant staff) gets a Month plan tab: today on, view only,
no notes, no days gone by (cut on the server); only owners see "Shared with …". Attendance migration `0017_plan_shares.sql`
(append-only, FORCE RLS; applied on the shared copy by the v0.102.0 run). Platform and SSO token unchanged. Tests:
Attendance 557. Plan `docs/MONTH_PLAN_PHASE_PLAN.md` section 5b. **Owner next:** tick one person, check their phone.

### 2026-12-08 — Sales: GST tax invoices made in PlantOps, GI1 (v0.104.0) — live 2026-12-08 (`46e6eee`)
Owner 2026-12-08 ("instead of exporting the CSV for Zoho, create the GST invoice here"; plan + migration approved; mock-up
https://claude.ai/artifact/MnUdE7ZG9DRSadFwFw8sKo). **Changes the 2026-11-06 decision** (PlantOps bill = statement only):
once the owner sets the number series (Rates → GST invoices; continues Zoho: INV- / 1852 / 6 digits), every bill made
with the GST tick gets the next invoice number on save (consecutive, never reused, ≤ 16 characters) and leaves the Zoho
list. Two print / PDF formats from the owner's samples, **Standard** (Zoho INV-001850) and **Detailed** (Tally style),
each with its own settings (bank, signature, footer; declaration / jurisdiction); uploaded signature. Cancelling refused
once the month is marked filed. Sales migration `0034_gst_invoices.sql` (4 append-only tables + invoice columns on bills,
FORCE RLS); platform branding answer gains the plant address (no platform migration). SSO token unchanged. Plan
`docs/GST_INVOICE_PHASE_PLAN.md`; notes `apps/order-capture/NOTES.md`. Tests: Sales 1,793, platform business 42.
**Deploy:** migration `0034`, then Sales, then the platform. **Next:** GI2 (Send on WhatsApp), GI3 credit notes (migration
`0035`), GI4 GSTR-1 export + mark month filed.

### 2026-12-08 — Sales: GSTR-1 for the CA + Mark month filed, GI4 (v0.105.0) — built, not deployed
Owner 2026-12-08 ("start GSTR-1, make both"; Q1–Q4 as recommended; mock-up screens 5–7 at
https://claude.ai/artifact/MnUdE7ZG9DRSadFwFw8sKo OK). Sales → Bills → **GSTR-1** (owner + Accounts; support reads): one
month's PlantOps tax invoices as B2B / B2CL / B2CS / HSN (B2B + B2C) / documents issued, totals, checks; **Excel** in the
GST offline tool's layout and **JSON** for the portal; bills that went to Zoho and bills without the GST tick shown, not in
the file (the CA adds Zoho's own report for 1–7 Dec; asks about the non-GST bills). **Mark month filed** (owner only, final,
month over): that month's invoices can no longer be cancelled. No migration (`gst_filed_months` from `0034`); platform and
SSO token unchanged. Plan `docs/GST_INVOICE_PHASE_PLAN.md` section 7; notes `apps/order-capture/NOTES.md`. Next: GI3 credit
notes (migration `0035`), GI2 Send on WhatsApp.

### 2026-12-09 — Sales: WhatsApp leads (v0.106.0, bot 3.6.0) — live 2026-12-09 (`f676152`)
Owner 2026-12-09 (the owner's test order became a Sheet lead nobody in PlantOps sees: the customer was switched off).
Plan + mock-up `docs/WHATSAPP_LEADS_PHASE_PLAN.md`; L5 "start from today, no import"; the rest as recommended. **Sales →
Leads** (owner, Order desk, Marketing staff; support reads): every chat that became a Sheet lead, with the boxes, why it
became a lead, Call / WhatsApp, notes, Not interested, **Make order** (New order filled in); "became order" = made from the
lead or an order for that phone within 7 days (worked out, never stored); this month's conversion on top. Bell + push
`order_capture.lead`. Bot API `POST /api/bot/v1/leads` (existing bot key). Sales migration `0035_whatsapp_leads.sql`
(approved: two append-only tables, FORCE RLS). Bot 3.6.0 copies each Sheet lead (the Sheet stays); bot 3.5.4 fixes
"Address: undefined". SSO token unchanged. Notes: `apps/order-capture/NOTES.md`. Migration `0035` applied first; bot 3.6.0 live the same day.
**Not yet seen:** a real lead arriving with its bell.

### 2026-12-09 — Sales: waiting WhatsApp leads on the customer list (v0.106.1) — built, not deployed
Owner 2026-12-09, after the first live lead (L-0001 arrived 09:50 with its bell to 6 people): leads that haven't ordered
should be on the customer list with a label. Decision L8 "shown, not added" (`docs/WHATSAPP_LEADS_PHASE_PLAN.md`):
Sales → Customers gets **All customers · WhatsApp leads, no order yet N** and a "Not customers yet" box (tag "Lead · no
order yet", boxes, when, 📞, Make order); an existing customer with a waiting lead gets the same tag. The customer is
still made only by the first order, so the bot keeps treating the number as a lead. Owner, Order desk, Marketing staff
(support reads). No migration; SSO token unchanged. Notes: `apps/order-capture/NOTES.md`.

### 2026-12-09 — Sales: view-only Accounts desk for Marketing staff (v0.106.2) — built, not deployed
Owner 2026-12-09 (Kedar and Dillip off Accounts, "need to know the dues"). Marketing staff open Accounts desk: Customer
dues (Call / WhatsApp / Statement) and Promise to pay; order stages only if they also see orders (Order desk); never Make
bill, Receive payment, cash, GST queue or Find a bill. Launcher Accounts desk card for them too. No migration; SSO token
unchanged. Notes: `apps/order-capture/NOTES.md`. **Deploy:** Sales, then the platform.

### 2026-12-10 — Sales: unfinished WhatsApp chats + Customers → Never ordered (v0.107.0, bot 3.7.0) — live 2026-12-10 (`0a93c7e`)
Owner 2026-12-09 (U1–U9, migration and mock-up https://claude.ai/artifact/XW4m4E29pubMsjb2pQYuLa approved); "just go and
build it" 2026-12-10. A chat that started ordering and went quiet for 30 minutes before YES reaches **Sales → Leads →
Unfinished chats** (how far they got, basket, Make order / Call / Not interested; came back by an order or a lead within
7 days; never in the leads' %), one card per phone per India day, bell only from "picked products". **Customers → Never
ordered** replaces v0.106.1's chip: every lead / chat phone that is no customer, kept for good, wrong numbers only with
Show switched-off. WhatsApp name (ProfileName) kept on every lead. Sales migration `0036_unfinished_chats.sql` (reason
`unfinished`, `stage`, `profile_name`; no grant change). Bot 3.7.0 (`4747115`, tag pushed): open-chats list in Redis,
5-minute sweep inside the bot, `abandoned` in `Sessions_Log`, `BOT_UNFINISHED=off` switch. Platform and SSO token
unchanged (the bell reuses `order_capture.lead`). Notes: `apps/order-capture/NOTES.md`. Tests: Sales leads 16, bot 126.
**Deploy:** migration `0036`, Sales, then the bot.

### 2026-12-12 — Bluemins Connect on Play internal testing + review login (v0.107.2, app 0.4.1)
Owner 2026-12-12. Play developer account verified; app "Bluemins Connect" created (package `life.bluemins.drop`, en-IN);
0.4.0 live on internal testing and working on a tester phone; upload key outside the repo (`apps/drop/README.md`).
Privacy policy https://bluemins.life/connect-privacy.html (contact Rocky (Manager)). **Review login** for Google's
reviewer: `DROP_REVIEW_LOGIN` on `order-capture` lets one demo shop's number log in with a fixed code (no WhatsApp;
`src/server/drop/review.ts`, `drop:review-code`); app 0.4.1 adds the in-app privacy link. No migration; platform and
SSO token unchanged. Tests: Sales Drop 54 (+2). Plan `docs/CUSTOMER_APP_PHASE_PLAN.md` Phase 7. **Live 2026-12-12** (`09d0648`); review login checked live.

### 2026-12-15 — Floor Stock: an empty bottle made from any of several preforms (v0.108.0) — live 2026-12-15 (`661e585`)
Owner 2026-12-15 (BM 1L is blown from Preform 16 g, 17 g or 18.5 g; "if one runs out the rest still count"; mock-up
https://claude.ai/artifact/7TDSQytBizRbUYTotVm1fx). Several "Made from" materials are now **alternatives**: "Can make"
adds up what each preform can still make (was the smallest of them), lists each preform under the empty bottle, and a
preform at 0 or not counted adds 0. Days of stock follows the same rule. Sections & items, its form and Recent changes say
"any of … or …". No migration; platform and SSO token unchanged; plant 001's live setup had one preform per bottle, so
nothing changed meaning. Notes: `apps/floor-stock/NOTES.md`. Tests: Floor Stock 229 (+4). **Owner next:** Sections &
items → BM 1L Empty Bottle → Made from → add Preform 16 (16 g) and Preform 17 (17 g).

### 2026-12-16 — Activity log: every module's changes on one page (v0.109.0) — live 2026-12-16 (`6f8def2`)
Owner 2026-12-16 ("see all activity from different modules in a single page"; mock-up
https://claude.ai/artifact/HweQcJnrYT68AK3PqkxRMj, "build as recommended"). Dashboard → **Activity log** (`/admin/activity`,
owners only; PlantOps support reads from the plant page, each look logged for the owner): what everyone did, by date, read
live from each module's append-only audit log (never copied); filters dates (≤ 31 days), who ("Everyone except me"),
module, search, "Only cancels, corrections and removals" (red, with the reason), "Show logins"; CSV. Release 1 = Sales
(audit + order history), Attendance, Floor Stock, Users & roles; a module that doesn't answer is named. Summary request
token view `"activity"` at `GET /api/plantops/activity` (approved; `activityRoute` in `packages/module-kit`). Sales' Recent
changes now words bills, payments, Zoho and 20 L lines (they showed as raw codes). No migration; SSO token unchanged. Plan
`docs/ACTIVITY_LOG_PHASE_PLAN.md`. Tests (all pass): platform 470, Sales 1,893, Attendance 559, Floor Stock 231 (13 new). **Deploy:** Sales,
Attendance, Floor Stock, then the platform. Next: release 2 (Lab Records, Documents, Complaints, Jobs).

### 2026-12-16 — Activity log release 2: Lab Records, Documents, Complaints, Jobs (v0.110.0) — live 2026-12-16 (`5f4304b`)
Owner 2026-12-16. The four modules answer `GET /api/plantops/activity` too (same ticket and helper), each from its own
append-only records: Lab Records batches (hold, release, approve, reject with reason), test entries and corrections (red,
reason), verifications, corrective actions, limit changes (red); Document Store added / renewed / corrected (red) /
responsible / archived (red) / exports; Complaint Box logged / in progress / resolved / reopened (red) / notes; Job
applications sent from the job page, status changes, notes, plant-added, removals. Lines with no saved name get the
plant user's name from the platform ("PlantOps (automatic)" for daily jobs). No migration; SSO token unchanged. Plan
`docs/ACTIVITY_LOG_PHASE_PLAN.md` section 2b. Tests (all pass): platform 471, Lab Records 129, Document Store 112,
Complaint Box 195, Job applications 139. **Deploy:** the four modules, then the platform.

### 2026-12-16 — Public documents on bluemins.life, P1–P3 (v0.111.0) — live 2026-12-16 (`bc1ad35`)
Owner 2026-12-16 ("a better way to share test reports and FSSAI certificates publicly"; mock-up
https://claude.ai/artifact/Pevt1FSy2mvdp6nXhTQCo9; plan `docs/PUBLIC_DOCUMENTS_PHASE_PLAN.md`, D1–D13). Document Store:
**"Show on public website"** tick on a document's page (owner; support reads) and a 🌐 Public website order page; public
read API `/public/<code>/documents.json` + `/public/<code>/files/<id>` outside the login (CORS for `PUBLIC_SITE_ORIGINS`,
120 a minute per address, one 404 for every refusal, latest version only, expired = "Renewal in progress" without a
file). Document Store migration `0003_public_documents.sql` (approved: `public_listings`, `public_views`; FORCE RLS, no
DELETE). Platform: the plant-by-code lookup also serves Document Store (only plants with it switched on). Website repo
`bluemins/bluemins.github.io`: new `certificates.html` (live cards, PDF opens on the page with PDF.js), old
`certifications_*.html` forward to it, home page section links it. SSO token unchanged. Tests: Document Store 125,
platform 472. **Deploy:** migration `0003`, `document-store` (+ two variables), `platform`, then push the website.
**Owner next:** tick the FSSAI licence and the product water report; point the bottles' dynamic QR at
https://bluemins.life/certificates.html.

### 2026-12-18 — Bluemins Connect plan + staff screens renamed (v0.111.1)
Owner 2026-12-18. Phase-wise plan for the customer app: `docs/CONNECT_VERSION_PLAN.md` (C0 public name, C1 launch +
pilot, C2 fixes, C3 **Elite** customers with every delivery and payment and no points (exception to 18.3, owner), C4
**new customers** (hotel, restaurant, banquet, catering, retail, canteen) → Leads, C5 content, C6 help, C7 Odia, C8
ordering, C9 20 L). Website: home page says "Bluemins Connect app", new page `bluemins.life/connect.html`. Sales staff
screens show the app's name from `DROP_APPS` (`name`, default "<brand> Connect"); shared texts say "customer app". No
migration; SSO token unchanged. Points start date 1 Jan 2027 set by the owner.


### 2026-12-18 — Bluemins Connect C3: Elite customers, Sales side (v0.112.0) — live 2026-12-18 (`fed1ea0`)
Owner 2026-12-18 (mock-up https://claude.ai/artifact/UNeh2Tm9B8rWBhWU7ReAH3 OK'd, "keep the due in the push"). Owner marks a
Connect shop **Standard / ★ Elite** on its Connect card (only while switched on; audited `drop.tier`); Connect shops gets
a tag, count and filter. Elite shops get, through new Elite-only customer API routes (403 for Standard, checked every
request): every delivery (12 months, bill and what is due), every payment (bills paid, never the reference), the statement
(= Sales' Statement), Home tiles (owes in all, last delivery, last payment), and a push for each payment with the amount
and what they still owe. **No points while Elite** (purchase and poll points; leftover points stay until they end). Sales
migration `0037_elite.sql` (shown to the owner: `app_access_changes.tier`, poll reason 'elite', push kind
`payment_received` + tab `payments`; grants unchanged). Platform and SSO token unchanged. Tests: Sales 1,903 (+10
`test/drop-elite.test.ts`). Notes: `apps/order-capture/NOTES.md`; plan `docs/CONNECT_VERSION_PLAN.md` C3. **Deploy:**
migration `0037`, then `order-capture`; then app 0.6 (Elite screens), privacy page, Play listing.

### 2026-12-18 — Bluemins Connect 0.7: order from the app + Ledger + Elite certificates (v0.113.0, app 0.7.0) — live 2026-12-18 (`d625352`)
Owner 2026-12-18 (mock-up https://claude.ai/artifact/WEtFYpwkNzgmF3s8tz7hUF OK'd; plan `docs/CONNECT_VERSION_PLAN.md`).
Elite and Standard shops order from the app (Order again / New order; products and boxes only, never a price) with a
wanted day (six days, 4 pm cut-off for tomorrow, Sunday left out, per plant in `DROP_APPS`) + morning / afternoon / any
time; saved by `saveOrder` like a staff order (one pending order per shop, same key = same order), "Connect" tag and
"Wanted …" for staff, the usual new-order alert. Elite: tab "Payments" → **Ledger**, new **Certificates** tab (Document
Store's public documents through Sales, `documents_url` in `DROP_APPS`). Sales migration `0038_app_orders.sql` (three
columns on orders). Platform and SSO token unchanged. Tests: Sales 1,916, app 32. Notes: `apps/order-capture/NOTES.md`.
**Deploy:** migration `0038`, then `order-capture`, then the app bundle (internal testing → owner's phone → Production).

### 2026-12-18 — Bluemins Connect 0.8 + 0.9: schemes, damaged boxes, new shops (v0.114.0, app 0.9.0) — Sales live 2026-12-18 (`d625352`), app bundle to upload
Owner 2026-12-18 ("0.8 and 0.9 together, deploy all together, app and backend"; mock-up
https://claude.ai/artifact/TbCyDxMN2PwiW8GuoTLr6R; plan `docs/CONNECT_VERSION_PLAN.md` "0.8 + 0.9" with each decision and
why). **Schemes** (Rates → Schemes, owner): "every 12 boxes, 1 free" per product, added automatically on app orders of
Standard shops (owner overruled "show only"). **Damaged boxes** (Elite): report from a delivery within 7 days with photos;
Sales → Damaged boxes, one tap replaces them free on the pending or next order, or turn down with a reason. **New shops**
(owner: one login screen, server checks new or existing; onboarding simplified into the Shop profile): a number that is no
customer gets the same WhatsApp code and is a customer at once (Standard), fills its profile when it likes, and its
first delivery waits for staff's "Accepted after call". Off until `new_shops` in `DROP_APPS`. Sales migration
`0039_returns_schemes_signups.sql` (approved by the owner; later the same day + `schemes.customer_types`: a scheme is per
customer type, a shop sees it only once it has told its kind of business, asked on Home with one tap). Two platform kinds; SSO token unchanged. Tests: Sales 1,967, app
37. **Live 2026-12-18** (`d625352`, migrations `0038` + `0039` applied); `documents_url` set in `DROP_APPS`; privacy page and
Play Data safety updated; app 0.9.0 on internal testing and in Production review with Managed publishing (owner presses
Publish). Elite Certificates seen on a phone. **Next:** the rest of the phone tests → Publish → `"new_shops": true`
(handover: `docs/CONNECT_VERSION_PLAN.md` section 0).

### 2026-12-19 — Bluemins Connect ON by default (v0.114.1) — live 2026-12-19 (`b2f1a49`)
Owner 2026-12-19 ("make it default ON"). A customer whose Connect switch was never set can use the app (Standard, main
brand only), existing customers included; a saved "off" and switched-off customers stay out; Elite stays the owner's
choice. Connect shops lists every active customer not switched off. No migration; platform and SSO token unchanged. Notes:
`apps/order-capture/NOTES.md`.

### 2026-12-19 — Bluemins Connect: orders from the app were refused (B-27, v0.114.2, app 0.9.1) — Sales live 2026-12-19 (`1040e99`), app bundle to upload
Reported by the owner 2026-12-19 (Standard shop sees the scheme, can't order). App 0.9.0 sends each line as `qty`, Sales
only took `quantity`, so every app order got "Invalid request" (Elite too). Sales now takes both words, so 0.9.0 works
once Sales is deployed. **App 0.9.1** (versionCode 10): sends `quantity`, and Order again / New order are the first card on
Home (were below the schemes and the empty order card). No migration; platform and SSO token unchanged. A Sales test sends
the app's exact order body. **Next:** deploy Sales, upload 0.9.1, one real order from a phone, then Publish.

### 2026-12-19 — Bluemins Connect: weekly polls open by themselves (v0.115.0) — live 2026-12-19 (`1040e99`), off until the owner switches it on
Owner 2026-12-19 ("I am ok with the Automatic option"; mock-up https://claude.ai/artifact/1BdhKUP5APS75AHovr7PdJ). The 16
questions of `docs/CONNECT_POLLS.md` are in Sales (`src/lib/poll-bank.ts`). Customers → Connect polls → **Weekly polls**:
the owner switches it on once (off at first); every Monday 10 am the next question opens with the "New poll" push and
closes when Sunday ends, then the list starts again. Skip / Use a question; a week with the owner's own poll gets no weekly
one. The polls list shows the top answer, a weekly poll's page why we ask. The existing 5-minute push job opens it (no new
cron job). Sales migration `0040_weekly_polls.sql` (`poll_auto_changes` append-only, FORCE RLS; `polls.bank_key` /
`bank_week`, one a week). Platform, app and SSO token unchanged. **Deploy:** migration `0040`, then `order-capture` (with
v0.114.2); then the owner switches it on.

### 2026-12-19 — Reports: "Avg price" on Sales by Item (v0.115.1) — live 2026-12-19 (`d266328`)
Owner 2026-12-19. A new column (screen, print, CSV): amount ÷ quantity sold, before / with GST as chosen, free boxes left
out. No migration; platform and SSO token unchanged. Notes: `apps/order-capture/NOTES.md`.

### 2026-12-19 — Receivables: item filter + print on one page (v0.115.2) — live 2026-12-19 (`bbb1e01`)
Owner 2026-12-19 ("item wise filter", "the PDF should come in one page"). All four Receivables reports: an **Items** tick list
(same as Sales by Item), page + CSV; counts the **whole bill** of every bill that has a ticked item, because payments are
made on a bill, not on an item (opening balances, free boxes and advances drop out; the report says so). **Print** has its
own sheet: one A4 page whenever readable (two columns side by side from about 75 customers, up to about 220; longer
reports run on to more pages, text never smaller). No migration; platform and SSO token
unchanged. Notes: `apps/order-capture/NOTES.md`.

### 2026-12-19 — Reports: "Avg price" on Sales by Customer (v0.115.3) — live 2026-12-19 (`1f51cdb`)
Owner 2026-12-19. Same rule as Sales by Item (v0.115.1), across every product the customer bought (pick one item to compare
customers). No migration; platform and SSO token unchanged. Notes: `apps/order-capture/NOTES.md`.

### 2026-12-19 — 20 L tile: 20 L dues apart from the boxes (v0.116.0) — live 2026-12-19 (`fe7ff9d`)
Owner 2026-12-19 ("I do not want that to mix up with other products"; "a separate tile altogether"; mock-up
https://claude.ai/artifact/N5692HV8Ww8LWf6SxgV3mJ; decisions with why `docs/JAR_ACCOUNT_PHASE_PLAN.md`). A launcher card **20 L**
(owner, Accounts; Marketing staff see dues only; hidden when the plant has no 20 L customers) opens `/jar` in the Sales app:
Dues, Customers, Payments, Month update, Buys both, each customer's 20 L account. **Sales is boxes only everywhere.** A customer
who buys both = one customer, two accounts; every payment belongs to one, staff pick it on a collection, the owner moves a
wrong one with a reason. **20 L has no bills, only dues** (owner). Sales migration `0041_jar_account.sql` (`payments.account`,
`collection_lines.account`). Summary view `jar`; SSO token unchanged. **Deploy:** migration `0041`, then `order-capture`, then
the platform. Later (TODO): import the other app's consumption report.

### 2026-12-19 — 20 L tile: view only for everyone but the owner (v0.116.1) — live 2026-12-19 (`4b79a43`)
Owner 2026-12-19 (the other 20 L app keeps the transactions). New right `jar_edit` (owner only, checked on the server): receive,
post / turn down a 20 L collection, cancel, write off. Accounts and Marketing staff only look; Accounts still record cash
collected on the day sheet (the cash box must match) and the owner posts it. No migration; platform and SSO token unchanged.
Decision with why: `docs/JAR_ACCOUNT_PHASE_PLAN.md`.
