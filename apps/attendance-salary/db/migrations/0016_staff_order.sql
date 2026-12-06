-- Staff order (v0.101.0, owner 2026-12-06: "the employees are sorted alphabetically, but I want it configurable"). The
-- owner arranges the plant's staff once (Staff → Arrange staff); every Attendance list (Today, Mark for someone, Staff,
-- Month plan, Salary, Claims, the CSVs) shows people in that order, for everyone who opens Attendance. People not in the
-- saved order (new staff) go at the end, A-Z.
--
-- Append-only: each arrangement is a new row holding the whole order; the newest row is the order. An empty list =
-- "Usual order (A-Z)". attendance_app may SELECT and INSERT only. user ids are plain references to the platform.
create table attendance_salary.staff_orders (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  user_ids        uuid[] not null check (cardinality(user_ids) <= 500),
  created_by      uuid not null,
  created_by_name text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at      timestamptz not null default now(),
  unique (tenant_id, id)
);
create index staff_orders_newest_idx on attendance_salary.staff_orders (tenant_id, created_at desc);

alter table attendance_salary.staff_orders enable row level security;
alter table attendance_salary.staff_orders force row level security;
create policy tenant_isolation on attendance_salary.staff_orders
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

grant select, insert on attendance_salary.staff_orders to attendance_app;
