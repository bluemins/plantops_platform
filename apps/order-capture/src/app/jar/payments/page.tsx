import { redirect } from "next/navigation";
import { Card } from "@plantops/ui";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { paymentsList } from "@/server/ledger";
import { requirePageUser } from "@/server/session";
import { jarDay, JarHeader, MODE } from "../parts";

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const field = "min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-(--brand) focus:outline-none";

/** 20 L → Payments: the money received for 20 L (owner, Accounts; support reads). */
export default async function JarPaymentsPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/jar/payments");
  if (!can(user, "jar_payments")) redirect("/jar");
  const sp = await searchParams;
  const f = { q: one(sp.q).slice(0, 100), from: one(sp.from), to: one(sp.to), mode: one(sp.mode) };
  const [plant, data] = await Promise.all([kit.branding(user.tenantId), paymentsList(user, { ...f, account: "jar" })]);
  return (
    <div className="space-y-4 pb-8">
      <JarHeader user={user} plant={plant} current="payments" />
      {data.total && (
        <Card>
          <p className="text-xs text-slate-500">Received for 20 L{f.from || f.to ? " in these dates" : ""}</p>
          <p className="text-2xl font-bold">{money(data.total.sum)}</p>
          <p className="text-xs text-slate-500">{data.total.n} payment{data.total.n === 1 ? "" : "s"}</p>
        </Card>
      )}
      <form method="get" className="space-y-2">
        <input name="q" defaultValue={f.q} className={field} placeholder="Search payment no., name or reference" aria-label="Search payments" />
        <div className="grid grid-cols-3 gap-2">
          <label className="text-sm">From<input type="date" name="from" defaultValue={f.from} className={field} /></label>
          <label className="text-sm">To<input type="date" name="to" defaultValue={f.to} className={field} /></label>
          <label className="text-sm">Mode
            <select name="mode" defaultValue={f.mode} className={field}>{["", ...Object.keys(MODE)].map((v) => <option key={v} value={v}>{v ? MODE[v] : "All"}</option>)}</select>
          </label>
        </div>
        <button className="min-h-11 w-full rounded-xl border border-slate-300 bg-white text-sm font-semibold">Search</button>
      </form>
      <ul className="space-y-2">
        {data.payments.length === 0 && <p className="text-sm text-slate-500">No 20 L payments here.</p>}
        {data.payments.map((p) => (
          <li key={p.id}>
            <a href={`/jar/${p.customer_id}`} className={`flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 hover:bg-slate-50 ${p.cancelled ? "opacity-60" : ""}`}>
              <span className="min-w-0">
                <span className="block font-semibold break-words">{p.name}</span>
                <span className="block text-sm text-slate-500">{p.number} · {jarDay(p.payment_date)} · {MODE[p.mode] ?? p.mode}{p.reference ? ` · ${p.reference}` : ""}{p.cancelled ? " · cancelled" : ""}</span>
                {!p.cancelled && p.unused !== "0.00" && <span className="block text-sm text-slate-600">{money(p.unused)} paid ahead</span>}
              </span>
              <span className="shrink-0 font-semibold">{money(p.amount)}</span>
            </a>
          </li>
        ))}
      </ul>
      {data.more && <p className="text-sm text-slate-500">Showing the latest 200. Search or pick dates to find others.</p>}
    </div>
  );
}
