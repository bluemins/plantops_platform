-- GST tax invoices made in PlantOps instead of Zoho (owner, 2026-12-08; docs/GST_INVOICE_PHASE_PLAN.md, mock-up
-- https://claude.ai/artifact/MnUdE7ZG9DRSadFwFw8sKo; plan and this migration approved 2026-12-08). Phase GI1.
-- A bill saved with the GST tick gets the next number of the plant's invoice series (G1, G2) and prints as a tax invoice
-- in one of two formats (G5: Standard = the owner's Zoho INV-001850, Detailed = the Tally-style sample), each with its
-- own settings (owner 2026-12-08: "configurable template wise"), and the owner's uploaded signature image.
-- Nothing is ever updated or deleted except the plant's default format / invoice name on bill_settings (column UPDATE).
-- Older code ignores every new table and column. Credit notes come in GI3 with their own migration.

-- 1. The number series: one row per change, the newest row of a kind is in force. next_no is where it continues;
--    the server never gives a number at or below one already used in the same series (prefix + year shape).
create table order_capture.invoice_series (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  kind            text not null check (kind in ('invoice', 'credit_note')),
  prefix          text not null check (length(prefix) <= 10 and prefix ~ '^[A-Za-z0-9/-]*$'),
  next_no         int not null check (next_no between 1 and 99999999),
  digits          int not null check (digits between 1 and 8),
  year_in_number  boolean not null default false,
  created_by      uuid not null,
  created_by_name text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at      timestamptz not null default now(),
  unique (tenant_id, id)
);
create index invoice_series_newest on order_capture.invoice_series (tenant_id, kind, created_at desc);

-- 2. Each format's settings: one row per change per format, the newest row of a format is in force.
create table order_capture.invoice_format_settings (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  format           text not null check (format in ('standard', 'detailed')),
  show_bank        boolean not null default false,
  bank_holder      text check (bank_holder is null or length(bank_holder) between 1 and 100),
  bank_name        text check (bank_name is null or length(bank_name) between 1 and 100),
  bank_account     text check (bank_account is null or length(bank_account) between 1 and 40),
  bank_branch_ifsc text check (bank_branch_ifsc is null or length(bank_branch_ifsc) between 1 and 120),
  declaration      text check (declaration is null or length(declaration) between 1 and 500),
  jurisdiction     text check (jurisdiction is null or length(jurisdiction) between 1 and 60),
  show_signature   boolean not null default true,
  footer           text check (footer is null or length(footer) between 1 and 300),
  created_by       uuid not null,
  created_by_name  text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at       timestamptz not null default now()
);
create index invoice_format_settings_newest on order_capture.invoice_format_settings (tenant_id, format, created_at desc);

-- 3. The signature image (owner uploads; the newest is used). The file is in Sales' own storage under a random key.
create table order_capture.invoice_signatures (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  storage_key     text not null unique,
  content_type    text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes      int not null check (size_bytes between 1 and 1048576),                  -- 1 MB
  sha256          text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_by      uuid not null,
  created_by_name text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at      timestamptz not null default now()
);
create index invoice_signatures_newest on order_capture.invoice_signatures (tenant_id, created_at desc);

-- 4. Months the CA has filed (GSTR-1): an invoice of a filed month can't be cancelled (a credit note instead).
--    Marked from GI4; never unmarked.
create table order_capture.gst_filed_months (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  month           text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  created_by      uuid not null,
  created_by_name text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at      timestamptz not null default now(),
  unique (tenant_id, month)
);

-- 5. Bills: the invoice number, given in the same insert as the bill and never changed (no UPDATE grant).
alter table order_capture.bills
  add column invoice_no text check (invoice_no is null or length(invoice_no) between 1 and 16),
  add column invoice_series_id uuid,
  add column invoice_seq int check (invoice_seq is null or invoice_seq between 1 and 99999999),
  add column invoice_fy text check (invoice_fy is null or invoice_fy ~ '^\d{4}-\d{2}$'),
  add constraint bills_invoice_only_gst check (invoice_no is null or needs_gst),
  add constraint bills_invoice_together check ((invoice_no is null) = (invoice_series_id is null)
                                               and (invoice_no is null) = (invoice_seq is null)
                                               and (invoice_no is null) = (invoice_fy is null)),
  add constraint bills_invoice_series foreign key (tenant_id, invoice_series_id) references order_capture.invoice_series (tenant_id, id);
create unique index bills_invoice_no on order_capture.bills (tenant_id, invoice_no) where invoice_no is not null;
create index bills_invoice_seq on order_capture.bills (tenant_id, invoice_series_id, invoice_fy, invoice_seq) where invoice_no is not null;

-- 6. Bill settings: the plant's default format and the business name printed on invoices (blank = the plant's name).
alter table order_capture.bill_settings
  add column invoice_format text not null default 'standard' check (invoice_format in ('standard', 'detailed')),
  add column invoice_name text check (invoice_name is null or length(invoice_name) between 1 and 120);

-- 7. Row-level security on every new table.
alter table order_capture.invoice_series enable row level security;
alter table order_capture.invoice_series force row level security;
create policy tenant_isolation on order_capture.invoice_series
  using (tenant_id = current_setting('app.tenant_id')::uuid) with check (tenant_id = current_setting('app.tenant_id')::uuid);
alter table order_capture.invoice_format_settings enable row level security;
alter table order_capture.invoice_format_settings force row level security;
create policy tenant_isolation on order_capture.invoice_format_settings
  using (tenant_id = current_setting('app.tenant_id')::uuid) with check (tenant_id = current_setting('app.tenant_id')::uuid);
alter table order_capture.invoice_signatures enable row level security;
alter table order_capture.invoice_signatures force row level security;
create policy tenant_isolation on order_capture.invoice_signatures
  using (tenant_id = current_setting('app.tenant_id')::uuid) with check (tenant_id = current_setting('app.tenant_id')::uuid);
alter table order_capture.gst_filed_months enable row level security;
alter table order_capture.gst_filed_months force row level security;
create policy tenant_isolation on order_capture.gst_filed_months
  using (tenant_id = current_setting('app.tenant_id')::uuid) with check (tenant_id = current_setting('app.tenant_id')::uuid);

-- 8. Grants: SELECT + INSERT only on the new tables; two columns of bill_settings may change.
grant select, insert on order_capture.invoice_series, order_capture.invoice_format_settings,
  order_capture.invoice_signatures, order_capture.gst_filed_months to order_app;
grant update (invoice_format, invoice_name) on order_capture.bill_settings to order_app;
