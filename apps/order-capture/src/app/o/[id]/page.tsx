import { notFound } from "next/navigation";
import { Card } from "@plantops/ui";
import { fmtDateTime } from "@plantops/module-kit/format";
import { eventText, lineKey, loadText, productsText, thanksText } from "@/lib/history";
import { mapsLink } from "@/lib/customer-page";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { getOrder } from "@/server/handling";
import { billForm } from "@/server/bill-make";
import { orderRewards } from "@/server/drop/points";
import { billOfOrder } from "@/server/ledger";
import { linkSuggestions } from "@/server/bill-link";
import { RANK_LABEL } from "@/lib/bill-link";
import { kit } from "@/server/kit";
import { appNameOf } from "@/server/drop/config";
import { copyable } from "@/server/order-copy";
import { orNotFound } from "@/server/pages";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { MakeBill } from "../../ledger-forms";
import { FindBill, LinkButton, UnlinkBill } from "../../bills/link/link-forms";
import { BackLink, BillBadge, FreeTag, PhoneLink, StatusBadge } from "../../parts";
import { SignupCheck } from "../../signup-check";
import { OrderActions } from "./actions";
import { AddNote } from "./add-note";
import { AddReward } from "./add-reward";

type Params = Promise<{ id: string }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One order (mock-up "Order O-0042"): customer, lines, history, every version, and the buttons this person may use. */
export default async function OrderPage({ params }: { params: Params }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const user = await requirePageUser(`/o/${id}`);
  const [plant, o, rewards] = await Promise.all([kit.branding(user.tenantId), orNotFound(getOrder(user, id)), orderRewards(user, id)]);
  const appName = appNameOf(user.tenantId);
  const bill = can(user, "ledger_view") && o.status === "delivered" ? await billOfOrder(user, id) : null;
  const closed = bill && bill.status === "paid";
  const link = !bill && o.status === "delivered" && can(user, "bill_link") ? await linkSuggestions(user, id) : null;
  const pending = o.status === "pending";
  const may = {
    deliver: pending && can(user, "deliver"),
    change: pending && can(user, "enter"),
    cancel: pending && can(user, "cancel"),
    undo: o.status === "delivered" && can(user, "undo_delivered"),
  };
  // the note typed with the order, then every note added since (oldest first)
  const notes = o.events.filter((e) => e.kind === "note");

  // newest first; the WhatsApp thank-you sits at the time it was sent (or asked for)
  const m = o.thanks.message;
  const history = [
    ...(m ? [{ ...thanksText(m), at: m.sent_at ?? m.at }] : []),
    ...[...o.events].reverse().map((e) => ({ ...eventText(e, o.versions), at: e.at })),
  ].sort((x, y) => y.at.localeCompare(x.at));

  return (
    <div className="space-y-5 pb-8">
      <Header user={user} plant={plant} />
      <BackLink href={`/?tab=${o.status}`}>← Orders</BackLink>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Order {o.ref}</h1>
        {closed ? <BillBadge status="closed" /> : <StatusBadge status={o.status} />}
      </div>

      {o.new_shop && o.customer_id && <SignupCheck customerId={o.customer_id} canCheck={can(user, "signup_check") && !user.isSupport} appName={appName} />}
      <Card className="space-y-1">
        <p className="text-xl font-semibold break-words">{o.customer.name}</p>
        <p className="text-slate-600">{o.customer.place}</p>
        <p className="flex flex-wrap items-center gap-x-4 pt-1">
          <PhoneLink phone={o.customer.phone} plain={user.isSupport} prefix="Call +91 " />
          {o.customer.location && (
            <a href={mapsLink(o.customer.location.lat, o.customer.location.lng)} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center font-semibold text-(--brand)">
              📍 Map
            </a>
          )}
        </p>
        {o.customer.location && (
          <p className="text-xs text-slate-500">
            Shop location saved {fmtDateTime(o.customer.location.at)} by {o.customer.location.by}
            {o.customer.location.source === "map_link" ? " (from a Maps link)" : o.customer.location.source === "field_visit" ? " (field visit)" : ""}
            {o.customer.location.accuracy_m !== null ? ` ±${o.customer.location.accuracy_m} m` : ""}
          </p>
        )}
        {(o.from_app || o.wanted) && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {o.from_app && <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-sm font-semibold text-indigo-800">From {appName}</span>}
            {o.wanted && (
              <span className="rounded-lg bg-amber-50 px-3 py-1 text-amber-950">
                Customer wants it <b className="font-semibold">{o.wanted}</b>
              </span>
            )}
          </div>
        )}
        {(o.note || notes.length > 0) && (
          <div className="mt-2 space-y-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
            <p className="text-sm font-semibold">{o.note && notes.length === 0 ? "Note" : "Notes"}</p>
            {o.note && <p className="whitespace-pre-line break-words">{o.note}</p>}
            {notes.map((n, i) => (
              <div key={i} className={o.note || i > 0 ? "border-t border-amber-200 pt-2" : ""}>
                <p className="whitespace-pre-line break-words">{n.text}</p>
                <p className="text-xs text-amber-800">
                  {n.by} · {fmtDateTime(n.at)}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="space-y-2">
        <div className="flex justify-between text-sm text-slate-500">
          <span>Product</span>
          <span>{o.total === null ? "Quantity" : "Amount"}</span>
        </div>
        {o.lines.map((l) =>
          l.free ? (
            <div key={lineKey(l)} className="flex items-center justify-between gap-3 rounded-lg bg-green-50 px-2 py-1">
              <span className="break-words">
                {l.product} · {l.quantity.toLocaleString("en-IN")} {l.unit} <FreeTag />
              </span>
              <span className="shrink-0 font-semibold text-green-800">{o.total === null ? `${l.quantity.toLocaleString("en-IN")} ${l.unit}` : money("0")}</span>
            </div>
          ) : l.rate === null || l.total === null ? (
            <div key={lineKey(l)} className="flex justify-between gap-3">
              <span className="break-words">{l.product}</span>
              <span className="shrink-0 font-semibold">
                {l.quantity.toLocaleString("en-IN")} {l.unit}
              </span>
            </div>
          ) : (
            <div key={lineKey(l)} className="flex justify-between gap-3">
              <span className="break-words">
                {l.product} · {l.quantity.toLocaleString("en-IN")} {l.unit} × {money(l.rate)}
              </span>
              <span className="shrink-0">{money(l.total)}</span>
            </div>
          ),
        )}
        {o.total !== null && (
          <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold">
            <span>Total</span>
            <span>{money(o.total)}</span>
          </div>
        )}
        {rewards.on.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-3 rounded-lg bg-violet-50 px-2 py-1 text-violet-950">
            <span className="break-words">🎁 Points reward: {r.label} × 1 free</span>
            <span className="shrink-0 text-sm">not on the bill</span>
          </div>
        ))}
        {o.lines.some((l) => l.free) && <p className="text-sm text-green-800">Boxes to load: {loadText(o.lines)}</p>}
        <p className="text-sm text-slate-500">
          Entered by {o.entered_by} · {fmtDateTime(o.created_at)}
          {o.version > 1 && ` · version ${o.version}`}
        </p>
        {o.delivered && (
          <div className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
            <p className="font-semibold">
              Delivered by {o.delivered.by} · {fmtDateTime(o.delivered.at)}
            </p>
            {o.delivered.batch_no && <p>Batch <b>{o.delivered.batch_no}</b></p>}
            {o.delivered.note && <p>{o.delivered.note}</p>}
            {o.delivered.invoice_no && <p>Zoho invoice {o.delivered.invoice_no}</p>}
          </div>
        )}
        {o.status === "cancelled" && <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">Cancelled is final. Enter a new order if needed.</p>}
      </Card>

      {bill && (
        <a href={`/bills/${bill.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 hover:bg-slate-50">
          <span>
            <span className="block font-semibold">Bill {bill.number}</span>
            <span className="block text-sm text-slate-500">{money(bill.total)}{bill.gst_invoice_no ? ` · GST ${bill.gst_invoice_no}` : ""}</span>
          </span>
          <BillBadge status={bill.status} due={money(bill.due)} />
        </a>
      )}
      {bill && bill.source === "zoho" && can(user, "bill_link") && <UnlinkBill orderId={o.id} number={bill.number} />}
      {link && (
        <Card>
          <h2 className="font-bold">Billed in Zoho? Link the bill</h2>
          <p className="text-sm text-slate-600">If this order's bill came in with the Zoho import, link it here instead of making a new bill. It moves no money.</p>
          {link.suggestions.length > 0 ? (
            <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {link.suggestions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <a href={`/bills/${s.id}`} className="font-semibold text-(--brand) hover:underline">{s.number}</a>{" "}
                    <span className="text-sm">{money(s.total)} · {s.bill_date}</span>
                    <span className="block text-xs text-slate-600">{s.customer_name} · {RANK_LABEL[s.rank]}</span>
                  </span>
                  <LinkButton orderId={o.id} billId={s.id} number={s.number} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-600">No Zoho bill near this date for this customer or amount.</p>
          )}
          <div className="mt-2"><FindBill orderId={o.id} /></div>
        </Card>
      )}
      {!bill && o.status === "delivered" && o.total !== null && can(user, "bill_make") && <MakeBill form={await billForm(user, o.id)} />}

      {user.who === "viewer" && pending && (
        <p className="rounded-xl border border-cyan-200 bg-cyan-50 px-4 py-3 text-sm text-cyan-900">You can view orders. Order desk or the owner marks them delivered.</p>
      )}

      {may.deliver && o.thanks.problem && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <span className="font-semibold">The WhatsApp thank-you is off: the WhatsApp settings are broken.</span> Ask PlantOps support to fix them ({o.thanks.problem}).
        </p>
      )}

      {rewards.asked && <AddReward orderId={o.id} reward={rewards.asked} />}

      <OrderActions
        order={{ id: o.id, ref: o.ref, status: o.status, version: o.version, summary: productsText(o.lines) }}
        may={may}
        thanks={{ available: o.thanks.available, onlyBrands: o.thanks.only_brands, already: o.thanks.message ? (o.thanks.message.sent_at ?? o.thanks.message.at) : null, name: o.customer.name, phone: o.customer.phone }}
      />

      {can(user, "add_note") && <AddNote orderId={o.id} />}

      {copyable(o.status) && can(user, "enter") && (
        <div className="space-y-1">
          <a href={`/new?from=${o.id}`} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white font-semibold text-(--brand) hover:bg-slate-50">
            <span aria-hidden="true">↻</span> Order again
          </a>
          <p className="text-center text-sm text-slate-500">Opens New order with these products and quantities. Nothing is saved until you press Save.</p>
        </div>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">History</h2>
        <Card className="p-4">
          <ul className="space-y-3">
            {history.map((t, i) => (
              <li key={i} className="text-sm">
                <p className="font-semibold">
                  {t.title} · {fmtDateTime(t.at)}
                </p>
                {t.detail && <p className="text-slate-600 break-words">{t.detail}</p>}
              </li>
            ))}
          </ul>
        </Card>
        {o.versions.length > 1 && (
          <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
            <summary className="min-h-8 cursor-pointer font-semibold">All versions ({o.versions.length})</summary>
            <div className="mt-2 space-y-3">
              {[...o.versions].reverse().map((v) => (
                <div key={v.version}>
                  <p className="font-semibold">
                    Version {v.version}
                    {v.version === o.version ? " (current)" : ""}
                    {v.total !== null && ` · ${money(v.total)}`}
                  </p>
                  {v.lines.map((l) => (
                    <p key={lineKey(l)} className="text-slate-600">
                      {l.product} · {l.quantity.toLocaleString("en-IN")} {l.unit}
                      {l.free ? " · free" : l.rate !== null && l.total !== null && ` × ${money(l.rate)} = ${money(l.total)}`}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          </details>
        )}
      </section>
    </div>
  );
}
