# PlantOps — Bugs and issues

The one list of problems in what is already built: PlantOps apps, the WhatsApp bot, hosting and jobs. The owner keeps
it; Claude adds to it when asked ("add this to the bugs") or when something is found. New features and ideas go in
`docs/TODO.md`, not here. Full history of B-01 … B-17 (evidence, fixes, checks): `docs/STABILITY_PLAN.md` section 4.

**Priority:**
- **P1:** wrong data, data leak, money wrong, or an alert / order never arrives. Fix at once.
- **P2:** a feature broken or unreliable. Fix this week.
- **P3:** confusing, slow or cosmetic. A later patch.

**Status words:** open · investigating · fix built (version, not live) · waiting check (who) · closed (date) · accepted
(won't fix).

## Open

| ID | Pri | Where | Issue | Status / next step |
|---|---|---|---|---|
| B-01 | P1 | Timed jobs | Jobs started hours late on GitHub; moved to cron-job.org 2026-10-18 | **waiting check.** Claude: start times of the timed alerts are within 5 min of their hour over a week, then close |
| B-27 | P1 | Bluemins Connect 0.9.0 / Sales | 2026-12-19: no shop (Standard or Elite) can send an order from the app: "Invalid request". The app sends each line's boxes as `qty`, Sales only took `quantity`; each side's tests used its own word | **fix live 2026-12-19 (Sales v0.114.2, `1040e99`), not yet confirmed by a real order:** Sales takes both words, so 0.9.0 works too; a test now sends the app's exact order. App 0.9.1 (code 10) sends the right word and puts the order buttons first on Home. **Next:** upload 0.9.1, the owner sends one order from the phone before Publish |
| B-02 | P2 | Document Store | Email dropped; expiry alerts go by app only, so people must have phone notifications on | Code live (v0.25.1). **Owner:** everyone who must hear about expiries turns on phone notifications; one document expired since 31 Mar 2026 (renew or archive) |
| B-17 | P2 | Order Capture, Complaint Box, Attendance, Floor Stock | An alert that couldn't reach the platform waits until the module's next timed job (next morning for Order Capture / Complaint Box) | **Owner to answer:** hourly resend route called by cron-job.org (no new service, no schema) |
| B-09 | P2 | All | No uptime check | Error log live (v0.25.5). **Owner:** make the UptimeRobot account (once a day per address) |
| B-07 | P2 | Notifications | Too many alerts, most never read | **Owner:** switch Lab Records off for 001 (or set "no tests today" to Off); resolve the open complaints. A daily-summary option is in TODO |
| B-06 | P2 | All | Trials done on the real plant | Demo plant 999 exists. **Claude, when the owner says:** finish the demo trials (list in STABILITY_PLAN B-06) |
| B-22 | P2 | Job applications | Turnstile spam check not showing on the apply form although its keys were added (2026-10-17); only the trap field and send limits protect the public page | open. Owner: check the names are exactly `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET`, both filled, staged change deployed (not Restart); then re-check `/apply` |
| B-24 | P2 | Platform (iPhone) | Unverified: on an iPhone, opening a notification may ask for the login again (the Home Screen app keeps its own cookies; `docs/notifications.md` finding 4). iPhone push never tested | open: test with an iPhone (TODO "Owner checks") |
| B-11 | P3 | Job applications | Hourly send limit in memory; may count Railway's proxy address, not the phone | open: check, then fix |
| B-13 | P3 | Floor Stock | History pages stop at 120 counts / 60 days | open: later |
| B-14 | P3 | Lab Records | Form 3 "Record of Test Report" prints empty | open: ask a plant what it should show |
| B-21 | P3 | Twilio console | 2026-10-24: Twilio Debugger error **93101** "Error delivering event to webhook: 404 Not Found" at 17:50, 18:35 and 22:38 IST. Neither the bot nor Order Capture sets a callback, so a console setting (Event Streams webhook or the sender's status callback URL) points at an address that doesn't exist. Messages still deliver (22:38 test order worked) | open. Owner: click one 93101 entry in the Debugger, note the webhook URL; recommended fix: remove that webhook / status callback if nothing uses it |
| B-23 | P3 | Timed jobs | A GitHub "Daily jobs" run with a (!) icon next to #31 on 2026-10-17: cancelled duplicate or a failure? | open: Claude checks the run (GitHub is only a safety net since cron-job.org) |
| B-25 | P3 | Floor Stock | Store keepers can correct only today / yesterday; an older wrong count can't be fixed by anyone (one of the 5 "Decisions to confirm") | open: owner decides with the other four (`apps/floor-stock/NOTES.md`) |
| B-26 | P1 | Sales (Order Capture) | 2026-11-07: the owner's one-bill test of "GST invoices to make → Download for Zoho" → Zoho Books "Import invoices" (v0.42.0) has issues (not described yet). Columns follow plant 001's own Zoho invoice export; unverified: the Invoice Number column (B-number), other states' place-of-supply codes, IGST "Item Tax Type" | **fix built (v0.69.0, 2026-11-13):** cause = the BOM glued to "Invoice Date" (Zoho's Map Fields left the required field unmapped); also "Salesperson" name, Invoice Date = import day, salesperson from Bill settings (migration `0022`). Raised to P1 by the owner 2026-11-13. **Next: deploy, then owner downloads again and imports.** Earlier note: owner sends Zoho's import error / a screenshot of the mapping step; Claude fixes `zohoCsvRows` (`src/server/bill-make.ts`) |
| B-18 | P3 | Bot | "Redis error:" log lines are empty (the bot prints only the error text, which is blank for connection failures), so the cause can't be read | fixed in bot 3.5.0 (2026-10-25, not live yet): the line prints the error code |

## Closed / accepted

| ID | Where | Issue | Closed |
|---|---|---|---|
| B-19 | Bot (Railway) | Container stopped 20:11 IST on 2026-10-24 (`SIGTERM`), next start 21:59: were customers left without an answer? | 2026-10-24: Twilio Debugger shows no 11200 (webhook unreachable) in that window, so no customer message failed |
| B-20 | Bot (Railway) | `BOT_ORDERS=on` saved in Railway but never deployed: bot stayed in pilot mode 19:34–22:21 IST on 2026-10-24, other customers' orders went to the Sheet as leads | 2026-10-24: deployed (`605e3992`). Rule: after a variable change click Deploy / Redeploy, never Restart, and read the startup line |
| B-03 | Platform | People log in many times a day | 2026-11-13: fixed (owner) |
| B-04 | Attendance | Location check effectively off: plant 001's circle was 2,000 m (should be 300 m) | 2026-11-13: fixed (owner) |
| B-05 | Floor Stock | Count saved after midnight took the next day | v0.25.3 live; owner checked 16 / 17 Oct (2026-10-19) |
| B-08 | All | Tests not run automatically | 2026-10-19 (GitHub `ci.yml`) |
| B-10 | Floor Stock | Platform down during a save → wrong alert title | v0.25.4 live |
| B-15 | Order Capture | 2 thank-yous failed on 14 Oct (Twilio token, fixed) | closed |
| B-16 | Database | Feared running out of connections | closed (`max_connections` 500) |
| B-12 | Platform | Login rate limit in memory, resets on deploy | accepted for v1 |

## How to add one

Next free ID: **B-28**. Add a row under Open with the date in the issue text, where it happens, what goes wrong and
what is known so far. Claude sets the priority with a reason; the owner can change it.
