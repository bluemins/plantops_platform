# 20 L tile: 20 L dues kept apart from the boxes

Asked by the owner 2026-12-19: "Dues of 20L which I have imported to PlantOps is confusing for me. I do not want that to mix up
with other products." Mock-up (approved): https://claude.ai/artifact/N5692HV8Ww8LWf6SxgV3mJ.
**Status:** built 2026-12-19 as v0.116.0; **live the same day** (`fe7ff9d`, migration `0041` applied first). Next: the owner opens 20 L → Buys both and checks those payments.

## What was confusing
The 20 L dues (`OB20-…` opening dues, `J20-…` month dues) were stored as bills, so Sales added them to Bills, Accounts desk,
Receivables and each customer's balance. Cash → 20 L counted box bills as 20 L dues. Receive payment paid the oldest of
either kind, so 20 L money could clear a box bill and the other way round.

## Decisions (owner, 2026-12-19) and why
| # | Decision | Why |
|---|---|---|
| 1 | **Its own launcher tile**, not a tab in Sales | Owner: "I need a separate tile altogether". A tab would still read as part of Sales |
| 2 | The tile opens pages **inside the Sales app** (`/jar`), with its own header and menu | A new app would be a new Railway service (cost), and the customers are the same people |
| 3 | **Sales = boxes only** everywhere: bills, payments, dues, customer list, Accounts desk, Receivables, Day report | One number must mean one thing. Business Overview shows Boxes and 20 L as two lines, never added |
| 4 | **About 10 customers buy both: one customer, two accounts** | Two customer records would break "one customer per phone" (orders, the bot, Connect) |
| 5 | A payment is for boxes **or** 20 L, never both; paid for both = two amounts; an advance stays in its account | Otherwise one account's money silently pays the other, which was the confusion |
| 6 | For a customer who buys both, staff **must pick** 20 L or Boxes on a collection and when posting; nobody else is asked | Guessing is what went wrong; asking everyone would slow the daily work |
| 7 | **Buys both** page: both dues and past payments; only the owner moves a payment, with a reason | Old payments were typed before the split; some may sit on the wrong account |
| 8 | Month update: customers who buy both stay **"left for you"** for the first month | See one real month first (on the TODO list) |
| 9 | 20 L-only customers leave the Sales customer list; **New order still finds them** | They aren't box customers until they order boxes; an order must never be blocked |
| 10 | Owner + Accounts work; Marketing staff see dues only (no total, no receiving); support reads | Same people as the Accounts desk |
| 11 | **No bills in 20 L** (owner: "in 20L we do not make bill"): "Opening due", "Nov 2026 dues"; no Make bill, no Bills page | The bills are made in the other 20 L app |
| 12 | Bluemins Connect shows box dues only | The app is for box customers; nothing new goes to it |
| 13 | **Later:** import the other app's consumption report | Owner: may happen; on the TODO list, needs a sample file |

## How it works
- **Which account:** a due is 20 L when `bills.source` is `opening` or `jar_month`; everything else (Zoho opening balances too)
  is boxes. Money: `payments.account` (`sales` / `jar`). Rules: `accountShare` (`src/lib/ledger.ts`), the same in SQL in
  `src/server/jar-sql.ts`. Server of the tile: `src/server/jar-account.ts`.
- **Migration `0041_jar_account.sql`:** `payments.account` (default `sales`; the app may update only this column, for a move),
  `collection_lines.account` (what staff picked; empty = older line, asked when posted). Existing payments become `jar` only
  when certain: they paid only 20 L dues, or are unused money of a customer who never bought boxes. No amount changes.
- **An older payment that paid both** stays `sales`; what it paid on 20 L counts in the 20 L account. So the two accounts
  together are always exactly the old balance. The owner can move it whole to one account.
- **Month update** now uses 20 L money paid ahead: it lowers what PlantOps thinks is owed before comparing, and pays the new
  month's dues. (Before, money paid ahead was ignored and the customer would have been asked for it again.) Undo gives it back.
- **Launcher:** `GET /api/launcher/jar` → summary view `jar` (counts only, never ₹). No 20 L customers = no tile.
- Old addresses `/cash/jar…` forward to `/jar…`; a link to a 20 L due's bill page opens the customer's 20 L account.

## Not covered
- **Promise to pay** (Accounts desk) is for box dues only.
- **Profit & Loss and the income charts never had 20 L income** (the imported dues were never sales); money received shows in
  cash flow.

## Follow-up (owner, 2026-12-19, v0.116.1): view only for everyone but the owner
**Decision:** "for 20L tile its readonly for everyone other than the owner". **Why:** the 20 L transactions are already kept in
the other 20 L app; staff typing them here too would make the two apps disagree.
- New right `jar_edit` (owner only), checked on the server: receive a 20 L payment, post or turn down a 20 L collection line,
  cancel a 20 L due or payment (also an older payment that paid boxes and 20 L), write off. Accounts and Marketing staff see
  what they saw before, without those buttons.
- **Kept (made while building):** Accounts still record cash collected from a 20 L customer on the day sheet, because the cash
  box must match. The line waits in Cash → To post with "20 L money: the owner posts this"; 20 L dues change only when the owner
  posts it.
