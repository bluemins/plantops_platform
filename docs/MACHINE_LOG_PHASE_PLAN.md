# Floor Stock: Machine log — phase plan

Status: **built 2026-12-06 (v0.102.0), not deployed.** Owner approved the migration and the volume ("OK on this",
"build it", 2026-12-06). Notes: `apps/floor-stock/NOTES.md`.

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

## 3. Choices decided by the owner (2026-12-06)

| # | Decision | Why |
|---|---|---|
| D6 | **Owner + Store keeper** log changes; Stock viewers don't see it in version 1. | As recommended: the store keeper is at the machines; viewers only read counts. |
| D7 | **Date: today or up to 365 days back** (owner; I had proposed 7). | Owner's choice. Effect: past changes from memory / a notebook can be entered so "last changed" and the gaps are right from day one; the cost is that a wrong old date is easier to enter, so every entry shows who entered it and when, and the owner can cancel it. |
| D8 | **"Change every N days"** per item, set by the owner (blank = no reminder); the line turns amber when due and owners get **one bell** (no phone push) the day it becomes due. | As recommended: a reminder without being noisy. |
| D9 | **Bell to owners** when someone logs a change (not their own); no phone push. | As recommended. |
| D10 | **Photos in version 1** (owner; I had proposed none). Optional, up to 3 per entry, shrunk on the phone (≤ 1600 px JPEG), added when saving or later by whoever entered it (or the owner) within 24 h, never deleted. | Owner's choice: a photo proves the change (old cartridge, new media bag, make-up bottle). Effect: Floor Stock starts storing files, so it needs a Railway **volume** (small extra cost), the nightly file backup and a plan storage limit, like Complaint Box. |
| D11 | Real "change every" days: **the owner types them** on the setup screen; nothing hard-coded. | The mock-up's 80 / 90 / 30 were examples only. |

## 4. Screens (mock-up https://claude.ai/artifact/1GtrfAKGhHaaFtwjMiuUxk, 2026-12-06)

- **Floor Stock home → "Machine log" card:** each item, last changed date, "N days ago", amber "Due" when past its N
  days; button **+ Log a change**.
- **Log a change** (sheet): pick the item (big buttons), date (Today / Yesterday / pick), optional note, Save.
- **Item history** (`/machines/<id>`): every change, newest first, who and when entered, the gap in days between
  changes; Cancel (owner, with a reason).
- **Owner setup** (Sections & items → Machine log): add / rename / re-order / switch off items, "change every N days".
- Recent changes include the log; support view reads it (logged as usual). (A CSV of the log is left for later.)

## 5. Database (to show the owner before building)

Floor Stock migration `0006_machine_log.sql` (new tables only, existing ones untouched):
- `machine_items` (tenant, name, remind_days, active, sort): FORCE RLS; `stock_app` SELECT + INSERT, UPDATE on
  name / remind_days / active / sort only.
- `machine_log` (tenant, item, done_on date, note ≤ 300, entered by, entered at): SELECT + INSERT only.
- `machine_log_cancels` (tenant, entry, reason, by, at; one per entry): SELECT + INSERT only.
- `machine_log_files` (tenant, entry, storage key, type, size, sha256, added by, at; ≤ 3 per entry): SELECT + INSERT only.
No DELETE anywhere. Platform: two `NOTIFICATION_KINDS` (logged, due) and a plan limit "Floor Stock storage (MB)". SSO
token unchanged.

**Files (D10):** `packages/module-kit` storage in Floor Stock's own folder (`STOCK_STORAGE_DIR`, Railway volume at
`/data`) or bucket; type checked by content; nightly backup `POST /api/cron/backup` + `backup.yml` step (on with a
GitHub variable `STOCK_BACKUP_FILES`); support view logs photo views.

## 6. Build steps (after the owner's OK)

1. Migration + server rules + tests (role access, tenant isolation, append-only, cancel once, date range).
2. Screens per the approved mock-up.
3. Notifications (logged, due in the daily job) + outbox, tests.
4. NOTES.md, CLAUDE.md status note, release, deploy (migration first).
