# Floor Stock: Machine log — phase plan

Status: **plan proposed 2026-12-06, waiting for the owner's OK** (mock-up and the open choices in section 3).

## 1. What the owner asked (2026-12-06)

Track the date on which each of these was changed / used:

1. Sand filter: media changed
2. Charcoal filter: media changed
3. 220 filter (I): changed
4. 210 filter (I): changed
5. 210 filter (II): changed
6. Inkjet printer: new make-up solution used (the batch-code printer needs ink and make-up solution regularly)

Later, not now: ink refills, and the packaging machine's wear and tear (parts / breakdowns).

## 2. Decisions so far (with why)

| # | Decision | Why |
|---|---|---|
| D1 | **In Floor Stock**, not Lab Records and not a new Preventive Management module (owner, 2026-12-06). | The filters and the inkjet make-up are already Floor Stock consumables and the store keeper is at the machines every day. No new Railway service, no extra cost. Preventive Management (Phase 6) can later read this log through Floor Stock's API instead of starting from zero. |
| D2 | **Version 1 = the six things above only**; packaging machine and ink later (owner). | Start small with what is changed regularly; wear-and-tear logging is a different kind of record (breakdowns, parts) and fits Preventive Management. |
| D3 | The list is **the plant's own** (owner adds / renames / switches off), pre-filled with the six. Proposed. | "No customer-specific code": another plant has other filters. |
| D4 | A log entry does **not** change stock. Proposed. | The evening count already moves stock; two ways of moving stock would count a cartridge twice. |
| D5 | Entries are **never edited or deleted**; a wrong one is cancelled with a reason and stays visible, crossed out. Proposed. | Same rule as counts: a maintenance record the owner can trust (and show an inspector). |

## 3. Open choices for the owner (recommendation first)

1. **Who can log?** Owner + Store keeper (recommended). Stock viewers don't see it in version 1.
2. **Date:** today or up to 7 days back (recommended), so a change done yesterday can still be entered.
3. **Reminder:** the owner sets "change every N days" per item (blank = no reminder); the home card turns amber when
   it is due and a **bell** goes to owners once on the day it becomes due (recommended). No phone push.
4. **Alert when someone logs a change:** bell only to owners (recommended), not a phone push.
5. **Note and photo:** optional note yes; **no photo in version 1** (recommended): Floor Stock stores no files today,
   photos would need a storage volume and backups.

## 4. Screens (mock-up https://claude.ai/artifact/1GtrfAKGhHaaFtwjMiuUxk, 2026-12-06)

- **Floor Stock home → "Machine log" card:** each item, last changed date, "N days ago", amber "Due" when past its N
  days; button **+ Log a change**.
- **Log a change** (sheet): pick the item (big buttons), date (Today / Yesterday / pick), optional note, Save.
- **Item history** (`/machines/<id>`): every change, newest first, who and when entered, the gap in days between
  changes; Cancel (owner, with a reason).
- **Owner setup** (Sections & items → Machine log): add / rename / re-order / switch off items, "change every N days".
- Recent changes and the owner CSV include the log; support view reads it (logged as usual).

## 5. Database (to show the owner before building)

Floor Stock migration `0006_machine_log.sql` (new tables only, existing ones untouched):
- `machine_items` (tenant, name, remind_days, active, sort): FORCE RLS; `stock_app` SELECT + INSERT, UPDATE on
  name / remind_days / active / sort only.
- `machine_log` (tenant, item, done_on date, note ≤ 300, entered by, entered at): SELECT + INSERT only.
- `machine_log_cancels` (tenant, entry, reason, by, at; one per entry): SELECT + INSERT only.
No DELETE anywhere. Platform: two `NOTIFICATION_KINDS` (logged, due). SSO token unchanged.

## 6. Build steps (after the owner's OK)

1. Migration + server rules + tests (role access, tenant isolation, append-only, cancel once, date range).
2. Screens per the approved mock-up.
3. Notifications (logged, due in the daily job) + outbox, tests.
4. NOTES.md, CLAUDE.md status note, release, deploy (migration first).
