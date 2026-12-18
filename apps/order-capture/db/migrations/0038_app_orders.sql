-- Bluemins Connect 0.7: orders from the customer app (owner, 2026-12-18; docs/CONNECT_VERSION_PLAN.md "Owner's new
-- list"; mock-up https://claude.ai/artifact/WEtFYpwkNzgmF3s8tz7hUF, "mock-up ok, all three as recommended").
-- A shop orders in the app (Order again / New order) and asks for a delivery day + morning / afternoon / any time.
--   1. orders.from_app: the order was sent from the app (tag "Connect" on staff screens). Existing rows = false.
--   2. orders.wanted_date + wanted_half: the day and part of the day the shop asked for; both empty for staff and
--      WhatsApp orders, both set for app orders.
-- Written once when the order is saved, never changed: no new UPDATE grant (order_app's INSERT covers new columns).
-- Backward-compatible: older code ignores the columns and its inserts get false / null.

alter table order_capture.orders add column from_app boolean not null default false;
alter table order_capture.orders add column wanted_date date;
alter table order_capture.orders add column wanted_half text check (wanted_half in ('morning', 'afternoon', 'any'));
alter table order_capture.orders add constraint orders_wanted_both
  check ((wanted_date is null) = (wanted_half is null));
alter table order_capture.orders add constraint orders_wanted_only_app
  check (wanted_date is null or from_app);
