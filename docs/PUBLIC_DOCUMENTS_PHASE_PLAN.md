# Public documents: licences and lab reports on bluemins.life — phase plan

Asked by the owner 2026-12-16: "a better way to share test reports and FSSAI certificates publicly", "think from the
bluemins.life perspective as well". Mock-up (4 screens: computer page, phone list, phone viewer, owner's tick in
Document Store): https://claude.ai/artifact/Pevt1FSy2mvdp6nXhTQCo9 — waiting for the owner's OK.

## 0. Status and handover

| Phase | What | Status |
|---|---|---|
| P0 | Decisions, mock-up, this plan | **done 2026-12-16**, mock-up waiting for the owner's OK |
| P1 | Document Store: "Show on public website" tick + public read API | not started (migration to show the owner first) |
| P2 | bluemins.life: new certificates page that reads the live list, PDF opens on the page | not started |
| P3 | Switch-over: old `certifications_*.html` addresses (bottle QR) open the new page; home page section; the 2 documents ticked | not started |
| P4 | Sharing: QR poster, WhatsApp bot "certificates" reply, Bluemins Connect link | later, when the owner asks |
| P5 | Batch test report by QR on the bottle (Lab Records) | later, own plan |

**Next step:** the owner OKs the mock-up (and names the two documents, D2), then P1 in plan mode: show migration `0003`
before code.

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
| D2 | **Two documents for now, more later** (owner). Assumed: the **FSSAI licence** and the latest **product water report** from the NABL lab; the owner confirms which two | The owner's choice; the page is built for any number, a third ticked document just adds a card |
| D3 | **Show the PDF** (owner), opened inside the page, plus Download | A licence is meant to be seen. Opening it on the page works on phones too (Android Chrome otherwise downloads a PDF instead of showing it) |
| D4 | **Nothing is public until the owner ticks it**, one tick per document, owner only, audited | First time PlantOps shows plant data without a login: it must be a deliberate choice per document |
| D5 | **The public answer is a short fixed list of fields:** public name, one line for customers, certificate no., authority, issued on, expires on / tested on, status, and the latest version's file. Never the responsible person, remarks, support contact, reminders, older versions or who uploaded | Least data needed; the rest is internal |
| D6 | **Expired = "Renewal in progress", no file and never "Valid".** A document past its date stays on the page with that label until the renewal is uploaded | Showing an expired licence as current would mislead; hiding it silently would look like it never existed |
| D7 | **Built generic** (no Bluemins code in PlantOps): the API is per plant code (`/public/<code>/…`), any plant can tick documents. The Bluemins look lives only on bluemins.life | Project rule "no customer-specific code" |
| D8 | **No new Railway service.** Document Store (`docs.bluemins.life`) answers the public requests | Railway cost rule (STABILITY_PLAN section 9) |
| D9 | **If PlantOps can't be reached, the page still works:** the two documents are also written into the page as plain text (name + "call us for a copy"), and the live list replaces that when it arrives | A broken or empty licences page looks worse than a slightly older one; also lets Google read the page |
| D10 | **The old addresses keep working** (`certifications_1/250/500.html`): they become the new page (same content), not a 404 | Printed QR codes on bottles can't be changed |
| D11 | **The other 8 documents on today's page** (ISO, ground water, raw water report, NAC, GST, CTO, CTE, trade licence): proposed to leave the page until each is in Document Store and ticked. **Owner to confirm** | Only what's ticked shows, so nothing stale stays online; the owner can tick more later (D2) |
| D12 | **View counts per document per day, no IP or device kept**; the owner sees "Opened 34 times this month" | Lets the owner see it's used, without tracking people |

## 3. Phases

### P1 — Document Store: the tick and the public read API

**Database (Document Store migration `0003_public_documents.sql`, show the owner first):**
- `public_listings` (append-only, newest row per document wins): `tenant_id`, `document_id`, `shown` (bool),
  `public_name` (≤ 80), `public_line` (≤ 160, optional), `sort` (int), `by_user_id`, `by_name`, `at`. FORCE RLS;
  `doc_app` SELECT + INSERT only. (Same "newest row wins" pattern as Attendance's `staff_orders`.)
- `public_views`: `tenant_id`, `document_id`, `day`, `views` — one row per document per India day, `doc_app` INSERT +
  UPDATE on `views` only (`insert … on conflict do update`). No IP.
- `public_tenants()` security definer: plant id for a plant code only if it has a ticked document (or use the platform
  lookup below; decide in P1's plan).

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
- `GET /public/<code>/documents/<id>/file` → the latest version's file, `Content-Disposition: inline`, only if ticked,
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

- `certifications_1.html`, `_250.html`, `_500.html` become the new page (same file content, or a one-line redirect to
  `certificates.html`; decide in P2 by testing a QR scan on a phone).
- Home page "We've got the receipts" list shows the same ticked documents (or links only) and its button goes to the
  new page.
- The owner ticks the two documents in Document Store (uploads the current PDFs first if they aren't there), checks
  the page on a phone by scanning a bottle QR.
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

1. Which two documents? (Assumed: FSSAI licence + product water report.)
2. The other 8 on today's page: leave until ticked (recommended, D11), or keep them as plain text without files?
3. The mock-up's look and wording: OK, or changes? The owner asked (2026-12-16) what "no cap" and "The receipts" mean
   (slang from the home page: "no lie" and "the proof"). Recommended for this page: plainer words, heading
   "Licences & lab reports" and sticker "Checked ✓", same look, because inspectors, tenders and older customers read
   it too.
