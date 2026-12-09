// Accounts desk (owner, 2026-11-23): owner, Accounts, support (read-only); Marketing staff view-only + promises (2026-12-09). See src/lib/accounts-desk.ts for the rules.
import { sql } from "drizzle-orm";
import type { ModuleSummary } from "@plantops/types";
import { deskCounts, deskDues, deskStageRows, type DeskStage } from "@/lib/accounts-desk";
import { withPromises } from "@/lib/promises";
import { flowRows, sortRows, type FlowFilter, type FlowOrder } from "@/lib/order-flow";
import { can, requireAccess } from "./access";
import { gstQueue } from "./bill-make";
import { waitingToPost } from "./collections";
import { withTenant } from "./db";
import { istToday } from "./ledger";
import { allPromises } from "./promises";
import { flowData, receivablesData } from "./reports";
import type { OcUser } from "./session";

const EVERY_ORDER: FlowFilter = { period: "all", from: "", to: "", customer: "", salesperson: "", place: "", brand: "", overdue: false, cancelled: false };
const rowsOf = (orders: FlowOrder[], today: string) => sortRows(flowRows(orders, today, { ...EVERY_ORDER, to: today }));

async function dues(tenantId: string, today: string) {
  const [data, promises, phones] = await Promise.all([
    receivablesData(tenantId),
    allPromises(tenantId),
    withTenant(tenantId, (tx) => tx.execute<{ id: string; phone: string }>(sql`select id, phone from order_capture.customers where tenant_id = ${tenantId}`)),
  ]);
  return withPromises(deskDues(data, new Map(phones.rows.map((r) => [r.id, r.phone])), today), promises, data.payments, today);
}

export async function deskHome(user: OcUser, today = istToday()) {
  requireAccess(user, "accounts_desk");
  // Marketing staff (view-only desk): no cash book, no Bills section, so no "to post" / "GST to make" counts
  const [orders, owing, toPost, gst] = await Promise.all([
    flowData(user.tenantId),
    dues(user.tenantId, today),
    can(user, "cash_view") ? waitingToPost(user) : null,
    can(user, "ledger_view") ? gstQueue(user) : null,
  ]);
  return {
    counts: deskCounts(rowsOf(orders, today), today),
    customers_overdue: owing.filter((r) => r.overdue > 0n).length,
    promises_today: owing.filter((r) => r.promises.current?.state === "due_today").length,
    promises_broken: owing.filter((r) => r.promises.current?.state === "broken").length,
    to_post: toPost,
    gst_to_make: gst ? gst.not_sent.length : null,
  };
}

export async function deskStage(user: OcUser, stage: DeskStage, q: string, today = istToday()) {
  requireAccess(user, "accounts_desk");
  requireAccess(user, "read"); // the stages list orders: never for Marketing staff alone
  return deskStageRows(rowsOf(await flowData(user.tenantId), today), stage, today, q);
}

export async function deskCustomerDues(user: OcUser, today = istToday()) {
  requireAccess(user, "accounts_desk");
  return dues(user.tenantId, today);
}

/** The launcher card: counts only. */
export async function accountsDeskTile(tenantId: string, today: string): Promise<ModuleSummary> {
  const c = deskCounts(rowsOf(await flowData(tenantId), today), today);
  const badges: ModuleSummary["badges"] = [c.delivered ? { text: `${c.delivered} to bill`, tone: "warn" } : { text: "Nothing to bill", tone: "ok" }];
  if (c.overdue) badges.push({ text: `${c.overdue} overdue`, tone: "danger" });
  if (c.billed + c.part) badges.push({ text: `${c.billed + c.part} unpaid`, tone: "info" });
  return { badges };
}
