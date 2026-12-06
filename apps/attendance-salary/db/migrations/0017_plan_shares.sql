-- Month plan shared with chosen people (v0.103.0, owner 2026-12-06: "make it public, but only with specific people";
-- docs/MONTH_PLAN_PHASE_PLAN.md section 5b). The owner ticks "Can see Month plan" on Staff → person; a ticked person
-- sees the plan from today on, view only, without notes (MP9-MP12). Owners and Supervisors see it anyway.
--
-- Append-only: each tick or untick is a new row; the newest row for a person is the answer (shared = true / false). No
-- row = not shared. attendance_app may SELECT and INSERT only. user ids are plain references to the platform.
create table attendance_salary.plan_shares (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  user_id         uuid not null,
  user_name       text not null check (length(trim(user_name)) between 1 and 100),
  shared          boolean not null,
  created_by      uuid not null,
  created_by_name text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at      timestamptz not null default now(),
  unique (tenant_id, id)
);
create index plan_shares_newest_idx on attendance_salary.plan_shares (tenant_id, user_id, created_at desc);

alter table attendance_salary.plan_shares enable row level security;
alter table attendance_salary.plan_shares force row level security;
create policy tenant_isolation on attendance_salary.plan_shares
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

grant select, insert on attendance_salary.plan_shares to attendance_app;
