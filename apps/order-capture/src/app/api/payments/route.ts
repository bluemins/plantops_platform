import { after } from "next/server";
import { handle, json, readJson } from "@/server/http";
import { dropAppOfPlant } from "@/server/drop/config";
import { pushPayment } from "@/server/drop/push";
import { kit } from "@/server/kit";
import { ReceivePaymentInput, receivePayment } from "@/server/ledger";
import { paymentNotification } from "@/server/notify";
import { requireApiUser } from "@/server/session";

/** Receive a payment from a customer (owner, Order desk): oldest bills first, or the bills ticked; the rest is advance. */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  const p = await receivePayment(user, await readJson(req, ReceivePaymentInput));
  after(() => kit.notify(user.tenantId, paymentNotification(user, p)));
  if (p.account === "sales" && dropAppOfPlant(user.tenantId)) after(() => pushPayment(user.tenantId, p.id));
  return json(p, { status: 201 });
});
