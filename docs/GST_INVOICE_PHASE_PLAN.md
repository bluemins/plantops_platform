# GST tax invoices made in PlantOps (no more Zoho CSV): phase plan

Asked by the owner 2026-12-08: "Once the bill is made … instead of exporting the CSV for Zoho, I want to create the GST
invoice here in PlantOps." Status: **plan and mock-up for the owner's OK; nothing built.**
Mock-up (5 screens): https://claude.ai/artifact/MnUdE7ZG9DRSadFwFw8sKo

**This changes an earlier decision.** Before (owner, 2026-11-06 / 11-07, `docs/ZOHO_IMPORT_PHASE_PLAN.md`,
`docs/BILL_FIELDS_PHASE_PLAN.md`): a PlantOps bill is a statement of account, never a tax invoice; Zoho stays for GST
invoices, through the CSV of "GST invoices to make". **Why it changes:** the CSV round trip is double work (download,
import into Zoho, type the INV number back) and two copies of each invoice to keep in step. PlantOps already works out
everything a GST bill needs (HSN, rate, CGST + SGST / IGST, customer GSTIN, place of supply, v0.42.0).

## 1. Decisions (owner, 2026-12-08)
| # | Decision | Why |
|---|---|---|
| G1 | **Invoice number series is configurable, and goes up by 1 automatically**: prefix, next number, digits, optional year in the number (e.g. `INV-001901` or `INV-26-27/0001`). | The owner wants to choose; continuing Zoho's series (next after the last INV) keeps one series for customers and the CA. GST allows any series that is consecutive and unique within the financial year, ≤ 16 characters. |
| G2 | **A bill saved with the GST tick gets its invoice number on save** (dated the bill date); no separate step. | One step; no list of invoices waiting to be made. The bill's money is already fixed on save (append-only), so the number can be given at once. |
| G3 | **The CA files GST; PlantOps exports GSTR-1** for each month (B2B, B2C summary, HSN summary, documents issued, credit notes). | Once Zoho stops making invoices it can no longer give GSTR-1 data. |
| G4 | **No e-invoicing (IRN / QR) now**: turnover is under ₹5 crore. | E-invoicing is required only above ₹5 crore; it can be added later through a GSP if turnover grows. |
| G5 | **The invoice template can be chosen** (owner, 2026-12-08): Classic, Brand or Compact; the owner sets the plant's default on Bill settings; any invoice can be printed in another. The owner sends a sample invoice to follow. | The owner wants to pick how the invoice looks. |

## 2. What gets built (proposed, mock-up screens 1–5)
1. **Rates → Bill settings → GST invoices** (owner): number series (G1) with a live "Next invoice" preview; the next
   number can only be raised, never lowered below one already used; **template** (G5): Classic (black and white, boxed,
   any printer), Brand (logo + brand colour band), Compact (A5, two per sheet); optional extras on every invoice: bank
   details, terms, signature image, UPI QR.
2. **Bill page**: the invoice number in its own box ("fixed, can't be edited"), **Print / PDF** in the chosen template,
   **Send on WhatsApp** (link to the PDF), copies Original / Duplicate / Triplicate.
3. **The printed tax invoice** carries every field the GST invoice rule (Rule 46) asks for: supplier name, address,
   GSTIN; invoice number and date; recipient name, address, GSTIN; place of supply with state code; HSN, description,
   quantity and unit, rate, taxable value, tax rate and amount per CGST / SGST / IGST; total in words; reverse charge
   (No); signature. B2C invoices without a GSTIN still get a number.
4. **Corrections**: in the same month and before the month is marked filed, owner / Accounts **cancel** the invoice (the
   number stays used and shows as cancelled); after that, a **credit note** `CN-0001` (amount or boxes returned, reason)
   lowers what the customer owes and goes into the next GSTR-1.
5. **Reports → GST → GSTR-1** (owner + Accounts download; owner marks a month filed): month totals, invoice range, checks
   (flagged GSTINs), **Download Excel** and **JSON for the GST offline tool**.
6. **Zoho:** "GST invoices to make" and Download for Zoho stay only for bills made before the switch date; after it the
   list is empty. Zoho GST invoice no. stays on old bills.

## 3. Database (needs the owner's approval: shown before any code)
Sales migration `0034_gst_invoices.sql` (proposed):
- `invoice_series` (prefix, next number, digits, year in number; append-only history, newest wins) and `bill_settings`
  columns `invoice_template`, `show_bank`, `show_upi_qr`, bank fields, terms text, signature file
- `bills.invoice_no` (unique per plant, set once inside the save under the plant's save lock, so two phones never get
  the same number), `bills.invoice_template` (optional per-bill choice)
- `credit_notes` + `credit_note_lines` (append-only, FORCE RLS), counted in the ledger like an adjustment
- `gst_filed_months` (month, who, when; append-only)
Platform: none expected (plant address and GSTIN are already in Business details). SSO token unchanged.

## 4. Open points for the owner (my recommendation first)
1. **Switch date and first number:** from the next working day after you OK the plan; first number = Zoho's last INV
   number this year + 1 (please send it). Zoho stops making invoices that day.
2. **Templates: decided (owner, 2026-12-08): Classic, Brand and Compact.** The owner will send a sample invoice on a
   separate page; the templates follow it before GI1/GI2 are built.
3. **Credit notes in the first release?** Recommended yes: once a month is filed there is no other legal way to correct.
4. **Bank details / UPI QR / signature on the invoice:** which ones, and the bank details to print.
5. **Who may make a GST bill:** unchanged (owner, Order desk, Accounts) — recommended.

## 5. Phases (each tested and released on its own)
- **GI1:** migration, number series settings, number on save, Classic template, Print / PDF, cancel rules.
- **GI2:** Brand (and Compact) templates, bank / UPI QR / signature, Send on WhatsApp.
- **GI3:** credit notes.
- **GI4:** GSTR-1 export + "Mark month filed".
