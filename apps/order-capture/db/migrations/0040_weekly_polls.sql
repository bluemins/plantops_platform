-- Bluemins Connect: weekly polls that open by themselves (owner, 2026-12-19; docs/CONNECT_POLLS.md). The question list is in
-- code (src/lib/poll-bank.ts); the database keeps only the owner's choices and which polls came from the list.
--   1. poll_auto_changes: switched on / off, a question skipped / used again. Append-only, the newest row counts.
--   2. polls.bank_key / bank_week: the list's question and the Monday it was opened for. One per plant per week, so the
--      job can run any number of times. Both empty for the owner's own polls (every existing row).
-- No existing row or grant changes. Backward-compatible: older code ignores the table and the columns.

create table order_capture.poll_auto_changes (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  kind             text not null check (kind in ('on', 'off', 'skip', 'use')),
  bank_key         text check (bank_key is null or bank_key ~ '^[a-z0-9_]{2,40}$'),
  changed_by       uuid not null,
  changed_by_name  text not null check (length(trim(changed_by_name)) between 1 and 100),
  seq              bigint generated always as identity,                  -- the order of the changes
  created_at       timestamptz not null default now(),
  unique (tenant_id, id),
  check ((kind in ('skip', 'use')) = (bank_key is not null))
);
create index poll_auto_changes_by_plant on order_capture.poll_auto_changes (tenant_id, seq);

alter table order_capture.polls add column bank_key text check (bank_key is null or bank_key ~ '^[a-z0-9_]{2,40}$');
alter table order_capture.polls add column bank_week date check (bank_week is null or extract(isodow from bank_week) = 1);
alter table order_capture.polls add constraint polls_bank_both check ((bank_key is null) = (bank_week is null));
create unique index polls_one_bank_poll_a_week on order_capture.polls (tenant_id, bank_week) where bank_week is not null;

alter table order_capture.poll_auto_changes enable row level security;
alter table order_capture.poll_auto_changes force row level security;
create policy tenant_isolation on order_capture.poll_auto_changes
  using (tenant_id = current_setting('app.tenant_id')::uuid) with check (tenant_id = current_setting('app.tenant_id')::uuid);
grant select, insert on order_capture.poll_auto_changes to order_app;
