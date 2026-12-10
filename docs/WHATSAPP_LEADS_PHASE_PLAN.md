# WhatsApp leads in Sales: plan

Asked by the owner 2026-12-09: "show the Sheet data in the app itself, so that we can track the lead to order convert".
Mock-up (3 phone screens, sample data): https://claude.ai/artifact/GYB1fP9daJL3a4QzEiwHaz

## 0. Status

| Date | Step | State |
|---|---|---|
| 2026-12-09 | Bot 3.5.4: no more "Address: undefined" (a Sheet customer without a name or address is asked for it) | live 2026-12-09 inside 3.6.0 |
| 2026-12-09 | Plan + mock-up | **answered by the owner** (section 3): L5 = start from today, no Sheet import; the rest as recommended; migration approved |
| 2026-12-09 | WL1 Sales v0.106.0: migration `0035_whatsapp_leads.sql`, bot endpoint, Leads tab, lead page, Make order pre-fill, conversion, bell | **live 2026-12-09** (`f676152`, migration applied) |
| 2026-12-09 | WL2 bot 3.6.0: copies each Sheet lead to Sales with its reason | built, 110 bot tests pass, tagged `3.6.0` (`64108fa`); **live 2026-12-09** (with 3.5.4) |
| 2026-12-09 | First real lead L-0001 (Manas, Bijepur, switched off) arrived 09:50 with its bell to 6 people; owner's two test orders from it cancelled, so it is back to Waiting | checked on the live copy |
| 2026-12-09 | WL4 Sales v0.106.1: waiting leads shown in Sales → Customers, tag "Lead · no order yet" (decision L8; owner "build it now", the question's preview served as the mock-up) | built, not deployed |
| — | WL3 (old Sheet import) | **dropped** by the owner (L5); Reports line later if wanted |
| 2026-12-09 | Unfinished chats (section 4): owner asked "a person just sends Hi and stops: is it a lead, where is it tracked?"; plan + mock-up | **Owner approved U1–U8** (U8 = listed under Customers → Never ordered, not made customers), U9 WhatsApp name = yes; **migration `0036` approved, mock-up screen 3 approved** (2026-12-09). **Build in the next session (owner):** WU1 Sales v0.107.0 (migration `0036`: reason `unfinished`, `stage`, `profile_name`; endpoint; Unfinished chats chip + page; Customers → Never ordered replacing the v0.106.1 chip) then WU2 bot 3.7.0 (ProfileName, open-chats list, 5-min sweep, `abandoned` in Sessions_Log, `BOT_UNFINISHED`). Deploy: migration, Sales, bot. GST credit notes → `0037` |
| 2026-12-10 | WU1 Sales v0.107.0 (migration `0036`, bot endpoint, Unfinished chats chip / card / page, Customers → Never ordered) + WU2 bot 3.7.0 (ProfileName, open-chats list, 5-min sweep, `abandoned`, `BOT_UNFINISHED`) | **built** (owner 2026-12-10 "just go and build it"); Sales 16 lead tests, bot 126 tests pass; **live 2026-12-10** (Sales `0a93c7e`, migration `0036` applied; bot `4747115`). Made while building: the bell reuses `order_capture.lead` at bell level (no platform deploy); a STOP / "a person" mid-chat ends it; a reminder's "Order again" that reaches the basket counts as an ordering chat |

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

- **Sales migration** `0035_whatsapp_leads.sql` (approved by the owner 2026-12-09; GST credit notes move to `0036`): `whatsapp_leads` (plant,
  L-number, the bot's lead id `ORD-…` unique per plant, phone, name, address, the boxes, reason, time) and
  `lead_events` (note / order / not interested / reopened, with who and when). FORCE RLS, `order_app` SELECT + INSERT
  only, nothing deleted (like `call_events`).
- **Bot API:** `POST /api/bot/v1/leads` with the existing bot key; same lead id again = the same lead; checks the phone,
  lengths and the size codes. Audit row `bot.lead`.
- **Bot 3.6.0:** after writing the Sheet row, sends the lead to Sales in the background (the reply never waits); if
  Sales can't be reached it tries once more, then gives up: the Sheet row stays the record (built simpler than first
  planned: no Redis queue). The reason is worked out by asking Sales about the phone again (new number / switched off /
  size not offered / ordering off / Sales unreachable).
- **Old Sheet leads (optional):** the owner downloads the Sheet's Orders tab as CSV and imports it once (owner only;
  rows marked `lead`, same id = skipped). That gives conversion numbers from 13 Sep.

### Phases

1. **WL1, Sales:** migration, bot endpoint, Leads tab, lead page, Make order pre-fill, conversion, bell. Tests: bot key,
   plant isolation, same id twice, role access, conversion within 7 days / after 7 days / cancelled order.
2. **WL2, bot 3.6.0:** send leads to Sales with retry; reason codes. Tests in the bot repo.
3. **WL3:** old Sheet import + a "WhatsApp leads" line in Reports (by month, by reason, by place).

## 3. Decisions for the owner (my recommendation first)

**Answered 2026-12-09:** L1–L4, L6, L7 as recommended; L5 no import (start from today); migration approved ("go ahead
and build it").

| # | Question | Recommended | Why |
|---|---|---|---|
| L1 | Where do leads live? | A **Leads** tab in Sales next to Calls | Same people work calls and leads; no new service or cost |
| L2 | Who sees and works leads? | **Owner, Order desk, Marketing staff** (support reads) | Order desk turns them into orders; Marketing staff follow up new shops. Plant staff / viewers: no (phones of people who aren't customers) |
| L3 | When does a lead count as "became order"? | An order for that phone **within 7 days** (Make order or typed by hand) | Staff often call back and type the order themselves; 7 days covers a call-back without counting the next month's normal order |
| L4 | Bell for each new lead? | **Yes, phone + bell**, owners + people ticked for Sales alerts | A lead goes cold in hours; today nobody is told |
| L5 | Import the old Sheet leads? | **Yes, once** (CSV from the Sheet) | Gives the conversion rate since 13 Sep straight away |
|    | **Owner (2026-12-09): No.** "Start from today, no need to import older data." | | Effect: the conversion numbers start empty and grow from the deploy day |
| L6 | Keep writing leads to the Sheet? | **Yes for now**; stop after a month of Sales leads working | A safety net while it is new |
| L7 | Switched-off customer: show "Switch on and make order"? | **Yes, owner only** | Switching a customer on is an owner choice today |
| L8 | (owner, 2026-12-09, after the first live lead) A lead that hasn't ordered: in the customer list? | **Show it in Sales → Customers with a "Lead · no order yet" tag and a "Leads" chip, without making it a customer**; Make order makes the customer | A real customer would let the bot take that number's next chat as a direct order (bot orders only for switched-on customers), and test chats / wrong numbers would fill the list, customer counts and reports. Shown-not-added gives the owner the same view with none of that |
|    | **Owner (2026-12-09): as recommended.** ("if they do not order, they should also go to the customer list with a label: lead, not order yet") | | WL4 below; mock-up first |

## 4. Unfinished chats (plan, 2026-12-09)

Asked by the owner 2026-12-09: "a person just sends Hi and stops responding: what's the timeout, is it still a lead, where
are we tracking it?" Mock-up (3 phone screens, sample data; screen 3 = Customers → Never ordered): https://claude.ai/artifact/XW4m4E29pubMsjb2pQYuLa

### What happens today

- The bot keeps each chat in Redis for **30 minutes after the last message** (`SESSION_TTL_SECONDS` in the bot's
  `src/store.js`). Then the chat is gone; a new message starts again from the greeting.
- A chat becomes a **lead** only when the customer has said YES to the summary and the order went to the Sheet (section
  1's reasons). A chat that stops before YES, at any step, never reaches PlantOps.
- The only trace is in the bot's Sheet: `Message_Logs` (every message) and `Sessions_Log` (one row per step; an unfinished
  chat's last row stays `in_progress`, because nothing is written when Redis drops it). Build plan Insights A1 (drop-off
  funnel) would read it; not built.

### The design (mock-up screens 1–2)

- **What counts as an unfinished chat:** a chat that started ordering (Hi, MENU or a product button) and had no message
  for 30 minutes, without ending in an order, a lead, CANCEL, STOP or "talk to a person" (those already end the chat or
  already alert staff). Reminder buttons, the "agree to reminders" question and the rating question are not ordering and
  are left out.
- **Sales → Leads gets a chip "Unfinished chats N"**, beside Waiting / Became order / Not interested / All. Each card:
  the name and place if the customer is known (or typed them), the phone, **how far they got** (Said hi only / Picked
  products / Giving name and address / At the summary, didn't say YES), what was in the basket so far (boxes, never
  money), when they stopped. Buttons as for leads: **Make order**, Call, WhatsApp, **Not interested** (same reasons);
  notes and History on its page.
- **Came back by itself:** if the same phone becomes a lead or an order within 7 days, the card shows "Came back: O-0301"
  and leaves the Unfinished list (worked out when the page opens, never stored; the leads' own rule L3).
- **Kept apart from leads:** the "became orders" % on top counts real leads only; the Unfinished chip has its own line
  ("12 unfinished chats this month, 3 came back").
- **Bot side:** on every saved ordering step the bot also notes the phone and the time in Redis (a sorted list of open
  chats + a copy of the step and basket, kept 3 h). A chat that ends normally is taken off that list. Every 5 minutes,
  inside the bot itself (no new Railway service, no cron-job.org job), it takes the chats quiet for 30 minutes off the
  list (one instance only, so never twice), writes `abandoned` in `Sessions_Log` (so the Sheet funnel is complete too)
  and sends the chat to Sales through the existing `POST /api/bot/v1/leads`, reason `unfinished`, with the step reached.
  Sales unreachable: one retry, then the Sheet row is the record (like leads). A bot restart loses nothing: the list is
  in Redis.

### How it is built

- **Sales migration** `0036_unfinished_chats.sql` (**approved by the owner 2026-12-09**; GST credit notes move to `0037`):
  `whatsapp_leads.reason` also allows `unfinished`; new column `stage` (`hi` / `products` / `details` / `summary`), required
  for `unfinished` and empty for every other reason. No new table: notes, Not interested, Make order and History work as
  for leads. Also `profile_name` (the WhatsApp account name, U9; ≤ 100 characters, may be empty) for every lead and chat.
  Still SELECT + INSERT only; existing rows unchanged.
- **Sales:** the bot endpoint accepts `reason: "unfinished"` + `stage` (lines may be empty); chip, card and page; summary
  numbers exclude unfinished; **Sales → Customers "Never ordered"** (U8, mock-up screen 3).
- **Bot 3.7.0:** keeps Twilio's `ProfileName` with the chat and sends it with every lead and unfinished chat; the open-chats list, the 5-minute sweep, `abandoned` in `Sessions_Log`, the send. `BOT_UNFINISHED=off`
  switches the sending off without a deploy.
- **Tests:** Sales: unfinished accepted with a stage and refused without, kept out of the conversion %, came back by an
  order / a lead within 7 days, role access, plant isolation. Bot: a quiet chat sent once, a finished / cancelled /
  handed-off chat never, two quiet chats of one phone in one day sent once, restart in the middle.

### Decisions for the owner (my recommendation first)

**Answered 2026-12-09:** U1–U7 as recommended; U8 changed by the owner (below); U9 yes.

| # | Question | Recommended | Why |
|---|---|---|---|
| U1 | How long quiet before it counts as unfinished? | **30 minutes** (the bot's chat time today) | Same moment the bot forgets the chat; a later message starts fresh anyway |
| U2 | Which chats? | **Every ordering chat, also "Hi" only** | "Hi" then silence is often someone who meant to order; tagging the step lets staff skip the weak ones |
| U3 | Same phone several times a day? | **One card per phone per day** (the first unfinished chat; later ones that day are only in the Sheet) | Someone who says Hi three times should be one call, not three cards |
| U4 | Where? | **Leads tab, own chip "Unfinished chats"**, not in the conversion % | Same people, same buttons; keeps the lead numbers honest |
| U5 | Notification? | **Bell only, and only when they got past "Hi"** (picked products or further); "Hi" only = no bell, just the count | A product picked is real interest; a bell for every Hi would be noise and get muted |
| U6 | Who sees them? | **Same as leads: owner, Order desk, Marketing staff** (support reads) | Same work; phones of people who aren't customers stay with these roles (L2) |
| U7 | Known customer who stopped half-way? | **Included**, card shows "Customer: name, place" | A regular who stops at the summary is the easiest order to save |
| U8 | Show them on Sales → Customers like waiting leads (L8)? | **No** | Many "Hi" chats are wrong numbers or curiosity; the Leads tab is enough |
|    | **Owner (2026-12-09): "the details of these customers I do not wish to lose; they go into Customers (who never ordered yet)".** Asked how: **listed, not made customers** (as recommended on the follow-up). | | Sales → Customers gets a **"Never ordered"** filter (replaces v0.106.1's "WhatsApp leads, no order yet"): every phone that sent a lead or an unfinished chat and has no order, kept for good, whatever its state (waiting, not interested, old); "Wrong number / test" ones only under Show switched-off. One row per phone: name (typed, else WhatsApp name, else "New number"), place, last contact, furthest step, boxes, 📞 / Make order. Not real customers until the first order (Make order makes the customer), because a real customer lets the bot take the next chat straight in as an order and test chats would fill counts and reports |
| U9 | (owner, 2026-12-09) Keep the WhatsApp profile name? | **Yes** | **Owner: yes.** A "Hi"-only chat then has a name; the typed name still comes first. Kept for leads too |
