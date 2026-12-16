# Activity log: what everyone did, in every module, by date

Asked by the owner on 2026-12-16: "if any staff changes some payment for any customer, I would like to know, date-wise
logging", then "it's not about one module, I would like to see all activity from different modules in a single page".
Mock-up approved the same day: https://claude.ai/artifact/HweQcJnrYT68AK3PqkxRMj ("OK, build as recommended").

## 1. Decisions (owner, 2026-12-16)

| # | Decision | Why |
|---|---|---|
| A1 | One **platform** page, `/admin/activity` ("Activity log" button on the dashboard), not one page per module | The owner wants every module's changes in one list. The platform is the only app that sees every module of the plant |
| A2 | **Read live** from each module when the page opens; nothing copied or stored | Every module already keeps an append-only audit log that nobody can edit or delete (database grants). Reading it live gives the full history from day one, needs **no migration**, and can't drift from the module's own record (CLAUDE.md "never a copy") |
| A3 | The platform asks with the existing **summary request token** and a new view `"activity"`, at `GET /api/plantops/activity?from=&to=` (approved as the permission change) | The same 60-second, one-plant, one-module ticket the tiles and the Setup checklist already use (precedent: view `"setup"`, SC-1). The SSO token is unchanged. A tile ticket can't open the endpoint and vice versa |
| A4 | Owners only; PlantOps support reads it from the super_admin plant page, and **each support look is a line on the owner's log** ("PlantOps support viewed the Activity log") | Staff must not see what other staff did, nor money. CLAUDE.md: the plant can see when support looked |
| A5 | **Red lines** = cancels, corrections, removals, undos, write-offs (`isCorrectionAction` in `packages/types`), with the reason | These are the changes worth checking (the owner's first worry: someone changing a payment). Payments themselves can never be edited, only cancelled with a reason and entered again |
| A6 | Filters: dates (Today / Yesterday + today / Last 7 days / This month / any), **Who did it** ("Everyone except me" by default), Module, Search, "Only cancels, corrections and removals"; CSV | From the mock-up. "Except me" because the owner's own changes are rarely what they're checking |
| A7 | **Logins hidden** unless "Show logins" is ticked (recommended) | Dozens a day; they would bury the real changes |
| A8 | **Up to 31 days** per look; at most 2,000 lines per module (the newest, with a "pick fewer days" note) | Keeps the page fast; CSV for longer periods means several looks (recommended) |
| A9 | **Release 1:** Sales, Attendance & Salary, Floor Stock, and Users & roles (the platform). **Release 2:** Lab Records, Document Store, Complaint Box, Job applications (recommended) | Money and staff changes happen in the first four. Lab Records and Document Store have no plain-words wording for their audit rows yet, so they take more work |
| A10 | A module that doesn't answer is **named on the page** ("Complaint Box didn't answer…"), never silently left out | A quiet gap would look like "nothing happened" |

## 2. What release 1 built (v0.109.0, 2026-12-16)

- **`packages/types`:** view `"activity"`; `ActivityEntry` / `ModuleActivity`, `MODULE_ACTIVITY_PATH`, `ACTIVITY_MODULES`,
  `ACTIVITY_MAX_DAYS`, `activityRange` / `activityBadRange` (India dates), `isCorrectionAction`.
- **`packages/module-kit/src/activity.ts`:** `activityRoute(kit, build)` (checks the ticket and dates, answers newest first),
  `auditEntry` (one audit row → a line: who from `details.by`, the user id from the actor, the reason, red from the action).
- **Sales** (`src/server/activity.ts`): the audit log (bot reads, calls and Drop logins left out, as on Recent changes) +
  every order's history (new, changed, delivered, undone, cancelled, notes; a WhatsApp order is its "New order" line);
  links to the bill, customer or order. **Found while building:** bills made / cancelled, payments received / cancelled,
  Zoho import / match, 20 L month update and contact persons had no wording and showed as raw codes on Sales' own Recent
  changes too; worded now (`src/lib/changes.ts`).
- **Attendance** and **Floor Stock** (`src/server/activity.ts`): their audit logs in Recent changes' words; Floor Stock
  also "Saved the stock count of …" and CSV downloads (Recent changes leaves those out), linked to the day page.
  Ordinary QR scans are not changes and stay out.
- **Platform:** `src/server/activity.ts` (own lines from `platform.audit_log` with names from `users`, merging, module
  links → `/sso/start`), `src/lib/activity-text.ts` (wording), `src/lib/activity-log.tsx` (the page),
  `GET /api/admin/activity`, `GET /api/super/tenants/:id/activity` (+ audit `support.activity_viewed`), the dashboard
  button and the super_admin plant page card.
- **No migration, no grant change; SSO token unchanged.**
- **Tests:** platform `test/activity.test.ts` (5), Sales (4), Attendance (2), Floor Stock (2): only the activity ticket opens
  each endpoint, dates checked, plain words, red + reason, links, a module down / junk named as missing, owners only,
  support logged, plant B never sees A.

## 2b. What release 2 built (v0.110.0, 2026-12-16)

Owner 2026-12-16: "build release 2 for the other modules". Same endpoint and helper in each; no migration, no grant change,
SSO token unchanged. Each module reads its own append-only records (its Recent changes covers only part of them):

- **Lab Records** (`src/server/activity.ts`): batches (added, ON HOLD, hold released with the note, approved, **rejected**
  with the reason), test entries (Entered … PASS / FAIL; a **correction** = a new version, red, with its reason),
  verifications, corrective-action notes, daily-check changes (**a changed limit is red**: it can turn a FAIL into a PASS)
  and CSV exports. Batch decisions and verifications are read from their own tables, not the audit log, so nothing
  shows twice.
- **Document Store**: its audit log (added, renewed with the new expiry, **corrected** with the reason, responsible person,
  **archived** / restored, CSV and ZIP exports); each document named by its latest version.
- **Complaint Box**: complaints logged, In progress, resolved with how, **reopened** (red, with why), notes, item-list
  changes and CSV.
- **Job applications**: applications from the public job page ("Ravi (job page)"), status changes and notes ("seen" marks
  left out), and the audit log (added by the plant, resumes, openings, Remove now, CSV, the 12-month removal).
- **Platform:** `ACTIVITY_MODULES` gains the four. Lab Records and Document Store save no name with their audit rows:
  a line with "Someone" and a user id gets the plant user's name from the platform; no user id = "PlantOps (automatic)"
  (the daily jobs).
- **Tests:** 3 per module (ticket, words + red + reason + links, plant B never sees A) and 1 platform name test. All suites
  pass: platform 471, Lab Records 129, Document Store 112, Complaint Box 195, Job applications 139; `next build` OK for all
  five.

## 3. Deploy order

Sales, Attendance and Floor Stock first (they answer the new endpoint), then the platform (it asks). Each service also
gets the new `packages/types` with the deploy. A module deployed later than the platform just shows as "didn't answer"
until it's live.

## 4. Next

- Owner: open Dashboard → Activity log, try "Only cancels, corrections and removals" for the last 7 days.
- Release 2 built (2b above). Deploy: the four modules, then the platform.
