# Attendance: Month plan (staff planner) — phase plan

Asked by the owner 2026-12-05: "a monthly planner for staff, just to view who is present or absent on which days of a
month", for **next month / future months**, for the **Supervisor or owner**. Staff already tell the Supervisor which
days they plan to take leave; the Supervisor writes it on the plan. Owner after the mock-up: "helpful for both past
and future".

Mock-up (approved in principle 2026-12-05): https://claude.ai/artifact/6dNMnGChREw6RCWfzXPmt8
(PC month grid, phone one week at a time + the box sheet, "plan vs what happened").

## 0. Status / handover

- 2026-12-05: idea, mock-up, decisions MP1–MP8 (section 2), migration `0015` approved ("ok to table change, all as
  recommended"). **Built** the same day as v0.99.0 (v0.98.0 is Sales' "Edit bill details", in progress at the same
  time): migration, `src/lib/plan.ts` (rules), `src/server/plan.ts`, `/plan` page (PC month grid + phone week view +
  sheet), "Copy weekly offs", Settings "minimum on duty", Recent changes lines, tests `test/plan.test.ts`.
  **Live 2026-12-05** (`2ea586c`, migration `0015` applied first); owner checked it on screen: "checked. all good". Done.
- 2026-12-06: owner asked to share the plan with chosen people (section 5b, MP9–MP12). **Built** as v0.103.0: "Can see
  Month plan" tick on Staff → person, view only from today, no notes; migration `0017` (already applied on the shared copy
  by the v0.102.0 migrate run). Next: deploy, then the owner ticks someone and checks their phone.

## 1. What it is

A new **Month plan** tab in Attendance: one row per employee (Plant staff), one box per day of the month.

- **Days ahead (today and later):** the plan. Each box is Working (empty), Weekly off (W), Leave (L) or Holiday (H),
  with an optional note ("Told on 3 Dec: sister's wedding"). An "On duty" row counts who is working each day and turns
  amber below the plant's minimum.
- **Days gone by:** what happened, from the marks that already exist (IN / OUT, the owner's day marks ON / OFF, the
  person's holiday list): P present, A absent, ½ / short, OFF, holiday. Where a plan existed it is compared:
  **absent, not planned** (red border) and **came on an off day** (blue border), with a count at the top.
- A month with no plan still shows its past days, so the page is also a plain month register of who came when.
- Phone: one week at a time (7 boxes fit), arrows for the other weeks; tapping a box opens a sheet (4 choices, note,
  Save) that warns at once when the day drops below the minimum. PC: the whole month, names fixed while scrolling.

## 2. Decisions (owner, 2026-12-05) with the reason

| # | Decision | Why |
|---|---|---|
| MP1 | **The plan never changes salary.** Salary keeps coming from real IN / OUT marks, day marks and the paid-leave rules. | The plan is only for arranging people; a planned leave someone then didn't take (or an unplanned absence) must not change pay by mistake. Owner took the recommendation, and added: "The view is only for planning purpose." So the plan never writes attendance, day marks, leave or salary; it is only read on this page. |
| MP2 | **Only owner + Supervisor see the plan.** Staff do not see it, not even their own. | Owner's choice (I had recommended "own plan, read-only" so staff can check their leave was written down). Effect: staff confirm their leave with the Supervisor by asking, not in the app; nothing about the plan appears on a worker's calendar or tile. |
| MP3 | **Minimum on duty is set by the owner in Settings** (start 7; empty = no amber warning). | Each plant needs a different number; the owner can change it or switch it off. Owner took the recommendation. |
| MP4 | **Weekly offs are filled by hand each month** (no "set once per person" pattern). | Owner's choice (I had recommended set-once). Effect: each month starts empty (all Working); the Supervisor marks every off day. To make that quick: MP5. |
| MP5 | **"Copy weekly offs from last month"** button: the weekdays someone had a Weekly off last month become Weekly off this month, on days today or later that are still Working. Leaves and holidays are never copied. | Recommended, owner "all as recommended". Leaves and holidays are dates, not patterns, so copying them would be wrong; a leave already planned is kept. |
| MP6 | **Past days stay on the page** as a view: who came, compared with the plan (absent, not planned / came on a day off). A month with no plan compares nothing. | Owner: "helpful for both past and future"; recommended, "all as recommended". Comparing only when the month has a plan, otherwise every absence would look "not planned". |
| MP7 | **Only today and later can be changed.** | Recommended: an old plan edited afterwards would hide that someone was absent without telling. |
| MP8 | **Plan this month + the next 2; no notifications.** | Recommended: far enough to note leave told in advance; the plan is something owner and Supervisor look at, an alert per box would be noise. |

## 3. Who can do what (Attendance access table)

| Action | Owner | Supervisor | Office staff | Plant staff | Support |
|---|---|---|---|---|---|
| `plan_view` (Month plan tab, past + future) | ✓ | ✓ | – | – | read |
| `plan_edit` (change a box, note, copy last month) | ✓ | ✓ | – | – | – |
| Minimum on duty (Settings) | ✓ | – | – | – | read |

Office staff and Plant staff get "not found" (like salary pages). The Supervisor sees **everyone's** days here
(today they see only the Today board and the Office staff's days): this widens the Supervisor's view to who came and who
was absent, **never times beyond present / absent, never money**.

## 4. Database change (needs the owner's OK before code)

Attendance migration `0015_month_plan.sql`:

- New table `attendance_salary.plan_days`: `tenant_id`, `id`, `user_id`, `day` (date), `kind`
  (`working` / `weekly_off` / `leave` / `holiday`), `note` (≤ 120 characters, optional), `entered_by`, `entered_at`.
  **Append-only** like the rest of Attendance: a change is a new row; the newest row for a person and day is the plan
  (`working` = cleared). So every change keeps who / when, and Recent changes can list them.
  `tenant_id` + FORCE RLS; `attendance_app` SELECT + INSERT only; index on (tenant_id, day, user_id, entered_at).
- `plant_settings.min_on_duty smallint` (null = no warning, 1–200), with an UPDATE grant on that one column (same
  pattern as `not_marked_hour`, 0006).
- No existing data changes; platform and SSO token unchanged.

## 5. Build steps (one release, v0.99.0)

1. Migration + `src/server/plan.ts` (read a month: plan + what happened; save a box; copy last month) + access rows.
2. PC page `/plan?m=2027-01` (owner nav "Month plan"), phone week view + sheet, Settings field.
3. Past days: reuse the existing pairing / day rules (`src/lib/sessions.ts`, `src/lib/salary.ts` day status) so P / A /
   ½ / short here always match the calendar and salary.
4. Recent changes lines (`plan.day`, `plan.copy`, `setup.min_on_duty`); support view read-only and logged.
5. Tests: role access (Office / Plant staff refused, Supervisor allowed, support read-only), tenant isolation, append-only
   refusals, newest-row-wins, copy last month by weekday, on-duty count + minimum, plan vs actual flags, salary unchanged
   by a plan.

**Notifications (N5+):** none proposed. The plan is something owner and Supervisor look at; an alert per box change
would be noise. (Open point 6.3.)

## 5b. Sharing the plan with chosen people (asked 2026-12-06; built v0.103.0)

Owner 2026-12-06: "make it public, but only with specific people". This changes MP2 (owner + Supervisor only).

| # | Decision | Why |
|---|---|---|
| MP9 | **A "Can see Month plan" tick per person on Staff → person** (owner only), next to the Field staff tick; untick any time; every change in Recent changes. The Month plan page shows "Shared with: …" with a link to Staff. Only people who already open Attendance (Plant staff, Office staff) can be ticked; owners and Supervisors already see it. | Owner picked "owner ticks people" over "everyone in Attendance" (not specific) and a new platform role (platform migration + Manage users change for one page), then asked for it "like enabling field staff": the owner already knows that tick. Keeping it inside Attendance needs no platform or SSO change. Mock-up: https://claude.ai/artifact/2K2gB5Lv3DxAt8nQv6BHWv |
| MP9b | **Nobody is ticked at the start**, and the "Shared with: …" line on the Month plan page is **owner only**: ticked people (and Supervisors) never see who else it is shared with. | Owner 2026-12-06: "Anmol should not see this (if need, I will tick for him)": who has the plan stays the owner's business. |
| MP10 | **View only.** Chosen people never change a box, a note or "Copy weekly offs". | Owner took the recommendation: weekly offs and leave stay decided by the owner and Supervisor. |
| MP11 | **Plan ahead only:** today and later (W / L / H, On duty count). No past days (present / absent), no "Absent, not planned" box, no month before the current one. | Owner took the recommendation: past days are each person's attendance record, which only owner + Supervisor see. |
| MP12 | Chosen people see W / L / H **without the note** (owner 2026-12-06: "no notes") ("Told on 3 Dec: sister's wedding"). | A leave note is often personal; the box letter is enough to plan around. |

Access: new action `plan_shared_view`; `plan_view` / `plan_edit` unchanged. A person not ticked still gets "not found".
**Database (approved 2026-12-06, "table ok"):** Attendance migration `0017_plan_shares.sql`: new table `plan_shares` (`tenant_id`, `id`,
`user_id`, `shared` true / false, `entered_by`, `entered_at`), append-only, newest row per person wins; FORCE RLS,
`attendance_app` SELECT + INSERT only. Platform and SSO token unchanged.

## 6. Open points

All settled 2026-12-05 (MP5–MP8). Made while building: today's box shows the plan (today's attendance is on the Today
board) and is never flagged; a day off planned and taken shows the plan's W / L / H; people listed are today's active
Plant staff (someone who left drops off the grid, their history stays on Staff).
