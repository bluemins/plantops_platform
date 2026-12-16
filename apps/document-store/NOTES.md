# Document Store – module notes

Phase 4 module (`apps/document-store`, port 3003), inserted by the owner on 2026-10-04. It holds the plant's
licences and certificates (FSSAI, BIS, pollution board, fire NOC, NABL…): their details, the file, every renewal,
and email reminders before and after expiry. Project rules live in the root `CLAUDE.md`. Built on the shared
module kit (`packages/module-kit`), like Lab Records.

## What it does
- **A document** has a name, certificate / licence no., issued on, expires on (blank = never), authority,
  contact for renewal / support, remark, a **responsible person**, and **a file** (PDF / JPG / PNG / WebP,
  ≤ 10 MB).
- **The responsible person** is one of the plant's owners, document keepers or plant staff, taken from the platform's
  `alert-contacts` (with email).
- **Renew** adds a new version with the new file and expiry. **Correct details** adds a new version with a
  required reason; the file is kept unless replaced. **Archive / restore** hides a document and stops its
  reminders; nothing is deleted.
- **Documents table** (home): Name | Certificate no. | Authority | Expires | Status | Responsible | Last
  reminder | File. It shows as cards on phones.
  - Filters: all / expiring ≤ 30 days / expired / no expiry / archived
  - Search: name, certificate no., authority
  - Sorted by the soonest expiry
- **Who:**
  - Owner, **Document keeper** and **Plant staff** (same rights as a document keeper; `canManage` in
    `src/server/session.ts`) manage documents.
  - Only the owner exports (`/api/export`, CSV of every version; `/api/export/files`, ZIP of the manifest and
    every original version file) and sees `/support-access`.
  - super_admin's support view is read-only, and every page **and file** opened is logged.
- **Languages:** English, Hindi and Odia are selectable from the header. The selection is a protected,
  HTTP-only browser preference; no user or tenant schema changed. Expiry reminder emails remain English until
  the platform stores a language preference per recipient.
- **Tile:** "N expired" (red), "N expiring soon" (amber), "N documents".

## App notifications (v0.9.0, docs/notifications.md N3)
Sent with `kit.notify` (texts in `src/server/notify.ts`), next to the email reminders, never blocking a save:
- **Expiry** (push): for each reminder stage newly reached in `queueReminders` (the email's once-per-version-and-stage
  rule), one notification per document to owners + people ticked for Document Store + the responsible person.
- **You are now responsible** (push, `only_listed`): only the person chosen, not when they chose themselves.
- **New document / renewed** (bell): owners + ticked, minus whoever did it.
- **Storage 80% / 95% full** (push): when an upload crosses the threshold; keyed to the plan's MB, so a bigger plan
  re-arms it.
The header shows a 🔔 to the platform's `/notifications` page with the unread count.

## Rules that are easy to get wrong
- **Append-only, enforced by the database.** `doc_app` has SELECT + INSERT everywhere. Column UPDATE only on:
  - `documents(status, responsible_user_id, responsible_name, updated_at)`
  - `reminders(status, error, sent_at)`
  
  There is **no DELETE**. Files are never replaced: storage writes use "create only" (`wx`), and keys are random
  (`tenant/<tenant_id>/<uuid>`).
- `document_versions`:
  - `version = 1` ⇔ `kind = 'initial'`
  - v > 1 needs a reason (database check)
  - issued_on ≤ expires_on
- **Uploads** (`POST /api/files`):
  - The raw file is the body, with its own Content-Type and the name in `X-File-Name` (URL-encoded).
  - The kit's `handleUpload` refuses form / plain-text types (CSRF), and checks size by header and while
    reading.
  - The type is decided by the first bytes (`sniffType`), never by the name.
  - The plan limit `limits.modules.document_store.storage_mb` covers the plant's total stored bytes.
- **Downloads** (`/files/:id`): the session plus RLS (another plant's file id → 404), `nosniff`, `no-store`, a CSP
  on images, `?download=1` to save.
- **Reminder stages** (`reminderStage()` in `src/lib/expiry.ts`, India dates):
  - `d30` (8–30 days left), `d7` (2–7), `d1` (1)
  - `d0` (expiry day **or up to 6 days after**: a late-added document or a missed run still gets the expiry
    mail)
  - `expired_wN` weekly after that
  
  Only the current stage is queued. The unique key `(version, stage, person)` sends it once, and a renewal (new
  version) starts afresh.
- **Recipients:** all owners + the responsible person.
  - No email → the row is `skipped – No email saved for this person`.
  - The responsible person no longer an owner / keeper / plant staff → `skipped`.
  - **One email per person per run**, listing all their due documents.

## Settings (environment)
| Setting | Purpose | Required? |
|---|---|---|
| `PLATFORM_URL` | the platform | yes |
| `MODULE_SECRET_DOCUMENT_STORE` | this module's client secret | yes |
| `DOC_SESSION_SECRET` | ≥ 32 characters | yes |
| `DOC_DATABASE_URL_APP` | `doc_app` login | yes |
| `MODULE_URL_DOCUMENT_STORE` | https → secure cookies; also the link in emails | no |
| `DOC_STORAGE_DIR` | local files (default `./.data/documents`, gitignored) | no |
| `STORAGE_BUCKET` + `STORAGE_ENDPOINT` / `STORAGE_REGION` / `STORAGE_ACCESS_KEY_ID` / `STORAGE_SECRET_ACCESS_KEY` | S3-compatible storage (path-style, AWS SigV4, no SDK); a bucket requires both keys | no |
| `BREVO_API_KEY` + `MAIL_FROM` | email reminders through Brevo's HTTPS API; wins over SMTP when set. Needed on Railway Hobby, which blocks outgoing SMTP | no |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `MAIL_FROM` | email reminders by SMTP (hosts that allow it). Amazon SES (Mumbai) SMTP works; `SMTP_USER` and `SMTP_PASS` must be set together | no |
| `CRON_SECRET` | turns on the daily job: `POST /api/cron/daily` with `x-cron-secret`; dev: `pnpm --filter @plantops/document-store daily` | no |

Local setup: `./scripts/setup-module-db.sh document_store doc_app DOC 3003`, then
`pnpm db:migrate && pnpm db:seed`.

## Tests
`pnpm --filter @plantops/document-store test` runs against the real Postgres test database, a fake platform
(owners / keepers with emails, plan storage limit), a temporary file folder and a fake mailer.

| File | Covers |
|---|---|
| `documents.test.ts` | files, versions, append-only refusals, isolation, table, export |
| `reminders.test.ts` | stages, recipients, once-only, grouping, failures |
| `session.test.ts` | login, support view, upload route, tile |
| `storage.test.ts` | local and S3 drivers, file types |
| `mail.test.ts` | SMTP and Brevo API senders against local fake servers; incomplete settings |
| `language.test.ts` | translations and same-origin language preference |

## Open / later
- **Real S3:** SigV4 and a round trip pass against a fake server (`test/storage.test.ts`); a real bucket and its
  credentials are still required for the live check. Setting `STORAGE_BUCKET` switches all reads and writes to
  S3 immediately; it does not copy files off the local volume. Do not switch an existing deployment until every
  stored object has been copied and verified.
- **Live email:** the shared copy uses Brevo's HTTPS API (2026-10-04): Brevo SMTP from Railway Hobby timed out
  because Railway blocks outgoing SMTP. The first live send is still to be confirmed. A failed send is retried
  by each daily run for 7 days (by `created_at`), then stays failed. The daily workflow had never run until
  2026-10-04: GitHub rejected `daily.yml` because an unquoted `run:` line contained `x-cron-secret: ` (fixed with
  `run: |`). Reminders created before SMTP is configured remain pending (and old "Email is not set up yet"
  skipped rows are retried once SMTP is configured).

### 2026-10-19 — Document viewer (v0.27.0)
Plan: `docs/VIEW_ROLES_PHASE_PLAN.md`. The platform role **Document viewer** opens Document Store read-only: list,
documents and files. Every write already needed `requireManage` (owner / document keeper), the CSV / ZIP stay
owner-only, and `responsibleChoices` keeps `roleWorksIn`, so a viewer is never responsible. Header label "View only"
(`viewOnly` in English / Hindi / Odia). `reminders.ts`: a responsible person counts as active only while owner /
document keeper (the contacts list now includes viewers). Ticked viewers get Document Store alerts like ticked
keepers. No schema change. Tests: Document Store 109 (+2). **Not yet checked:** on screen.

### 2026-12-16 — Public documents on bluemins.life (v0.111.0)
Plan: `docs/PUBLIC_DOCUMENTS_PHASE_PLAN.md`. Migration `0003_public_documents.sql` (approved): `public_listings` (one row
per change, newest wins; random `public_id` kept for good so links and the page's `#id` stay the same) and `public_views`
(one row per document per day). Code `src/server/public.ts`. The owner ticks a document on its page; the public routes
`/public/<code>/documents.json` and `/public/<code>/files/<public id>` sit outside the login proxy, find the plant through
the platform's by-code lookup (one 404 for every refusal), serve only the latest version of an active, ticked document,
and give no file for an expired one ("Renewal in progress"). CORS only for `PUBLIC_SITE_ORIGINS`; 120 requests a minute
per address; cached 5 minutes. Audit `public.show` / `public.hide` / `public.edit` / `public.order` (Activity log
wording). Tests: `test/public.test.ts`; Document Store 125.
