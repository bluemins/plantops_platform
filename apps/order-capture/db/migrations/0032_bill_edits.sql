-- Edit bill details, with a reason (owner, 2026-12-05; mock-up https://claude.ai/artifact/3Yq81xhj5dQktDMYyhumAQ).
-- Owners and Accounts may change a saved bill's DETAILS: salesperson, vehicle, reference no., terms / due date, notes,
-- private note. Never its money (lines, discounts, GST, total): to change that, the bill is cancelled and made again.
-- Every change keeps its old value: one append-only row per edit in bill_edits (who, when, why, field: from → to).
-- Older code ignores the new table and the new grants.

-- 1. order_app may change only these columns on a bill (money columns stay without UPDATE)
grant update (salesperson, salesperson_id, vehicle, reference_no, terms, due_date, notes, private_note)
  on order_capture.bills to order_app;

-- 2. the history: one row per bill per save; a "many bills at once" save shares a batch_id
create table order_capture.bill_edits (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  bill_id         uuid not null,
  batch_id        uuid,
  -- { "salesperson": { "from": null, "to": "bindu" }, "terms": { "from": "receipt", "to": "net15" }, … }
  changes         jsonb not null check (jsonb_typeof(changes) = 'object' and changes <> '{}'::jsonb),
  reason          text not null check (length(trim(reason)) between 3 and 300),
  created_by      uuid not null,
  created_by_name text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at      timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, bill_id) references order_capture.bills (tenant_id, id)
);
create index bill_edits_bill on order_capture.bill_edits (tenant_id, bill_id, created_at);

alter table order_capture.bill_edits enable row level security;
alter table order_capture.bill_edits force row level security;
create policy tenant_isolation on order_capture.bill_edits
  using (tenant_id = current_setting('app.tenant_id')::uuid)
  with check (tenant_id = current_setting('app.tenant_id')::uuid);

grant select, insert on order_capture.bill_edits to order_app;
