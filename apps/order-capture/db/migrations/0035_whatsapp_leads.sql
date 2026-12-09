-- WhatsApp leads in Sales (owner, 2026-12-09; docs/WHATSAPP_LEADS_PHASE_PLAN.md). A chat the bot could not turn into an
-- order (new number, customer switched off, size not offered, over 200 boxes, Sales unreachable, ordering off) is sent
-- here as a lead; staff make the order, note a call or mark it not interested. Whether it became an order is worked out
-- when the page opens (an order for that phone within 7 days, or the order made from it), never stored.
-- Two new tables, append-only (SELECT + INSERT for order_app, nothing is ever changed or deleted). No existing table
-- changes. Backward-compatible: older code ignores them.

-- 1. One row per lead the bot sends. The bot's own id (its Sheet order id) is unique per plant, so a retry is the same lead.
create table order_capture.whatsapp_leads (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  ref_no      integer not null check (ref_no > 0),            -- shown as L-0001
  key_id      uuid not null,                                   -- the ORDER_BOT_KEYS entry that sent it
  lead_key    text not null check (lead_key ~ '^[A-Za-z0-9_-]{6,64}$'),
  phone       text not null check (phone ~ '^[6-9][0-9]{9}$'),
  name        text check (name is null or char_length(name) between 1 and 100),
  address     text check (address is null or char_length(address) between 1 and 200),
  -- what they asked for: [{ "code": "PV_BM_1", "label": "1L Box (12 pcs)", "quantity": 4 }], never a rate or amount
  lines       jsonb not null check (jsonb_typeof(lines) = 'array'),
  reason      text not null check (reason in ('new_number', 'switched_off', 'product_not_offered', 'over_limit', 'sales_unreachable', 'ordering_off', 'other')),
  chatted_at  timestamptz not null,                            -- when the customer said yes on WhatsApp
  created_at  timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, ref_no),
  unique (tenant_id, lead_key)
);
create index whatsapp_leads_by_time on order_capture.whatsapp_leads (tenant_id, chatted_at);
create index whatsapp_leads_by_phone on order_capture.whatsapp_leads (tenant_id, phone);

-- 2. What staff did with a lead: a note ("called, no answer"), the order made from it, not interested (with a reason),
--    or opened again. The newest not-interested / reopen decides; an order made from it always wins.
create table order_capture.lead_events (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  lead_id     uuid not null,
  kind        text not null check (kind in ('note', 'order', 'not_interested', 'reopen')),
  order_id    uuid,
  reason      text check (reason is null or reason in ('price', 'area', 'wrong_number', 'elsewhere', 'other')),
  text        text check (text is null or char_length(text) between 1 and 300),
  by_user     uuid not null,
  by_name     text not null,
  created_at  timestamptz not null default now(),
  check ((kind = 'order') = (order_id is not null)),
  check ((kind = 'not_interested') = (reason is not null)),
  check (kind <> 'note' or text is not null),
  check (reason is distinct from 'other' or text is not null),
  foreign key (tenant_id, lead_id) references order_capture.whatsapp_leads (tenant_id, id),
  foreign key (tenant_id, order_id) references order_capture.orders (tenant_id, id)
);
create index lead_events_by_lead on order_capture.lead_events (tenant_id, lead_id, created_at);

-- 3. Row-level security, like every other table.
alter table order_capture.whatsapp_leads enable row level security;
alter table order_capture.whatsapp_leads force row level security;
create policy tenant_isolation on order_capture.whatsapp_leads
  using (tenant_id = current_setting('app.tenant_id')::uuid) with check (tenant_id = current_setting('app.tenant_id')::uuid);
alter table order_capture.lead_events enable row level security;
alter table order_capture.lead_events force row level security;
create policy tenant_isolation on order_capture.lead_events
  using (tenant_id = current_setting('app.tenant_id')::uuid) with check (tenant_id = current_setting('app.tenant_id')::uuid);

-- 4. Grants: read + add only (no UPDATE, no DELETE).
grant select, insert on order_capture.whatsapp_leads, order_capture.lead_events to order_app;
