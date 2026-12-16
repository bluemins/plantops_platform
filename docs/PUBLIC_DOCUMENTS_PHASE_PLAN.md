# Public documents: licences and lab reports on bluemins.life — phase plan

Asked by the owner 2026-12-16: "a better way to share test reports and FSSAI certificates publicly", "think from the
bluemins.life perspective as well". Mock-up (4 screens: computer page, phone list, phone viewer, owner's tick in
Document Store): https://claude.ai/artifact/Pevt1FSy2mvdp6nXhTQCo9 — OK'd by the owner 2026-12-16 with the plainer
heading (D13).

## 0. Status and handover

| Phase | What | Status |
|---|---|---|
| P0 | Decisions, mock-up, this plan | **done 2026-12-16**; owner answered every open question the same day |
| P1 | Document Store: "Show on public website" tick + public read API | **live 2026-12-16** (v0.111.0, `bc1ad35`) |
| P2 | bluemins.life: new certificates page that reads the live list, PDF opens on the page | **live 2026-12-16** (website `841b7a7`) |
| P3 | Switch-over: old `certifications_*.html` addresses (bottle QR) open the new page; home page section; the 2 documents ticked | **done 2026-12-16**: 3 documents ticked by the owner (water test report, FSSAI licence, ISO 9001:2015), dynamic QR on all three bottles points to https://bluemins.life/certificates.html; a bottle scan still to be checked by the owner |
| P4 | Sharing: QR poster, WhatsApp bot "certificates" reply, Bluemins Connect link | later, when the owner asks |
| P5 | Batch test report by QR on the bottle (Lab Records) | later, own plan |

**Next step (after the owner's yes to deploy):** migration `0003` → `document-store` (with `PUBLIC_SITE_ORIGINS=https://bluemins.life`,
`PUBLIC_SITE_PAGE=https://bluemins.life/certificates.html`) → `platform` (plant lookup for Document Store) → push the website repo.
Then the owner: Document Store → FSSAI licence and the product water report → "Show on public website" (upload current
PDFs first if missing); change the dynamic QR on the three bottles to https://bluemins.life/certificates.html; scan one.
Built: tick box on a document's page (owner; support reads), 🌐 Public website page (order), `GET /public/<code>/documents.json`
and `/public/<code>/files/<public id>` outside the login (CORS for listed origins, 120 a minute per address, one 404 for
every refusal, expired = "Renewal in progress" with no file), views per day, Activity log wording. Tests: Document Store
125, platform 472.

## 1. Where things are today (checked 2026-12-16)

- **bluemins.life** (static, GitHub Pages, repo `bluemins/bluemins.github.io`, clone `~/projects/bluemins.github.io`):
  the home page's "We've got the receipts" section links to `certifications_1.html`. There are three copies of that page
  (`certifications_1.html`, `_250.html`, `_500.html`, only the title differs), most likely the targets of the QR codes
  printed on the 1 L / 250 ml / 500 ml labels. Each lists **10 documents as Google Drive links** in the old dark look
  (Orbitron font), not the home page's new look of 2026-12-08.
- Problems: the Drive files are copied by hand, so a renewed licence is not updated there; nothing marks an expired
  one; the page doesn't match the site; a Drive link on a phone opens Google's viewer or a download.
- **PlantOps Document Store** already holds the real documents with versions: name, certificate no., authority, issued
  on, expires on, file (PDF / photo ≤ 10 MB). It needs a login for everything. The only PlantOps page strangers can open
  is the Job applications page.

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| D1 | **bluemins.life shows the page; Document Store is the source.** The page on bluemins.life reads a small live list from PlantOps each time it opens (owner, 2026-12-16, "as recommended") | Customers stay on the brand's own address (found on Google, printed on the labels); a renewal in Document Store reaches the website by itself, no re-uploading to GitHub or Drive |
| D2 | **Two documents for now, more later:** the **FSSAI licence** and the latest **product water report** from the NABL lab (owner, 2026-12-16) | The owner's choice; the page is built for any number, a third ticked document just adds a card |
| D3 | **Show the PDF** (owner), opened inside the page, plus Download | A licence is meant to be seen. Opening it on the page works on phones too (Android Chrome otherwise downloads a PDF instead of showing it) |
| D4 | **Nothing is public until the owner ticks it**, one tick per document, owner only, audited | First time PlantOps shows plant data without a login: it must be a deliberate choice per document |
| D5 | **The public answer is a short fixed list of fields:** public name, one line for customers, certificate no., authority, issued on, expires on / tested on, status, and the latest version's file. Never the responsible person, remarks, support contact, reminders, older versions or who uploaded | Least data needed; the rest is internal |
| D6 | **Expired = "Renewal in progress", no file and never "Valid".** A document past its date stays on the page with that label until the renewal is uploaded | Showing an expired licence as current would mislead; hiding it silently would look like it never existed |
| D7 | **Built generic** (no Bluemins code in PlantOps): the API is per plant code (`/public/<code>/…`), any plant can tick documents. The Bluemins look lives only on bluemins.life | Project rule "no customer-specific code" |
| D8 | **No new Railway service.** Document Store (`docs.bluemins.life`) answers the public requests | Railway cost rule (STABILITY_PLAN section 9) |
| D9 | **If PlantOps can't be reached, the page still works:** the two documents are also written into the page as plain text (name + "call us for a copy"), and the live list replaces that when it arrives | A broken or empty licences page looks worse than a slightly older one; also lets Google read the page |
| D10 | **The bottle QR points to the new page; the old addresses redirect.** The owner (2026-12-16): the bottle labels use a **dynamic QR**, so its target can be changed to `bluemins.life/certificates.html` without reprinting. `certifications_1/250/500.html` become one-line redirects to it | The dynamic QR removes the need to keep three copies; the redirects cost nothing and catch old links shared on WhatsApp or saved by shops |
| D11 | **The other 8 documents on today's page** (ISO, ground water, raw water report, NAC, GST, CTO, CTE, trade licence) leave the page until each is in Document Store and ticked (owner OK, 2026-12-16) | Only what's ticked shows, so nothing stale stays online; the owner can tick more later (D2) |
| D12 | **View counts per document per day, no IP or device kept**; the owner sees "Opened 34 times this month" | Lets the owner see it's used, without tracking people |
| D13 | **Plain words on this page:** heading "Licences & lab reports", sticker "Checked", no slang (owner OK, 2026-12-16; the home page keeps "no cap" / "We've got the receipts") | Inspectors, tender officers and older customers read this page; the owner asked what the slang meant |

## 3. Phases

### P1 — Document Store: the tick and the public read API

**Database (Document Store migration `0003_public_documents.sql`, show the owner first):**
- `public_listings` (append-only, newest row per document wins): `tenant_id`, `document_id`, `shown` (bool),
  `public_name` (≤ 80), `public_line` (≤ 160, optional), `sort` (int), `by_user_id`, `by_name`, `at`. FORCE RLS;
  `doc_app` SELECT + INSERT only. (Same "newest row wins" pattern as Attendance's `staff_orders`.)
- `public_views`: `tenant_id`, `document_id`, `day`, `views` — one row per document per India day, `doc_app` INSERT +
  UPDATE on `views` only (`insert … on conflict do update`). No IP.
- No security-definer function: the plant comes from its code through the platform's `plantByCode` (below), then
  everything runs inside `withTenant` with RLS as usual.

Draft (shown to the owner 2026-12-16, **not applied, waiting for approval**):

```sql
-- Public documents P1: the owner ticks which documents bluemins.life (or any plant's site) may show.
create table document_store.public_listings (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  document_id uuid not null,
  public_id   text not null check (public_id ~ '^[A-Za-z0-9_-]{16,32}$'),  -- random, never the document's uuid
  shown       boolean not null,
  public_name text not null check (length(trim(public_name)) between 1 and 80),
  public_line text check (length(public_line) <= 160),
  sort        integer not null default 0,
  by_user_id  uuid not null,
  by_name     text not null,
  at          timestamptz not null default now(),
  foreign key (tenant_id, document_id) references document_store.documents (tenant_id, id)
);
create index public_listings_latest on document_store.public_listings (tenant_id, document_id, at desc);

create table document_store.public_views (
  tenant_id   uuid not null,
  document_id uuid not null,
  day         date not null,          -- India date
  views       integer not null default 1 check (views >= 1),
  primary key (tenant_id, document_id, day)
);
-- both: enable + force row level security, tenant_isolation policy (as every table)
grant select, insert on document_store.public_listings to doc_app;   -- no UPDATE, no DELETE: newest row wins
grant select, insert on document_store.public_views to doc_app;
grant update (views) on document_store.public_views to doc_app;      -- the day's counter only
```

**Owner screens (mock-up screen 4):**
- On a document's page, a **Public website** box: tick "Show on bluemins.life", name for customers, one line, Save,
  Copy public link, Open the page, opened N times this month, "on the page since … ticked by …".
- Documents → **Public website**: the ticked documents in page order (↑ / ↓).
- Archive a ticked document → it leaves the public list (status check at read time, no extra row).
- Audit `public.show` / `public.hide` / `public.edit`; Recent changes and the Activity log word them.
- Support view: sees the box read-only.

**Public API (outside the login proxy; added to the matcher's exclusions like `api/plantops/`):**
- `GET /public/<code>/documents.json` → `{ plant, checked_at, documents: [{ id, name, line, kind, certificate_no,
  authority, issued_on, expires_on, status: "valid" | "renewal" | "no_expiry", file_url | null, pages? }] }`.
- `GET /public/<code>/files/<public id>` (`?download=1` = download) → the latest version's file, `Content-Disposition: inline`, only if ticked,
  not archived, not expired; counts a view.
- One **404 for every refusal** (unknown code, nothing ticked, not ticked, archived, expired file), like the job page,
  so nobody can probe which plants or documents exist.
- **CORS** only for the origins in a new setting `PUBLIC_SITE_ORIGINS` (shared copy: `https://bluemins.life`), so other
  sites can't embed the files through a browser; the JSON is cached 5 minutes (`Cache-Control: public, max-age=300`).
- Rate limit per address with `rateLimit` / `clientIp` from module-kit (e.g. 120 a minute).
- `id` is a random public id, never the database uuid of the document.

**Platform:** `plantByCode` (`apps/platform/src/server/plant-lookup.ts`) allows only `job_applications` today; widen
`LOOKUP_MODULE` to a set with `document_store` (same one-404 rule; module must be switched on for the plant). No
migration; SSO token unchanged.

**Tests:** owner-only tick (keeper / viewer / support refused), tenant isolation (plant A's code never shows plant B's
documents), the fixed field list (no responsible person etc. in the JSON), expired → `renewal` and the file 404,
archived → gone, older versions never served, 404 sameness, CORS allow / refuse, rate limit, view count.

**Release:** Document Store v0.111.0 (+ platform). Deploy: migration `0003`, then Document Store, then the platform;
set `PUBLIC_SITE_ORIGINS`.

### P2 — bluemins.life: the new certificates page

In `~/projects/bluemins.github.io` (mock-up screens 1–3):
- New `certificates.html` in the home page's look (cobalt / sky / lemon, Unbounded + Figtree, stickers, thick
  outlines): hero "The receipts.", "All valid today" sticker, one big card per document (licence no., issued by, valid
  until / tested on, status chip, View / Download), "How we keep this honest" three steps, call / WhatsApp box.
- A short script fetches `docs.bluemins.life/public/001/documents.json` and draws the cards; until it answers, the
  plain-text fallback (D9) shows.
- **View** opens the PDF on the page with **PDF.js** (Mozilla's free viewer, copied into the repo so nothing depends on
  another site), pages, zoom, Download, "Share on WhatsApp" (shares the page link, not the file). A photo file is shown
  as an image.
- Light and dark like the home page; works at 360 px; no cookies, no tracking.
- Checked in a browser at 390 / 1280 px against the live API (after P1 is deployed).

### P3 — switch-over

- `certifications_1.html`, `_250.html`, `_500.html` become one-line redirects to `certificates.html` (D10).
- The owner changes the **dynamic QR's target** to `https://bluemins.life/certificates.html` in the QR service, then
  scans a bottle to check.
- Home page "We've got the receipts" list shows the same ticked documents (or links only) and its button goes to the
  new page.
- The owner ticks the two documents in Document Store (uploads the current PDFs first if they aren't there), checks
  the page on a phone.
- The Google Drive links stop being used (the owner may keep the Drive files privately).
- Record in `docs/deployments/shared.md`.

### P4 — sharing (later, owner to ask)

- Document Store: "Print QR poster" for the public page (like the job page's).
- WhatsApp bot: a "certificates" / "licence" reply with the page link.
- Bluemins Connect: a "Licences" link in the app.

### P5 — batch test report by QR (later, own plan)

A batch number or QR on the bottle opens `bluemins.life/batch?no=…`, which shows that batch's test results from Lab
Records: approved batches only, never one on hold, values next to the limits. Needs its own plan (Lab Records public
API, what is printed on the label, how long batches stay visible).

## 4. Open questions for the owner

None (all answered 2026-12-16: D2, D10, D11, D13). Waiting only for the migration's approval (P1).
