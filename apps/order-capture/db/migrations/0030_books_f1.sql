-- Books, step F1 (docs/FINANCIALS_PHASE_PLAN.md section 3 "F1 in detail"; owner approved 2026-11-28): the Profit & Loss
-- and the costs PlantOps didn't have (electricity, rent, phone, EMI paid from the bank).
--   * one list of cost groups (F1-a / F1-b) on purchase items and cash-book expense types; null = not sorted yet (the
--     starter guess lives in code, src/lib/pl-groups.ts)
--   * the books' start date (F1-h): a dated row, latest wins, never changed
--   * repeat expenses (F1-e): rent, internet, EMI ... confirmed once a month
--   * other expenses (F1-d): paid from the bank / UPI / card, never cash (the cash book holds cash); cancelled with a
--     reason, never changed or deleted; OE-0001 ... per plant
--   * other expense copies (F1-g): like purchase_bill_files (0026)
-- Owner only in the app (D3). Backward-compatible: new columns are nullable, older code ignores the new tables.

-- 1. Cost groups on what already exists
alter table order_capture.purchase_items add column pl_group text check (pl_group in ('raw_material', 'packing', 'consumables',
  'power', 'van_running', 'rent', 'repairs', 'transport', 'office', 'licences_testing', 'other', 'equipment', 'loan_emi'));
alter table order_capture.expense_categories add column pl_group text check (pl_group in ('raw_material', 'packing', 'consumables',
  'power', 'van_running', 'rent', 'repairs', 'transport', 'office', 'licences_testing', 'other', 'equipment', 'loan_emi'));
grant update (pl_group) on order_capture.purchase_items to order_app;
grant update (pl_group) on order_capture.expense_categories to order_app;

-- 2. The books' start date (plant 001: 1 Apr 2026, D1). The latest row is the one in force.
create table order_capture.books_settings (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  start_date       date not null check (start_date >= '2020-01-01'),
  created_by       uuid not null,
  created_by_name  text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at       timestamptz not null default now()
);
create index books_settings_latest on order_capture.books_settings (tenant_id, created_at desc);

-- 3. Repeat expenses: one entry a month, confirmed by the owner
create table order_capture.repeat_expenses (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  name             text not null check (length(trim(name)) between 1 and 60),
  pl_group         text not null check (pl_group in ('raw_material', 'packing', 'consumables', 'power', 'van_running', 'rent',
                     'repairs', 'transport', 'office', 'licences_testing', 'other', 'equipment', 'loan_emi')),
  amount           numeric(14, 2) not null check (amount > 0 and amount <= 10000000),
  paid_from        text not null check (paid_from in ('bank', 'upi', 'card', 'other')),
  paid_from_name   text check (paid_from_name is null or length(trim(paid_from_name)) between 1 and 60),
  paid_to          text check (paid_to is null or length(trim(paid_to)) between 1 and 100),
  day_of_month     int not null check (day_of_month between 1 and 28),
  active           boolean not null default true,
  created_by       uuid not null,
  created_by_name  text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (tenant_id, id)
);

-- 4. Other expenses: paid from the bank / UPI / card (never cash). OE-0001 ... per plant.
create table order_capture.other_expenses (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null,
  ref_no             int not null check (ref_no >= 1),
  spent_on           date not null check (spent_on >= '2020-01-01'),
  pl_group           text not null check (pl_group in ('raw_material', 'packing', 'consumables', 'power', 'van_running', 'rent',
                       'repairs', 'transport', 'office', 'licences_testing', 'other', 'equipment', 'loan_emi')),
  amount             numeric(14, 2) not null check (amount > 0 and amount <= 10000000),
  paid_from          text not null check (paid_from in ('bank', 'upi', 'card', 'other')),
  paid_from_name     text check (paid_from_name is null or length(trim(paid_from_name)) between 1 and 60),
  paid_to            text check (paid_to is null or length(trim(paid_to)) between 1 and 100),
  note               text check (note is null or length(note) <= 300),
  repeat_id          uuid,
  repeat_month       date check (repeat_month is null or extract(day from repeat_month) = 1),
  created_by         uuid not null,
  created_by_name    text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at         timestamptz not null default now(),
  cancelled_at       timestamptz,
  cancelled_by       uuid,
  cancelled_by_name  text,
  cancel_reason      text check (cancel_reason is null or length(trim(cancel_reason)) between 3 and 300),
  check ((repeat_id is null) = (repeat_month is null)),
  check ((cancelled_at is null) = (cancelled_by is null) and (cancelled_by is null) = (cancelled_by_name is null)
         and (cancelled_at is null) = (cancel_reason is null)),
  unique (tenant_id, ref_no),
  unique (tenant_id, id),
  foreign key (tenant_id, repeat_id) references order_capture.repeat_expenses (tenant_id, id)
);
create index other_expenses_day on order_capture.other_expenses (tenant_id, spent_on);
-- a repeat is confirmed once a month (a cancelled one can be confirmed again)
create unique index other_expenses_repeat_once on order_capture.other_expenses (tenant_id, repeat_id, repeat_month)
  where repeat_id is not null and cancelled_at is null;

-- 5. An other expense's bill copy (PDF or photos), like purchase bill copies (0026); never changed or deleted
create table order_capture.other_expense_files (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  expense_id      uuid not null,
  storage_key     text not null unique,
  file_name       text check (file_name is null or length(file_name) between 1 and 200),
  content_type    text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes      int not null check (size_bytes between 1 and 10485760),
  sha256          text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_by      uuid not null,
  created_by_name text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at      timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, expense_id) references order_capture.other_expenses (tenant_id, id)
);
create index other_expense_files_expense on order_capture.other_expense_files (tenant_id, expense_id, created_at);

-- 6. Row-level security, like every other table
do $$
declare t text;
begin
  foreach t in array array['books_settings', 'repeat_expenses', 'other_expenses', 'other_expense_files'] loop
    execute format('alter table order_capture.%I enable row level security', t);
    execute format('alter table order_capture.%I force row level security', t);
    execute format('create policy tenant_isolation on order_capture.%I using (tenant_id = current_setting(''app.tenant_id'')::uuid) with check (tenant_id = current_setting(''app.tenant_id'')::uuid)', t);
  end loop;
end $$;

-- 7. order_app: read + add; only the listed columns change
grant select, insert on order_capture.books_settings, order_capture.repeat_expenses, order_capture.other_expenses, order_capture.other_expense_files to order_app;
grant update (name, pl_group, amount, paid_from, paid_from_name, paid_to, day_of_month, active, updated_at) on order_capture.repeat_expenses to order_app;
grant update (cancelled_at, cancelled_by, cancelled_by_name, cancel_reason) on order_capture.other_expenses to order_app;
