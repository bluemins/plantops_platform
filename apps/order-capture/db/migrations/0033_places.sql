-- G4 step 2: the plant's own place list (owner 2026-11-28 G4-a…d, mock-up https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G
-- screens 3-4, migration approved 2026-12-06). The customer forms suggest these names while typing and ask once before
-- a name not on the list ("Did you mean Barpali?" / "Add as a new place"). Customers keep their place as text (no link
-- column), so the bot, CSV, Drop, field day and every report work unchanged. One spelling per plant whatever the
-- capital letters. Owner, Order desk, Accounts and Marketing staff add (G4-c); only the owner switches a place off / on.
-- A place is never deleted or renamed: order_app has SELECT + INSERT and UPDATE on `active` only. Who switched it off /
-- on is in audit_log. No existing table, column or grant changes; older code ignores the table.
create table order_capture.places (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null,
  name           text not null check (length(name) between 2 and 200 and name = btrim(name)),
  active         boolean not null default true,
  added_by       uuid not null,
  added_by_name  text not null,
  created_at     timestamptz not null default now()
);
create unique index places_name on order_capture.places (tenant_id, lower(name));

alter table order_capture.places enable row level security;
alter table order_capture.places force row level security;
create policy tenant_isolation on order_capture.places
  using (tenant_id = current_setting('app.tenant_id')::uuid) with check (tenant_id = current_setting('app.tenant_id')::uuid);

grant select, insert on order_capture.places to order_app;
grant update (active) on order_capture.places to order_app;
