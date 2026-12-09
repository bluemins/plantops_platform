# WhatsApp leads in Sales: plan

Asked by the owner 2026-12-09: "show the Sheet data in the app itself, so that we can track the lead to order convert".
Mock-up (3 phone screens, sample data): https://claude.ai/artifact/GYB1fP9daJL3a4QzEiwHaz

## 0. Status

| Date | Step | State |
|---|---|---|
| 2026-12-09 | Bot 3.5.4: no more "Address: undefined" (a Sheet customer without a name or address is asked for it) | built, tagged `3.5.4` (`e767784`), **not live**: deploy on the owner's word |
| 2026-12-09 | Plan + mock-up | **waiting for the owner's answers to L1–L7** (section 3) |

## 1. Why (what happened on 2026-12-09)

The owner tested a WhatsApp order at 21:13 from 78488 65680. Sales answered the bot "switched off" (the customer Rocky,
Bijepur, was switched off on 16 Nov), so the bot did what it is built to do: the order became a **lead**, a row in the
bot's Google Sheet ("Our team will call you to confirm it"). Nobody in PlantOps sees those rows, and nobody can tell how
many leads became orders. The last real WhatsApp order in Sales is from 2 Nov.

A chat becomes a lead when:
- the phone is not a Sales customer (a new number),
- the customer is switched off,
- a size in the cart isn't offered on WhatsApp,
- more than 200 boxes of one size,
- Sales couldn't be reached,
- WhatsApp ordering is switched off (`BOT_ORDERS` / `ORDER_BOT_ORDERS`).

## 2. The design (mock-up screens 1–3)

- **Sales → Leads tab** (next to Calls), with a count of waiting leads. At the top: this month's leads, how many became
  orders (%), waiting, not interested, how quickly they usually order. Chips: Waiting / Became order / Not interested /
  All. Each card: name and place they typed, phone, what they asked for (boxes, never money), a tag saying why it became
  a lead, when, and buttons **Make order**, Call, **Not interested**. Leads over 1 day old show the time in red.
- **One lead:** the details, Call / WhatsApp, the reason in words (for a switched-off customer: which customer, when and
  by whom; owner gets "Switch customer on and make order"), **Not interested** with quick reasons (Price too high,
  Outside our area, Wrong number / test, Ordered elsewhere, Other + note), notes ("called, no answer") and History.
- **Make order** opens the normal New order screen filled in: the phone, the customer (or Name / Place from the chat for a
  new number), the boxes, and the note "WhatsApp lead L-0014. Deliver to: …". Every New order rule stays (one pending
  order per customer, brands, rates). Saving marks the lead **Became O-0301**.
- **Counted as converted by itself:** an order for the same phone (or one of the customer's extra phones) saved within 7
  days of the lead, even if typed by hand, also marks it "Became O-…". Worked out when the page opens, never stored.
- **Bell** `order_capture.lead`: "WhatsApp lead: Manish (Bijepur) wants 4 × 1L box" (no phone in the text).
- The bot **keeps writing the Sheet** as today; Sales gets a copy. Stopping the Sheet leads is a later decision.

### How it is built

- **Sales migration** (next free number, about `0036`; **schema change: needs the owner's OK**): `whatsapp_leads` (plant,
  L-number, the bot's lead id `ORD-…` unique per plant, phone, name, address, the boxes, reason, time) and
  `lead_events` (note / order / not interested / reopened, with who and when). FORCE RLS, `order_app` SELECT + INSERT
  only, nothing deleted (like `call_events`).
- **Bot API:** `POST /api/bot/v1/leads` with the existing bot key; same lead id again = the same lead; checks the phone,
  lengths and the size codes. Audit row `bot.lead`.
- **Bot 3.6.0:** after writing the Sheet row, sends the lead to Sales; if Sales can't be reached, it keeps it in Redis
  and tries again (by the same id). The bot already knows the reason, so it sends it.
- **Old Sheet leads (optional):** the owner downloads the Sheet's Orders tab as CSV and imports it once (owner only;
  rows marked `lead`, same id = skipped). That gives conversion numbers from 13 Sep.

### Phases

1. **WL1, Sales:** migration, bot endpoint, Leads tab, lead page, Make order pre-fill, conversion, bell. Tests: bot key,
   plant isolation, same id twice, role access, conversion within 7 days / after 7 days / cancelled order.
2. **WL2, bot 3.6.0:** send leads to Sales with retry; reason codes. Tests in the bot repo.
3. **WL3:** old Sheet import + a "WhatsApp leads" line in Reports (by month, by reason, by place).

## 3. Decisions for the owner (my recommendation first)

| # | Question | Recommended | Why |
|---|---|---|---|
| L1 | Where do leads live? | A **Leads** tab in Sales next to Calls | Same people work calls and leads; no new service or cost |
| L2 | Who sees and works leads? | **Owner, Order desk, Marketing staff** (support reads) | Order desk turns them into orders; Marketing staff follow up new shops. Plant staff / viewers: no (phones of people who aren't customers) |
| L3 | When does a lead count as "became order"? | An order for that phone **within 7 days** (Make order or typed by hand) | Staff often call back and type the order themselves; 7 days covers a call-back without counting the next month's normal order |
| L4 | Bell for each new lead? | **Yes, phone + bell**, owners + people ticked for Sales alerts | A lead goes cold in hours; today nobody is told |
| L5 | Import the old Sheet leads? | **Yes, once** (CSV from the Sheet) | Gives the conversion rate since 13 Sep straight away |
| L6 | Keep writing leads to the Sheet? | **Yes for now**; stop after a month of Sales leads working | A safety net while it is new |
| L7 | Switched-off customer: show "Switch on and make order"? | **Yes, owner only** | Switching a customer on is an owner choice today |
