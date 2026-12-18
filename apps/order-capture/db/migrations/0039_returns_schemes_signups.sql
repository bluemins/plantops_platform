-- Bluemins Connect 0.8 + 0.9 (owner, 2026-12-18; docs/CONNECT_VERSION_PLAN.md "0.8 + 0.9"; mock-up
-- https://claude.ai/artifact/TbCyDxMN2PwiW8GuoTLr6R).
--   0.8 a. Damaged-box return requests (Elite shops, from a delivery, with photos). Staff replace them free (one tap: added
--          as FREE boxes to the pending order, or to the next order by itself) or turn them down with a reason.
--   0.8 b. Schemes ("Bluemins 1L: 2 free on every 24 boxes, till 31 Jan"), set by the owner; on app orders of Standard and
--          new shops the free boxes are added by themselves (owner: automatically; Elite never).
--   0.9    New shops sign up in the app with a WhatsApp code and get the Standard app at once; a Sales customer is made
--          straight away; their first order waits for staff to tap "Accepted after call" (owner).
-- Every new table: tenant_id + FORCE RLS, order_app SELECT + INSERT only (schemes: UPDATE on the two "ended" columns
-- only). Nothing is ever deleted. Backward-compatible: older code ignores the new tables and columns.

-- ---------- 0.8 a: damaged-box returns ----------
create table order_capture.return_requests (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  ref_no        integer not null check (ref_no > 0),                 -- shown as R-0001
  customer_id   uuid not null,
  order_id      uuid not null,                                         -- the delivered order the boxes came with
  sku_id        uuid not null,
  product_name  text not null check (length(product_name) between 1 and 200),
  unit          text not null check (length(unit) between 1 and 40),
  boxes         integer not null check (boxes between 1 and 200),
  reason        text not null check (reason in ('leaking', 'broken', 'seal', 'dirty', 'other')),
  note          text check (note is null or char_length(note) between 1 and 200),
  session_id    uuid not null,                                         -- the app session that sent it
  created_at    timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, ref_no),
  unique (tenant_id, order_id, sku_id),                                -- one request per product per delivery
  foreign key (tenant_id, customer_id) references order_capture.customers (tenant_id, id),
  foreign key (tenant_id, order_id) references order_capture.orders (tenant_id, id)
);
create index return_requests_by_customer on order_capture.return_requests (tenant_id, customer_id, created_at);

-- the photos (Sales storage, like purchase bill copies); shrunk on the phone, 1 to 3
create table order_capture.return_request_files (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  request_id    uuid not null,
  storage_key   text not null unique,
  content_type  text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes    int not null check (size_bytes between 1 and 5242880),            -- 5 MB
  sha256        text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_at    timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, request_id) references order_capture.return_requests (tenant_id, id)
);
create index return_request_files_by_request on order_capture.return_request_files (tenant_id, request_id);

-- staff's decision, once: replace (how many boxes) or turn down (reason the shop sees)
create table order_capture.return_decisions (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  request_id    uuid not null,
  kind          text not null check (kind in ('replace', 'decline')),
  boxes         integer check (boxes is null or boxes between 1 and 200),
  reason        text check (reason is null or char_length(reason) between 3 and 200),
  by_user       uuid not null,
  by_name       text not null check (length(trim(by_name)) between 1 and 100),
  created_at    timestamptz not null default now(),
  unique (tenant_id, request_id),
  check ((kind = 'replace') = (boxes is not null)),
  check ((kind = 'decline') = (reason is not null)),
  foreign key (tenant_id, request_id) references order_capture.return_requests (tenant_id, id)
);

-- where an accepted replacement went: the order (and its version) that got the free boxes, once
create table order_capture.return_replacements (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  request_id    uuid not null,
  order_id      uuid not null,
  version       integer not null check (version > 0),
  created_at    timestamptz not null default now(),
  unique (tenant_id, request_id),
  foreign key (tenant_id, request_id) references order_capture.return_requests (tenant_id, id),
  foreign key (tenant_id, order_id) references order_capture.orders (tenant_id, id)
);

-- ---------- 0.8 b: schemes ----------
create table order_capture.schemes (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  sku_id          uuid not null,
  every_qty       integer not null check (every_qty between 1 and 200),   -- for every N paid boxes …
  free_qty        integer not null check (free_qty between 1 and 50),     -- … M free (one product, one order)
  starts_on       date not null,
  ends_on         date not null,
  -- who it is for (owner 2026-12-18: "will differ as per customer type"); a shop sees it only once its type is known
  customer_types  text[] not null check (cardinality(customer_types) between 1 and 7
                    and customer_types <@ array['hotel', 'restaurant', 'banquet', 'catering', 'shop', 'canteen', 'other']),
  created_by      uuid not null,
  created_by_name text not null check (length(trim(created_by_name)) between 1 and 100),
  created_at      timestamptz not null default now(),
  ended_at        timestamptz,                                             -- "End now" (the only change ever made)
  ended_by_name   text check (ended_by_name is null or length(trim(ended_by_name)) between 1 and 100),
  unique (tenant_id, id),
  check (ends_on >= starts_on),
  check ((ended_at is null) = (ended_by_name is null))
);
create index schemes_by_sku on order_capture.schemes (tenant_id, sku_id, starts_on);

-- ---------- 0.9: new shops from the app ----------
-- what the new shop told us at sign-up (the customer row holds name / phone / place as for any customer)
create table order_capture.app_signups (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  customer_id   uuid not null,
  created_at    timestamptz not null default now(),
  unique (tenant_id, customer_id),
  foreign key (tenant_id, customer_id) references order_capture.customers (tenant_id, id)
);
create index app_signups_by_time on order_capture.app_signups (tenant_id, created_at);

-- the shop's own profile from the app, every save kept (owner 2026-12-18: onboarding simplified, details in the Shop
-- profile). While a new shop's call is still to make, a save also fills the customer's name, place, type and landmark.
create table order_capture.app_profiles (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  customer_id   uuid not null,
  session_id    uuid not null,
  business_type text not null check (business_type in ('hotel', 'restaurant', 'banquet', 'catering', 'shop', 'canteen', 'other')),
  shop_name     text not null check (char_length(shop_name) between 2 and 60),
  contact_name  text not null check (char_length(contact_name) between 2 and 60),
  place         text not null check (char_length(place) between 2 and 60),
  landmark      text check (landmark is null or char_length(landmark) between 1 and 120),
  created_at    timestamptz not null default now(),
  foreign key (tenant_id, customer_id) references order_capture.customers (tenant_id, id)
);
create index app_profiles_by_customer on order_capture.app_profiles (tenant_id, customer_id, created_at);

-- staff's check after calling them, once: accepted (orders go ahead) or not a real shop (switched off)
create table order_capture.app_signup_checks (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  customer_id   uuid not null,
  kind          text not null check (kind in ('accepted', 'rejected')),
  reason        text check (reason is null or char_length(reason) between 3 and 200),
  by_user       uuid not null,
  by_name       text not null check (length(trim(by_name)) between 1 and 100),
  created_at    timestamptz not null default now(),
  unique (tenant_id, customer_id),
  check ((kind = 'rejected') = (reason is not null)),
  foreign key (tenant_id, customer_id) references order_capture.customers (tenant_id, id)
);

-- a sign-up code goes to a number that is not a customer yet: no customer on the code row, marked for_signup
alter table order_capture.app_login_codes alter column customer_id drop not null;
alter table order_capture.app_login_codes add column for_signup boolean not null default false;
alter table order_capture.app_login_codes add constraint app_login_codes_signup_check check ((customer_id is null) = for_signup);

-- the business types new shops pick (Retail shop = the existing 'shop')
alter table order_capture.customers drop constraint customers_customer_type_check;
alter table order_capture.customers add constraint customers_customer_type_check
  check (customer_type in ('shop', 'household', 'office', 'institution', 'individual', 'hotel', 'restaurant', 'banquet', 'catering', 'canteen', 'other'));

-- the push when a return request is decided, opening the Deliveries tab
alter table order_capture.app_push_outbox drop constraint app_push_outbox_kind_check;
alter table order_capture.app_push_outbox add constraint app_push_outbox_kind_check
  check (kind in ('order_received', 'order_delivered', 'new_poll', 'free_box', 'points_ending', 'payment_received', 'return_decided'));
alter table order_capture.app_push_outbox drop constraint app_push_outbox_tab_check;
alter table order_capture.app_push_outbox add constraint app_push_outbox_tab_check
  check (tab in ('home', 'points', 'polls', 'payments', 'deliveries'));

-- ---------- row-level security and grants ----------
do $$
declare t text;
begin
  foreach t in array array['return_requests', 'return_request_files', 'return_decisions', 'return_replacements', 'schemes', 'app_signups', 'app_profiles', 'app_signup_checks'] loop
    execute format('alter table order_capture.%I enable row level security', t);
    execute format('alter table order_capture.%I force row level security', t);
    execute format('create policy tenant_isolation on order_capture.%I using (tenant_id = current_setting(''app.tenant_id'')::uuid) with check (tenant_id = current_setting(''app.tenant_id'')::uuid)', t);
    execute format('grant select, insert on order_capture.%I to order_app', t);
  end loop;
end $$;
grant update (ended_at, ended_by_name) on order_capture.schemes to order_app;
