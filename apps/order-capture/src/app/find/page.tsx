import { redirect } from "next/navigation";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { billHref, findBills, findTarget, FIND_MIN } from "@/server/bill-find";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { FindBillBox, PILL } from "../bill-story";
import { Header } from "../header";
import { BackLink } from "../parts";

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "Find a bill" (owner, 2026-12-05): any sales or purchase bill by a number; one match opens it (owner, Accounts, support). */
export default async function FindBillPage({ searchParams }: { searchParams: Search }) {
  const q = one((await searchParams).q).slice(0, 60);
  const user = await requirePageUser(`/find${q ? `?q=${encodeURIComponent(q)}` : ""}`);
  if (!can(user, "find_bill")) redirect("/");
  const [plant, found] = await Promise.all([kit.branding(user.tenantId), findBills(user, q)]);
  const target = findTarget(found);
  if (target) redirect(target);
  const short = q.trim().length > 0 && q.trim().length < FIND_MIN;
  return (
    <div className="space-y-4 pb-8">
      <Header user={user} plant={plant} />
      <BackLink href={can(user, "accounts_desk") ? "/accounts" : "/"}>{can(user, "accounts_desk") ? "← Accounts desk" : "← Sales"}</BackLink>
      <FindBillBox q={q} />
      {short && <p className="text-sm text-slate-600">Type at least {FIND_MIN} letters or digits.</p>}
      {q && !short && (
        <p className="text-sm text-slate-600">
          {found.bills.length === 0 ? `No bill matches “${found.q}”.` : `${found.bills.length}${found.more ? "+" : ""} bills match “${found.q}”`}
        </p>
      )}
      <ul className="space-y-3">
        {found.bills.map((b) => (
          <li key={`${b.kind}-${b.id}`}>
            <a href={billHref(b)} className="block space-y-1 rounded-2xl border border-slate-200 bg-white p-4">
              <span className="flex items-center justify-between gap-2">
                <span className="text-base font-bold">{b.number}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL[b.status_tone]}`}>{b.status_text}</span>
              </span>
              <span className="block text-sm">{b.kind === "sales" ? "Sales bill" : "Purchase bill"} · {b.party}</span>
              <span className="block text-sm text-slate-600">
                {b.matched ? <>{b.matched.label} <b>{b.matched.value}</b> · </> : null}
                {day(b.bill_date)} · {money(b.total)}{b.due !== "0.00" ? ` · ${b.kind === "sales" ? "due" : "to pay"} ${money(b.due)}` : ""}
              </span>
            </a>
          </li>
        ))}
      </ul>
      {found.more && <p className="text-sm text-slate-600">Showing the first {found.bills.length}. Type more of the number to narrow it down.</p>}
    </div>
  );
}
