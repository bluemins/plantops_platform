import Link from "next/link";
import { Card } from "@plantops/ui";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { listReturns, type ReturnRow } from "@/server/returns";
import { requirePageUser } from "@/server/session";
import { Header } from "../header";
import { BackLink } from "../parts";
import { ReturnActions } from "./actions";

const IST = "Asia/Kolkata";
const when = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: IST, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
const STATE: Record<ReturnRow["state"], { text: string; tone: string }> = {
  waiting: { text: "Waiting", tone: "bg-amber-100 text-amber-900" },
  to_replace: { text: "Replace on next order", tone: "bg-sky-100 text-sky-900" },
  replaced: { text: "Replaced", tone: "bg-emerald-100 text-emerald-900" },
  declined: { text: "Turned down", tone: "bg-slate-200 text-slate-700" },
};

/**
 * Bluemins Connect 0.8 (owner 2026-12-18; mock-up https://claude.ai/artifact/TbCyDxMN2PwiW8GuoTLr6R): damaged boxes Elite
 * shops reported in the app, with their photos. Owner and Order desk decide once; Accounts and support read.
 */
export default async function ReturnsPage() {
  const user = await requirePageUser("/returns");
  const plant = await kit.branding(user.tenantId);
  if (!can(user, "returns_view"))
    return (
      <div className="space-y-5">
        <Header user={user} plant={plant} />
        <Card>You don&apos;t have access to damaged-box requests. Ask the plant owner.</Card>
      </div>
    );
  const rows = await listReturns(user);
  const canDecide = can(user, "returns_decide") && !user.isSupport;
  const waiting = rows.filter((r) => r.state === "waiting").length;
  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <BackLink />
      <h1 className="text-2xl font-bold">Damaged boxes</h1>
      <p className="text-slate-600">
        Reported by Elite shops in the customer app, up to 7 days after a delivery. Replace adds the boxes free to their pending order now, or to their next
        order. {waiting ? `${waiting} waiting.` : "Nothing waiting."}
      </p>
      {rows.length === 0 && <Card>No requests yet.</Card>}
      {rows.map((r) => (
        <section key={r.id} aria-label={r.ref} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              {r.ref} · <Link href={`/customers/${r.customer.id}`} className="underline">{r.customer.name}</Link>, {r.customer.place}
            </p>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATE[r.state].tone}`}>{STATE[r.state].text}</span>
          </div>
          <p>
            <strong>
              {r.boxes} {r.unit}
            </strong>{" "}
            of {r.product} · {r.reason}
            <br />
            <span className="text-sm text-slate-600">
              From <Link href={`/o/${r.order.id}`} className="underline">{r.order.ref}</Link> (delivered {when(r.order.delivered)}) · sent {when(r.at)}
            </span>
          </p>
          {r.note && <p className="rounded-xl bg-slate-50 p-2 text-sm">“{r.note}”</p>}
          {r.photos.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {r.photos.map((p, i) => (
                <a key={p} href={`/return-photos/${p}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/return-photos/${p}`} alt={`Photo ${i + 1}`} className="h-28 w-28 rounded-xl border border-slate-200 object-cover" />
                </a>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">No photo.</p>
          )}
          {r.decision && (
            <p className="text-sm text-slate-700">
              {r.decision.kind === "replace" ? `${r.decision.boxes} free` : `Turned down: ${r.decision.reason}`} · {r.decision.by}, {when(r.decision.at)}
              {r.replaced_on && (
                <>
                  {" "}
                  · on <Link href={`/o/${r.replaced_on.id}`} className="underline">{r.replaced_on.ref}</Link>
                </>
              )}
            </p>
          )}
          {r.state === "waiting" && canDecide && <ReturnActions id={r.id} boxes={r.boxes} unit={r.unit} />}
        </section>
      ))}
    </div>
  );
}
