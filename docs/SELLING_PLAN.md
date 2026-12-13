# Selling PlantOps to other plants — plan

Started 2026-12-10 by the owner: "enable other plants to use PlantOps, with just ₹1,999 + GST / month". This plan frames
the offer before the first paying plant: price, what's included, what it costs us, what must be ready, legal and tax,
and the steps. **Nothing here is built yet; no code change is planned until the owner decides the open points (section 7).**

Related: CLAUDE.md "Plans and limits" (central `tenant_plan`, billing by hand in v1), "Multi-tenancy and deployment"
(Shared by default, Dedicated as a paid upgrade), Phase 10 (website + provisioning), `docs/SETUP_CHECKLIST_PHASE_PLAN.md`
(what a new plant still has to set up).

## 0. Where things stand (handover)

- **Status:** idea → being framed. Owner's starting price ₹1,999 + GST a month (2026-12-10).
- **Next:** the owner answers P1–P10 (section 7), then S1 (paperwork) and S2 (readiness fixes) can start in parallel.
- **No paying plant yet.** Plant 001 (Bluemins / PureVibe Enterprises) is the only real user.
- **2026-12-13:** onboarding guides written (S3): `docs/onboarding/SELLER_ONBOARDING.md` (seller) and
  `docs/onboarding/PLANT_OWNER_GUIDE.md` (plant owner). Demo plant **999** prepared for buyers to test: one login per
  role (14 users), realistic sample data; usernames and roles in `docs/HANDBOOK.md` section 4, passwords / PINs only in
  `.env.demo` (git-ignored) and the password manager.
- **Domain:** discussed 2026-12-13, decided to discuss separately later (owner). Not needed for demos / tests; needed
  before the first paying outside plant (P6, work list in section 4 item 1).

## 1. Decisions (with why)

| # | Decision | Who / when | Why |
|---|---|---|---|
| D1 | Sell PlantOps to other RO / packaged-water plants as a monthly subscription | Owner, 2026-12-10 | The platform is multi-tenant from day one (RLS, plans, per-plant branding); plant 001 proves it works day to day |
| D2 | Starting price **₹1,999 + GST (18 %) per plant per month** (₹2,359 with GST, ₹28,306 a year) | Owner, 2026-12-10 | Low enough to be an easy yes for a small plant (less than one helper's monthly wage); one saved stock-out or unpaid bill pays for the year |
| D3 | Treat ₹1,999 as a **founder price** for the first 3–5 plants, locked 12 months; set the real price after ~3 months of data | Recommended by Claude, owner to confirm (P1) | We don't yet know the real cost per plant, which is mostly **support time**, not hosting |

## 2. The offer (proposed, owner to confirm)

| Item | Proposal | Why |
|---|---|---|
| Monthly | ₹1,999 + GST, founder price locked 12 months | D2, D3 |
| One-time setup | ₹5,000–10,000 + GST | Loading customers / products / users, Zoho import, training staff: the expensive part, done once |
| Yearly prepay | 12 months for the price of 10 | Steady cash, fewer drop-outs |
| Included | Staff modules on the Shared copy, up to **15 users**, storage limit (e.g. 1 GB), app notifications (bell + phone), the PureVibe staff APK, normal-hours support on WhatsApp / phone | Plan limits already exist (`max_users`, per-module storage) |
| Extra, at cost or as an add-on | WhatsApp messages via Twilio (thank-you, reminders), more users / storage, the WhatsApp bot, the customer app Drop, Dedicated hosting | These cost us per message / per plant or are still Bluemins-specific |
| Not included | Custom changes for one plant ("no customer-specific code" rule): a request becomes a setting for everyone, or waits | Keeps one codebase, one release line |
| Leaving | The plant can export its data (CSVs per module today; full one-plant export is the Phase 10 tool) | Usual objection to Shared hosting (CLAUDE.md) |

## 3. What it costs us

| Cost | Today | Grows with |
|---|---|---|
| Hosting (Railway, all services) | about $6–10 a month for everything (Stability plan section 9) | Mostly memory per service, **not** per plant; storage and database size grow slowly |
| WhatsApp (Twilio) | per message | Messages sent: charge at cost or leave off by default |
| File storage + backups (R2) | small | Photos / PDFs per plant (plan limits cap it) |
| **Support and onboarding time** | the owner + Claude sessions | **Every plant.** The real cost; measure hours per plant for the first 3 plants |
| Developer time for requests | same | Requests from other plants compete with plant 001's own work |

**Rule of thumb:** at ₹1,999 a plant must need less than about 2–3 support hours a month to be worth it. Measure this (S5).

## 4. Ready vs not ready

**Ready (built and running for plant 001):**
- Plant isolation in the database (RLS on every table), per-plant login with plant code, roles, audit logs.
- super_admin creates a plant, its plan, modules and first owner in one step; plan limits; switch modules per plant.
- Each plant's own name, logo and brand colour on its screens; the staff app (TWA) works for any plant.
- Setup checklist on Business details (what's left before each feature works).
- Support view: read-only, logged, visible to the plant owner.
- Nightly encrypted backups.

**Not ready / to check before selling (S2):**
1. **Addresses say Bluemins** (`app.bluemins.life`, `orders.bluemins.life` …). Another plant would log in on a
   competitor's brand. Options: a neutral domain (e.g. a PlantOps domain) pointed at the same services. See P6.
   **Work list (Claude, 2026-12-13):** buy the name; add it to all 8 Railway services + DNS records; change
   `PLATFORM_URL` on every service and each module's address (super_admin → Modules); cron-job.org jobs and GitHub
   variables; the staff APK (`assetlinks`, rebuild). There is one platform address, so **plant 001 moves too**: staff log
   in again, re-add the installed app and turn phone notifications on again; old addresses can redirect for a while. No
   database change. About one session plus the owner's DNS / Railway time; plan it first.
2. **Bluemins-only parts:** the customer app **Drop** (`life.bluemins.drop`), the **WhatsApp bot** (separate Bluemins
   repo), the Job applications bare address (`JOBS_DEFAULT_PLANT=001`). The code is generic (brand names in the code are
   only in comments / examples), but these three are set up for plant 001. Sell without them first (P5).
3. **GST tax invoices are a liability now.** PlantOps issues real tax invoices and GSTR-1 files; a wrong number, rate or
   HSN becomes the plant's tax problem. Needs a clear line in the terms (the plant checks its invoices and filings) and
   the setup step that sets each plant's invoice series and product GST rates.
4. **Onboarding is manual:** creating the plant, imports (Zoho, 20 L list, customers CSV), first users. Write one
   onboarding checklist (S3) so it takes hours, not days.
5. **Billing the plants is manual** (CLAUDE.md, v1): invoices from PureVibe (or a new entity), renewal dates are already
   on the plan (`renewal_tenants()` reminders exist).
6. **One support person.** Say plainly when support answers and what happens if the service is down.
7. **Data location:** Singapore (Railway). Fine for most; say it upfront.

## 5. Legal and tax (CA / lawyer to confirm)

- **GST on our subscription:** software subscriptions are taxed at 18 %. CA to confirm the SAC code and whether to bill
  from PureVibe Enterprises' existing GSTIN or a separate entity (P7).
- **Service agreement** (one page is enough to start): what's included, price and lock period, payment terms, support
  hours, no guaranteed uptime beyond best effort, data export on leaving, how long data is kept after leaving, the plant
  is responsible for its own invoices / filings / labour records.
- **Privacy / data terms:** under India's data protection law the plant decides about its data (its customers' and
  staff's phones, salaries); PlantOps processes it for them. Say what we store, where (Singapore), who can see it
  (support view, logged), backups, deletion on leaving.
- **Payment collection:** bank transfer / UPI against our invoice to start; no payment gateway in v1.

## 6. Steps

| Step | What | Code? |
|---|---|---|
| S1 | **Paperwork:** price sheet (one page), service agreement, privacy / data terms, our invoice format | No |
| S2 | **Readiness fixes** from section 4 that the owner picks (domain, hide Drop / bot / jobs for other plants, GST disclaimer) | Some, each planned first |
| S3 | **Onboarding checklist**: create plant, plan, modules, owner, products + GST rates, imports, users, staff APK, training; target: one day. **Written 2026-12-13:** seller's steps `docs/onboarding/SELLER_ONBOARDING.md`, owner's welcome guide `docs/onboarding/PLANT_OWNER_GUIDE.md` | Docs only |
| S4 | **First 1–3 pilot plants** at founder price; record setup hours and monthly support hours per plant | No |
| S5 | **Review after ~3 months:** cost per plant, what they used, what they asked for → set the real price and tiers | No |
| S6 | Phase 10 when needed: public website / sign-up, one-plant export tool, Dedicated copies | Yes, later |

## 7. Open questions for the owner (each with Claude's recommendation)

| # | Question | Recommendation | Why |
|---|---|---|---|
| P1 | Is ₹1,999 a founder price (locked 12 months for the first 3–5 plants) or the permanent price? | **Founder price** | Leaves room to raise it once real support cost is known, without breaking a promise |
| P2 | Setup fee? | **Yes, ₹5,000–10,000** | Onboarding is the most expensive hours; a fee also filters out plants that aren't serious |
| P3 | One price for all modules, or price by modules / users? | **One price up to 15 users**, extra users charged later | Simple to sell and to bill by hand; plan limits already support a user cap |
| P4 | WhatsApp messages: included or extra? | **Extra, at cost** (off by default) | A busy plant could cost more in messages than it pays |
| P5 | Offer the bot and Drop to other plants now? | **Not yet**: staff modules only | Both are set up for Bluemins and need per-plant Meta / Play setup |
| P6 | Keep `bluemins.life` addresses or get a neutral domain before the first plant? | **Neutral domain before the first outside plant** | A competitor's brand in the address is the first objection; DNS + service settings, no data change |
| P7 | Bill from PureVibe Enterprises or a separate entity? | **Ask the CA**; PureVibe is fine to start if the CA agrees | Tax and liability question, not a software one |
| P8 | Which plants first: friendly plants you know, or anyone? | **2–3 friendly plants** nearby | Honest feedback, forgiving of rough edges, easy to visit for training |
| P9 | Support hours promise? | **Mon–Sat, 10:00–18:00, reply same day** | Matches a one-person team; avoids promising what can't be kept |
| P10 | Hosting: Shared only for now? | **Shared only**; Dedicated only for a plant that insists and pays for it | Already the CLAUDE.md rule; Dedicated adds a copy to run |
