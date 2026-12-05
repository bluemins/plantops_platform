# Find a bill: full status from a bill or invoice number (Sales)

Asked by the owner 2026-12-05: "when I provide the bill number or invoice number, I wish to see the complete status of
the same". Mock-up: https://claude.ai/artifact/4qgz7dyLJTrqoZCBnShFFW, OK'd by the owner 2026-12-05 ("OK, build it").

**Status:** built 2026-12-05 as Sales v0.96.0 (notes: `apps/order-capture/NOTES.md`); **live 2026-12-05** (`c372b9e`).

## What exists today
- Sales → Bills search finds B-numbers, imported Zoho bill numbers, names and mobiles, but **not** the Zoho GST invoice
  no. (INV-…) typed on a bill (`listBills` in `apps/order-capture/src/server/ledger.ts`).
- Purchases → Purchase bills search finds PB-numbers and the vendor's invoice no. (`purchases.ts`), on a separate page.
- The bill page shows the order no., lines, payments and still due, but no single status line and no dated story.

## Decisions (owner, 2026-12-05)
1. **One "Find a bill" box covers sales and purchase bills** (B-, INV-, Zoho bill no., PB-, vendor's invoice no.).
   Why: staff then don't need to know which kind of bill a number belongs to, or which list to search.
2. **A status line + timeline at the top of the bill page** (sales: order entered → delivered + batch → bill made →
   sent to Zoho → GST INV no. → each payment → due date passed → paid / closed; cancelled and written off shown too;
   purchase: recorded → bill copy → each payment → due → paid). The rest of the bill page stays as it is.
   Why: the whole story from order to payment is on one screen, instead of reading payment lines and working it out.

## Agreed with the mock-up (owner, 2026-12-05)
- Box at the top of Accounts desk, Bills and Purchase bills; part of a number works; one match opens the bill, several
  show a short list.
- Who: owner and Accounts; PlantOps support reads. Order desk and others never (bills carry amounts; Order desk does
  not see the Bills section).
- Built only from what is already saved (bill / order / payment rows, `sent_to_zoho_*`, audit rows for the INV no.,
  promise to pay): **no migration**, platform and SSO token unchanged.

## Added the same day (owner, 2026-12-05)
3. **"Copy as WhatsApp message" at the bottom of each bill page**, with who did each step and the promise to pay.
   Why: the owner shares a bill's status with others. I recommended a version without staff names (safe to send to a
   customer too); the owner chose **staff only, with names**. Effect: don't forward the copied text to a customer as it
   is, since it names staff.
