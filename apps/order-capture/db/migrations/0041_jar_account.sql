-- 20 L kept apart from the boxes (owner, 2026-12-19; docs/JAR_ACCOUNT_PHASE_PLAN.md). A customer who buys both has two
-- accounts under one name: boxes ('sales') and 20 L ('jar'). What they owe is already marked (bills.source 'opening' /
-- 'jar_month' = 20 L); this adds the mark on the money.
--   1. payments.account: which account the payment belongs to. Never both. Default 'sales'.
--   2. collection_lines.account: what the person who collected the money picked; empty on older lines (decided when posted).
-- Existing payments become 'jar' only when that is certain: everything they paid for is 20 L, or they are still unused and
-- their customer has only ever had 20 L. Amounts, allocations and dates are not touched, so no balance changes. An older
-- payment that paid boxes AND 20 L stays 'sales'; the code counts the part it paid on 20 L in the 20 L account.
-- Backward-compatible: older code ignores both columns.

alter table order_capture.payments add column account text not null default 'sales' check (account in ('sales', 'jar'));
alter table order_capture.collection_lines add column account text check (account is null or account in ('sales', 'jar'));

with net as (
  select a.tenant_id, a.payment_id, (b.source in ('opening', 'jar_month')) as jar, sum(a.amount) as s
    from order_capture.payment_allocations a
    join order_capture.bills b on b.tenant_id = a.tenant_id and b.id = a.bill_id
   group by 1, 2, 3
), paid as (
  select tenant_id, payment_id, coalesce(sum(s) filter (where jar), 0) as jar, coalesce(sum(s) filter (where not jar), 0) as sales
    from net group by 1, 2
), only_jar as (
  -- 20 L customers who never bought boxes: no order, no bill that isn't 20 L, no Zoho contact
  select distinct j.tenant_id, j.customer_id
    from order_capture.jar_customers j
   where not exists (select 1 from order_capture.orders o where o.tenant_id = j.tenant_id and o.customer_id = j.customer_id)
     and not exists (select 1 from order_capture.bills b where b.tenant_id = j.tenant_id and b.customer_id = j.customer_id and b.source not in ('opening', 'jar_month'))
     and not exists (select 1 from order_capture.zoho_contacts z where z.tenant_id = j.tenant_id and z.customer_id = j.customer_id)
)
update order_capture.payments p
   set account = 'jar'
 where p.source = 'plantops' and p.customer_id is not null
   and (exists (select 1 from paid x where x.tenant_id = p.tenant_id and x.payment_id = p.id and x.jar > 0 and x.sales = 0)
        or (not exists (select 1 from paid x where x.tenant_id = p.tenant_id and x.payment_id = p.id and (x.jar <> 0 or x.sales <> 0))
            and exists (select 1 from only_jar o where o.tenant_id = p.tenant_id and o.customer_id = p.customer_id)));

alter table order_capture.payments add constraint payments_jar_check check (account = 'sales' or (source = 'plantops' and customer_id is not null));
create index payments_by_account on order_capture.payments (tenant_id, account, payment_date);

-- the owner may move a payment typed on the wrong account (audited); amounts stay fixed
grant update (account) on order_capture.payments to order_app;
