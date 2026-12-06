-- Machine log (owner, 2026-12-06; docs/MACHINE_LOG_PHASE_PLAN.md): the date on which each filter's media / cartridge
-- was changed and the inkjet printer got new make-up solution, with optional photos. The plant's own list of things
-- (owner sets it, with an optional "change every N days"), entries by the owner or a store keeper.
--
-- * New tables only: no existing table is altered.
-- * tenant_id with ENABLE + FORCE row-level security and the usual tenant_isolation policy on every table.
-- * Nothing is deleted: stock_app has no DELETE. An item is switched off ('off'); a wrong entry is cancelled with a
--   reason in machine_log_cancels (once per entry) and stays visible, crossed out.
-- * A log entry never changes stock (the evening count still does that).
-- * Owner-only setup and cancelling, and who may add photos, are checked by the app (src/server/machines.ts).

create table floor_stock.machine_items (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  name            text not null check (char_length(btrim(name)) between 1 and 80),
  -- "change every N days": blank = no reminder
  remind_days     integer check (remind_days between 1 and 3650),
  sort_order      integer not null default 0,
  status          text not null default 'active' check (status in ('active', 'off')),
  created_by      uuid not null,
  created_by_name text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index machine_items_name_once on floor_stock.machine_items (tenant_id, lower(btrim(name)));

create table floor_stock.machine_log (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  item_id         uuid not null,
  -- the plant date the change was done (today or up to 365 days back, checked by the app)
  done_on         date not null,
  note            text check (note is null or char_length(note) between 1 and 300),
  created_by      uuid not null,
  created_by_name text not null,
  created_at      timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, item_id) references floor_stock.machine_items (tenant_id, id)
);
create index machine_log_item on floor_stock.machine_log (tenant_id, item_id, done_on desc);

create table floor_stock.machine_log_cancels (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  entry_id   uuid not null,
  reason     text not null check (char_length(btrim(reason)) between 3 and 300),
  by_user    uuid not null,
  by_name    text not null,
  at         timestamptz not null default now(),
  unique (tenant_id, entry_id),
  foreign key (tenant_id, entry_id) references floor_stock.machine_log (tenant_id, id)
);

create table floor_stock.machine_log_files (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  entry_id        uuid not null,
  storage_key     text not null unique,
  content_type    text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes      integer not null check (size_bytes > 0),
  sha256          text not null,
  created_by      uuid not null,
  created_by_name text not null,
  created_at      timestamptz not null default now(),
  foreign key (tenant_id, entry_id) references floor_stock.machine_log (tenant_id, id)
);
create index machine_log_files_entry on floor_stock.machine_log_files (tenant_id, entry_id);

do $$
declare t text;
begin
  foreach t in array array['machine_items', 'machine_log', 'machine_log_cancels', 'machine_log_files'] loop
    execute format('alter table floor_stock.%I enable row level security', t);
    execute format('alter table floor_stock.%I force row level security', t);
    execute format($p$create policy tenant_isolation on floor_stock.%I
      using (tenant_id = current_setting('app.tenant_id')::uuid)
      with check (tenant_id = current_setting('app.tenant_id')::uuid)$p$, t);
  end loop;
end $$;

-- ---------- permissions for stock_app (never DELETE) ----------
grant select, insert on floor_stock.machine_items, floor_stock.machine_log, floor_stock.machine_log_cancels, floor_stock.machine_log_files to stock_app;
grant update (name, remind_days, sort_order, status, updated_at) on floor_stock.machine_items to stock_app;

-- The daily job's "due" reminder looks at plants that have an item with a reminder: plant ids only, like
-- counting_tenants(); the job then works inside each plant with row-level security as usual.
create function floor_stock.machine_tenants() returns setof uuid
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select distinct tenant_id from floor_stock.machine_items where status = 'active' and remind_days is not null
$$;
revoke all on function floor_stock.machine_tenants() from public;
grant execute on function floor_stock.machine_tenants() to stock_app;
