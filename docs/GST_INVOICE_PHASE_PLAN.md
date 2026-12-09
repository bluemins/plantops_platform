# GST tax invoices made in PlantOps (no more Zoho CSV): phase plan

Asked by the owner 2026-12-08: "Once the bill is made … instead of exporting the CSV for Zoho, I want to create the GST
invoice here in PlantOps." Status: **plan and migration `0034` approved by the owner 2026-12-08; GI1 live (v0.104.0, 2026-12-08); GI4 GSTR-1 built (v0.105.0).**
Mock-up (5 screens, updated 2026-12-08 to the owner's two samples): https://claude.ai/artifact/MnUdE7ZG9DRSadFwFw8sKo

**This changes an earlier decision.** Before (owner, 2026-11-06 / 11-07, `docs/ZOHO_IMPORT_PHASE_PLAN.md`,
`docs/BILL_FIELDS_PHASE_PLAN.md`): a PlantOps bill is a statement of account, never a tax invoice; Zoho stays for GST
invoices, through the CSV of "GST invoices to make". **Why it changes:** the CSV round trip is double work (download,
import into Zoho, type the INV number back) and keeps two copies of each invoice in step. PlantOps already works out
everything a GST bill needs (HSN, rate, CGST + SGST / IGST, customer GSTIN, place of supply; v0.42.0).

## 1. Decisions (owner, 2026-12-08)
| # | Decision | Why |
|---|---|---|
| G1 | **Invoice number series is configurable and goes up by 1 automatically**: prefix, next number, digits, optional year in the number (`INV-001851` or `INV-26-27/0001`). | The owner wants to choose; continuing Zoho's series keeps one series for customers and the CA. GST allows any series that is consecutive and unique within the financial year, ≤ 16 characters. |
| G2 | **A bill saved with the GST tick gets its invoice number on save** (invoice date = bill date). | One step, no waiting list. The bill's money is fixed on save (append-only), so the number can be given at once. |
| G3 | **The CA files GST from a PlantOps GSTR-1 export.** | Once Zoho stops making invoices it can't give GSTR-1 data. |
| G4 | **No e-invoicing (IRN / QR):** turnover is under ₹5 crore. | Required only above ₹5 crore; can be added later through a GSP. |
| G5 | **Two invoice formats for now, from the owner's samples** (owner, 2026-12-08: "allow me to create invoice with the two format for now"): **Standard** = the owner's Zoho invoice INV-001850; **Detailed** = the Tally-style Mina Minerals invoice. The owner picks the plant's default; any invoice prints in either. Classic / Brand / Compact from the first mock-up are dropped. | The owner's real invoices are the reference; more formats only when asked. |

## 2. The two formats (mock-up screens 3 and 4)
**Standard (like INV-001850):** plant name, address, "India", GSTIN; "TAX INVOICE"; Invoice No. / Invoice Date / Terms /
Due Date; Place Of Supply; Bill To (name, GSTIN); lines # · Item & Description (product + line description) · HSN/SAC ·
Qty + unit · Rate · CGST % / Amt · SGST % / Amt (IGST % / Amt for another state) · Amount (taxable); Total In Words;
customer notes ("Thanks for your business."); Sub Total, Total Taxable Amount, CGST2.5 (2.5%), SGST2.5 (2.5%), Total,
**Balance Due** (total − paid on this bill at printing); "For PureVibe Enterprises", signature image, "Authorized
Signature".

**Detailed (like Mina Minerals):** "Tax Invoice"; seller block with State Name + Code; Buyer (Bill to) with address,
GSTIN, state; the right-hand boxes filled from PlantOps where it has the data: Invoice No. / Dated, **Delivery Note =
order no.**, Mode/Terms of Payment = terms, **Buyer's Order No. = reference / PO no.**, Delivery Note Date = delivered
date, **Dispatched through = vehicle**, **Destination = customer's place**; the others print empty (Reference No. & Date,
Other References, Dispatch Doc No., Terms of Delivery). Lines Sl · Description · HSN/SAC · Quantity · Rate · per · Disc. %
· Amount, with CGST / SGST (or IGST) "OUT PUT" rows; Total; amount in words; E. & O.E; **HSN summary table** (taxable,
rates, amounts, total tax); tax amount in words; Declaration; Company's Bank Details; for … / Authorised Signatory;
"SUBJECT TO … JURISDICTION"; "This is a Computer Generated Invoice".

Both: A4 portrait, printed or saved as PDF from the browser (like the statements and Lab registers; no server PDF).
Copies: Original for Recipient / Duplicate for Transporter / Triplicate for Supplier, picked when printing.

## 3. What gets built
1. **Rates → Bill settings → GST invoices** (owner; mock-up screen 1): number series with a live "Next invoice" preview
   (the next number can only be raised, never set below one already used); default format (Standard / Detailed); bank
   details (holder, bank, account no., branch & IFSC: Detailed always, Standard optional); signature image (PNG / JPEG,
   upload once); jurisdiction town; declaration text (pre-filled with the sample's wording).
2. **Make bill:** unchanged form; with the GST tick on, the save gives the next number under the plant's existing bill
   save lock (two phones can never get the same number). Without the tick the bill stays a statement of account.
3. **Bill page** (screen 2): invoice number box ("fixed, can't be edited"), **Print / PDF** with a format choice,
   **Send on WhatsApp** (a message with a link to the invoice page; the customer opens it without a login through a
   signed link, like the Drop look / app icon links; never other bills).
4. **Corrections:**
   - **Cancel** (owner / Accounts, reason) only while its month is not marked filed: the number stays used, shows as
     cancelled, and the GSTR-1 lists it as cancelled. Making a new bill gives a new number.
   - After the month is filed: **credit note** `CN-0001…` (own series, same settings screen): boxes returned or an amount,
     reason; prints in the same format with "CREDIT NOTE" and the original invoice no.; lowers what the customer owes
     (a ledger adjustment, like a write-off) and goes into the next GSTR-1 (CDNR / CDNUR).
   - Edit details (v0.98.0) still allowed for salesperson, vehicle, PO no., notes; never money, GSTIN or number.
5. **Reports → GST → GSTR-1** (screen 5; owner + Accounts download, owner marks filed): per month B2B per invoice, B2C
   small summary by rate and state, HSN summary, documents issued (first / last number, count, cancelled), credit notes;
   checks before download (GSTIN shape, missing HSN, missing GST rate); **Excel** in the GST offline tool's sheet layout
   and **JSON** for the offline tool; **Mark month as filed** (locks cancelling for that month).
6. **Zoho:** "GST invoices to make" and Download for Zoho stay only for GST bills made before the switch date and not yet
   numbered; after the switch date the list stays empty. Old bills keep their Zoho GST invoice no.; Find a bill finds
   both kinds.
7. **Plant details for the invoice:** the platform's branding answer to modules gains the plant's address, city, state
   and PIN code (from Business details; no platform migration, small platform change). SSO token unchanged.

## 4. Database (owner's approval needed before any code)
**Sales migration `0034_gst_invoices.sql`** (proposed; FORCE RLS on every new table; no DELETE anywhere):
- `invoice_series` (tenant, kind 'invoice' / 'credit_note', prefix, next_no, digits, year_in_number, who, when):
  append-only, newest row wins; a row whose next number is below one already used is refused.
- `bill_settings`: + `invoice_format` ('standard' / 'detailed'), bank holder / name / account / branch-IFSC,
  `show_bank_standard`, `jurisdiction`, `declaration`, `signature_file` (stored with Sales' file storage) + column UPDATE.
- `bills`: + `invoice_no` (unique per plant when set; set only in the insert, never updated). Cancelling uses the
  bill's existing cancel columns; the server refuses it when the invoice's month is in `gst_filed_months`.
- `credit_notes` + `credit_note_lines` (number, bill it corrects, date, reason, lines, taxable / CGST / SGST / IGST,
  who): SELECT + INSERT only; counted in the ledger like an adjustment.
- `gst_filed_months` (month, who, when): SELECT + INSERT only.
No platform migration. SSO token unchanged.

## 5. Open points for the owner (recommendation first)
1. **Switch date and first number:** start the day GI1 goes live; first number = Zoho's last INV number this financial
   year + 1 (INV-001850 was 4 Dec; please send the last one). Zoho stops making invoices that day.
2. **Credit notes in the plan:** yes (recommended; after filing there is no other legal correction).
3. **Bank details, jurisdiction town** for the Detailed format; and whether Standard also prints the bank details.
4. **Signature:** upload the same signature image as on INV-001850 (recommended), or leave blank for a hand signature.
5. **Who makes GST bills:** unchanged (owner, Order desk, Accounts).

## 5b. Owner's answers (2026-12-08)
- **Plan and migration `0034`: OK.**
- **Last Zoho invoice is INV-001851**, so the owner sets the series to `INV-` / next number **1852** / 6 digits.
  **Why:** PlantOps continues Zoho's run so the CA sees one unbroken series for the year.
- **Credit notes: OK** (GI3). They get their own migration `0036` in GI3 (`0035` went to WhatsApp leads, 2026-12-09) (built when needed, so 0034 stays small).
- **Each format has its own settings** ("configurable template wise"): bank details, signature on / off, footer per
  format; declaration and jurisdiction for Detailed. **Why:** the two samples print different things; one shared set
  would force one look on both.
- **Signature: uploaded** (PNG / JPEG / WebP ≤ 1 MB, newest used, kept with Sales' files). **Why:** the owner wants the
  printed invoice signed without a hand signature each time.
- Built while making it: GI1 has **both** formats (the owner asked for "the two formats for now"), so GI2 keeps only
  Send on WhatsApp.

## 6. Phases (each tested, released and tried by the owner before the next)
- **GI1: invoice numbers + Standard format.** Migration `0034`; settings (series, format, bank, signature,
  jurisdiction); number on save; Standard format print / PDF; cancel rule; switch date for the Zoho list; platform
  branding answer with the address. Tests: numbers consecutive and unique under two saves at once, never reused after a
  cancel, the raise-only rule, tenant isolation, roles, the printed fields against INV-001850's numbers (₹900 + 22.50 +
  22.50 = ₹945, words).
- **GI2: Detailed format + Send on WhatsApp.** HSN summary, the delivery boxes, bank / declaration / jurisdiction, the
  signed customer link. Tests: Mina Minerals sample numbers (₹20,800 at 18 % → ₹24,544, tax in words).
- **GI3: credit notes.** CN series, form, print, ledger, statement / Receivables.
- **GI4: GSTR-1.** Month page, checks, Excel + JSON, Mark month filed. Tests against a month of plant 001's bills,
  compared by the CA with what Zoho gave for an earlier month.

## 7. GI4 in detail: GSTR-1 export + mark month filed (planned 2026-12-08, owner: "make both")
**Why GI4 before GI2 / GI3 (recommended to the owner 2026-12-08, accepted):** from 8 Dec invoices are made in PlantOps, so
the CA can't take December from Zoho alone; December's GSTR-1 is due 11 Jan 2027.

**Page:** Sales → Bills → **GSTR-1** (`/bills/gstr1?m=2026-12`), one month at a time. Not under Reports, because Reports is
owner-only and Accounts prepares the files for the CA.
- **Status line:** Not filed / Filed on … by ….
- **Where the month's invoices come from:** PlantOps invoices (first – last number, count, cancelled). Invoices made in
  Zoho that month are *not* in the file (see decision Q1).
- **The tables, each with count and taxable value:** B2B 4A (customer has a GSTIN, invoice-wise); B2CL 5 (no GSTIN,
  other state, invoice over ₹1 lakh, invoice-wise); B2CS 7 (no GSTIN, the rest, one row per place of supply + rate);
  CDNR 9B / CDNUR 9B (credit notes: empty until GI3); HSN summary 12 split **B2B / B2C** (since May 2025), one row per
  HSN + rate with quantity and UQC; Documents issued 13 (the invoice series' first – last number, total, cancelled).
- **Totals:** taxable, CGST, SGST, IGST, invoice value; must equal the bills.
- **Checks before downloading** (amber, each opens the bills): a customer GSTIN that fails the check character; a line
  without HSN; an invoice in the month with no place of supply; a gap in the invoice numbers; **bills without the GST
  tick that month** (count and value: they are not in the file, see Q2).
- **Download Excel:** the GST offline tool's workbook layout (sheets `b2b, sez, de`, `b2cl`, `b2cs`, `cdnr`, `cdnur`,
  `hsn(b2b)`, `hsn(b2c)`, `docs`, with the tool's column headings), so the CA can open it or import it into the tool.
- **Download JSON:** the portal / offline-tool JSON (`gstin`, `fp` = MMYYYY, `b2b`, `b2cl`, `b2cs`, `cdnr`, `cdnur`,
  `hsn` with `hsn_b2b` / `hsn_b2c`, `doc_issue`). GSTN publishes no official schema: the first month the CA imports the
  JSON into the offline tool before uploading; if it is refused, the Excel still works and I fix the JSON.
- **UQC (unit) for the HSN table:** from the Rates unit, shown on the page: box → BOX, bottle → BTL, piece / pcs → PCS,
  litre → LTR, everything else (jar, can) → NOS.
- **Mark <month> as filed:** a confirm screen (type the month's name); writes `gst_filed_months` (table already live in
  `0034`). From then on cancelling an invoice of that month is refused (already built in GI1); the page shows Filed.
- **Who:** owner and Accounts see the page and download; **only the owner marks filed**; support reads (logged).
- **No migration** (`gst_filed_months` exists). Platform and SSO token unchanged. Every download is audited.

**Decisions for the owner (recommendation first):**
- **Q1 December, half Zoho and half PlantOps:** PlantOps' file has only PlantOps invoices (INV-001852 on); the CA takes
  Zoho's own GSTR-1 report for INV-…–001851 and combines the two once, for December only. **Why:** Zoho's invoices carry
  Zoho's own date and amounts (the date is the day the CSV was imported), which PlantOps doesn't hold, so copying them
  from the PlantOps bills could put a wrong date or amount in a legal return. From January everything is in PlantOps.
- **Q2 bills without the GST tick:** left out of the file, shown as a count and value on the page; **the owner asks the
  CA** how they should be reported. **Why:** that is a tax question (whether those sales are taxable B2C supplies that
  belong in B2CS), not a software one; PlantOps must not guess.
- **Q3 who:** owner + Accounts download, owner marks filed (recommended), or owner only.
- **Q4 marking filed is final** (recommended; no migration), or with an Undo (needs a new table, migration `0035`).

**Owner's answers (2026-12-08): all four as recommended.** Q1 December = PlantOps invoices only, the CA adds Zoho's own
report for 1–7 Dec once (Zoho's dates and amounts aren't in PlantOps). Q2 bills without the GST tick left out, shown on the
page; the owner asks the CA. Q3 owner + Accounts download, only the owner marks filed, support reads. Q4 marking filed is
final (confirm by typing the month), no migration. Mock-up screens 5–7: https://claude.ai/artifact/MnUdE7ZG9DRSadFwFw8sKo

**Built 2026-12-08 as v0.105.0** (mock-up OK, "build it"): as planned above; no migration. Notes: `apps/order-capture/NOTES.md`.
