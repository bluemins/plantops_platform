// 20 L apart from the boxes, in SQL (docs/JAR_ACCOUNT_PHASE_PLAN.md; the same rules in code: accountShare, src/lib/ledger.ts).
import { sql, type SQL } from "drizzle-orm";
import type { LedgerAccount } from "@/lib/ledger";

/** A 20 L due, for a bills row aliased `b`. */
export const JAR_BILL = (b: string) => sql.raw(`${b}.source in ('opening', 'jar_month')`);

/** What a payment aliased `p` paid on 20 L dues (only a 'sales' payment from before the split needs it). */
const ON_JAR = (p: string) => `coalesce((select sum(ja.amount) from order_capture.payment_allocations ja
  join order_capture.bills jb on jb.tenant_id = ja.tenant_id and jb.id = ja.bill_id and jb.source in ('opening', 'jar_month')
 where ja.tenant_id = ${p}.tenant_id and ja.payment_id = ${p}.id), 0)`;

/** The part of a payment aliased `p` that belongs to one account; 0 = none of it. */
export const PAYMENT_PART = (p: string, account: LedgerAccount): SQL =>
  sql.raw(account === "jar" ? `(case when ${p}.account = 'jar' then ${p}.amount else ${ON_JAR(p)} end)` : `(case when ${p}.account = 'jar' then 0 else ${p}.amount - ${ON_JAR(p)} end)`);

/** The customer aliased `c` has a 20 L account. */
export const HAS_JAR = (c: string) => sql.raw(`exists (select 1 from order_capture.jar_customers hj where hj.tenant_id = ${c}.tenant_id and hj.customer_id = ${c}.id)`);

/** The customer aliased `c` has (or had) anything to do with boxes: an order, a bill that isn't 20 L, box money, a Zoho contact. */
export const HAS_BOXES = (c: string) =>
  sql.raw(`(exists (select 1 from order_capture.orders ho where ho.tenant_id = ${c}.tenant_id and ho.customer_id = ${c}.id)
  or exists (select 1 from order_capture.bills hb where hb.tenant_id = ${c}.tenant_id and hb.customer_id = ${c}.id and hb.source not in ('opening', 'jar_month'))
  or exists (select 1 from order_capture.payments hp where hp.tenant_id = ${c}.tenant_id and hp.customer_id = ${c}.id and hp.account = 'sales' and hp.cancelled_at is null)
  or exists (select 1 from order_capture.zoho_contacts hz where hz.tenant_id = ${c}.tenant_id and hz.customer_id = ${c}.id))`);

/** A 20 L customer who never bought boxes: not on the Sales customer list (New order still finds them by name or mobile). */
export const ONLY_JAR = (c: string) => sql`(${HAS_JAR(c)} and not ${HAS_BOXES(c)})`;
