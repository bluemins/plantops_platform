-- Books, steps F2 + F3 (docs/FINANCIALS_PHASE_PLAN.md section 3 "F2 + F3 in detail"; owner approved 2026-11-28).
--   F2 stock prices: a purchase item's link to a Floor Stock item already exists (purchase_items.stock_item_id, 0016);
--      stock_factor = "1 counted unit = N bought units" when Floor Stock's Contents can't tell (F2-b); stock_prices =
--      prices the owner types (an item never bought on a bill, F2-d) and the extra per box on finished goods (F2-e);
--      opening_stock = the owner's estimate per group on the books' start date (F2-h). Prices never go to Floor Stock.
--   F3 bank accounts: the plant's accounts (last 4 digits only), each balance the owner types from a statement (the
--      opening one on the day before the books start, then each month end; a correction = a new row with a reason, the
--      latest wins), statement copies, and which account an other / repeat expense was paid from (F3-c).
-- Owner only in the app (D3). Nothing deleted. Backward-compatible: new columns nullable, new tables ignored by older code.

-- 1. F2: how a purchase item's unit becomes a counted unit (null = worked out from Floor Stock's Contents)
alter table order_capture.purchase_items add column stock_factor numeric(14, 4) check (stock_factor is null or stock_factor > 0);
grant update (stock_factor) on order_capture.purchase_items to order_app;

-- 2. F2: typed prices per counted unit and the extra per box; the latest row on or before a date wins (amount null =
--    no typed price / no extra from that date)
create table order_capture.stock_prices (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  stock_item_id    uuid not null,                       -- a Floor Stock item (plain reference, no cross-schema key)
  stock_item_name  text not null check (length(trim(stock_item_name)) between 1 and 120),
  kind             text not null check (kind in ('typed', 'extra')),
  from_date        date not null check (from_date >= '2020-01-01'),
  amount           numeric(14, 4) check (amount is null or (amount >= 0 and amount <= 10000000)),
  note             text check (note is null or length(note) <= 300),
  created_by       uuid not null,
  created_by_name  text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at       timestamptz not null default now()
);
create index stock_prices_item on order_capture.stock_prices (tenant_id, stock_item_id, kind, from_date desc, created_at desc);

-- 3. F2: stock on the books' start date, an estimate per group (no Floor Stock count then); the latest row wins
create table order_capture.opening_stock (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  on_date          date not null,
  stock_group      text not null check (stock_group in ('raw_material', 'packing', 'consumables', 'finished', 'other')),
  value            numeric(14, 2) not null check (value >= 0 and value <= 1000000000),
  note             text check (note is null or length(note) <= 300),
  created_by       uuid not null,
  created_by_name  text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at       timestamptz not null default now()
);
create index opening_stock_latest on order_capture.opening_stock (tenant_id, on_date, stock_group, created_at desc);

-- 4. F3: bank accounts (only the last 4 digits of the number)
create table order_capture.bank_accounts (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  name             text not null check (length(trim(name)) between 1 and 60),
  last4            text check (last4 is null or last4 ~ '^[0-9]{4}$'),
  kind             text not null check (kind in ('current', 'savings', 'overdraft', 'cash_credit')),
  active           boolean not null default true,
  created_by       uuid not null,
  created_by_name  text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index bank_accounts_name on order_capture.bank_accounts (tenant_id, lower(trim(name)));

-- 5. F3: balances typed from a statement (negative = the account owes the bank: overdraft / cash credit); a correction is
--    a new row for the same day with a reason; the latest row per account and day wins
create table order_capture.bank_balances (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  account_id       uuid not null,
  on_date          date not null check (on_date >= '2020-01-01'),
  balance          numeric(16, 2) not null check (balance between -10000000000 and 10000000000),
  reason           text check (reason is null or length(trim(reason)) between 3 and 300),
  created_by       uuid not null,
  created_by_name  text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at       timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, account_id) references order_capture.bank_accounts (tenant_id, id)
);
create index bank_balances_day on order_capture.bank_balances (tenant_id, account_id, on_date, created_at desc);

-- 6. F3: a balance's statement copy (PDF or photos), like other_expense_files (0030)
create table order_capture.bank_balance_files (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  balance_id      uuid not null,
  storage_key     text not null unique,
  file_name       text check (file_name is null or length(file_name) between 1 and 200),
  content_type    text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes      int not null check (size_bytes between 1 and 10485760),
  sha256          text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_by      uuid not null,
  created_by_name text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at      timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, balance_id) references order_capture.bank_balances (tenant_id, id)
);
create index bank_balance_files_balance on order_capture.bank_balance_files (tenant_id, balance_id, created_at);

-- 7. F3-c: which bank account an other / repeat expense was paid from (older rows keep the typed name)
alter table order_capture.other_expenses add column bank_account_id uuid;
alter table order_capture.other_expenses add constraint other_expenses_bank_fk foreign key (tenant_id, bank_account_id) references order_capture.bank_accounts (tenant_id, id);
alter table order_capture.repeat_expenses add column bank_account_id uuid;
alter table order_capture.repeat_expenses add constraint repeat_expenses_bank_fk foreign key (tenant_id, bank_account_id) references order_capture.bank_accounts (tenant_id, id);
grant update (bank_account_id) on order_capture.repeat_expenses to order_app;

-- 8. Row-level security, like every other table
do $$
declare t text;
begin
  foreach t in array array['stock_prices', 'opening_stock', 'bank_accounts', 'bank_balances', 'bank_balance_files'] loop
    execute format('alter table order_capture.%I enable row level security', t);
    execute format('alter table order_capture.%I force row level security', t);
    execute format('create policy tenant_isolation on order_capture.%I using (tenant_id = current_setting(''app.tenant_id'')::uuid) with check (tenant_id = current_setting(''app.tenant_id'')::uuid)', t);
  end loop;
end $$;

-- 9. order_app: read + add; only the listed columns change
grant select, insert on order_capture.stock_prices, order_capture.opening_stock, order_capture.bank_accounts, order_capture.bank_balances, order_capture.bank_balance_files to order_app;
grant update (name, kind, active, updated_at) on order_capture.bank_accounts to order_app;
