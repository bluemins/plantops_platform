-- Month plan (v0.99.0; docs/MONTH_PLAN_PHASE_PLAN.md, approved by the owner 2026-12-05): the owner or a Supervisor plans
-- each employee's days ahead: Working, Weekly off, Leave (told in advance) or Holiday, with an optional note. ONLY FOR
-- PLANNING (owner: "The view is only for planning purpose"): nothing here changes attendance, day marks, leave or salary.
--
-- Append-only, like day_marks: every change is a new row and the newest row for a person and day is the plan
-- ('working' = back to the plain working day). attendance_app may SELECT and INSERT only. user ids are plain references
-- to the platform; names are copied.
create table attendance_salary.plan_days (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  user_id         uuid not null,
  user_name       text not null check (length(trim(user_name)) between 1 and 100),
  day             date not null,
  kind            text not null check (kind in ('working', 'weekly_off', 'leave', 'holiday')),
  note            text check (note is null or length(trim(note)) between 1 and 120),
  created_by      uuid not null,
  created_by_name text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at      timestamptz not null default now(),
  unique (tenant_id, id)
);
create index plan_days_day_user_idx on attendance_salary.plan_days (tenant_id, day, user_id, created_at);

alter table attendance_salary.plan_days enable row level security;
alter table attendance_salary.plan_days force row level security;
create policy tenant_isolation on attendance_salary.plan_days
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

grant select, insert on attendance_salary.plan_days to attendance_app;

-- The plan's "On duty" warning: fewer than this many people working on a day shows amber. null = no warning. Existing
-- plants start at 7 (owner: "start at 7"; empty switches it off). Like not_marked_hour (0006), one column UPDATE grant.
alter table attendance_salary.plant_settings
  add column min_on_duty smallint default 7 check (min_on_duty is null or min_on_duty between 1 and 200);
grant update (min_on_duty) on attendance_salary.plant_settings to attendance_app;
