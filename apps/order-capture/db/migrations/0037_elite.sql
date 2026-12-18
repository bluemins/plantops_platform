-- Bluemins Connect C3: Elite customers (owner, 2026-12-18; docs/CONNECT_VERSION_PLAN.md section 4, C3).
-- The owner marks a Connect shop Standard or Elite on its Connect card. Elite shops see every delivery, every payment
-- and their statement in the app, and get a push for each payment with what they still owe; they collect no loyalty
-- points while Elite (owner, 2026-12-18).
--   1. app_access_changes.tier: kept in the same history as the switch and the brands (the newest row wins, nothing is
--      changed or deleted), so "Elite since … by …" and the Elite periods for points come from the history.
--      Existing rows read as 'standard'.
--   2. poll_answers.points_reason gains 'elite': an answer saved while Elite gets 0 points and says why.
-- Grants unchanged (order_app keeps its grants on all three tables). Backward-compatible: older code ignores the column
-- (its inserts get 'standard') and never writes 'elite'.

alter table order_capture.app_access_changes add column tier text not null default 'standard'
  check (tier in ('standard', 'elite'));

alter table order_capture.poll_answers drop constraint poll_answers_points_reason_check;
alter table order_capture.poll_answers add constraint poll_answers_points_reason_check
  check (points_reason in ('counted', 'week_used', 'no_recent_order', 'points_off', 'elite'));

-- 3. The payment push to Elite shops ("Payment received ₹2,865 (P-0287). Thank you. You now owe ₹1,250."; owner,
--    2026-12-18: keep the due in the push) and its app tab.
alter table order_capture.app_push_outbox drop constraint app_push_outbox_kind_check;
alter table order_capture.app_push_outbox add constraint app_push_outbox_kind_check
  check (kind in ('order_received', 'order_delivered', 'new_poll', 'free_box', 'points_ending', 'payment_received'));
alter table order_capture.app_push_outbox drop constraint app_push_outbox_tab_check;
alter table order_capture.app_push_outbox add constraint app_push_outbox_tab_check
  check (tab in ('home', 'points', 'polls', 'payments'));
