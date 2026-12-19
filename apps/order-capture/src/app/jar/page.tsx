import { redirect } from "next/navigation";
import { phoneDisplay } from "@plantops/module-kit/phone";
import { Card } from "@plantops/ui";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { jarList } from "@/server/jar-account";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { jarChip, jarDay, JarHeader } from "./parts";

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const field = "min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-(--brand) focus:outline-none";

/** 20 L → Dues: who owes for 20 L, most first. Owner and Accounts receive money here; Marketing staff only look. */
export default async function JarDuesPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/jar");
  if (!can(user, "jar_view")) redirect("/");
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 100);
  const [plant, list] = await Promise.all([kit.branding(user.tenantId), jarList(user, q)]);
  const owing = list.customers.filter((c) => c.due !== "0.00");
  const groups = [...new Set(owing.map((c) => c.group_name).filter((g): g is string => !!g))].sort();
  const places = [...new Set(owing.map((c) => c.place))].sort((a, b) => a.localeCompare(b));
  const g = groups.includes(one(sp.g)) ? one(sp.g) : "";
  const p = places.includes(one(sp.p)) ? one(sp.p) : "";
  const shown = owing.filter((c) => (!g || c.group_name === g) && (!p || c.place === p));
  const link = (group: string) => `/jar?${new URLSearchParams({ ...(q ? { q } : {}), ...(p ? { p } : {}), ...(group ? { g: group } : {}) })}`;
  return (
    <div className="space-y-4 pb-8">
      <JarHeader user={user} plant={plant} current="dues" />
      {list.totals && !q && (
        <Card className="space-y-1">
          <p className="text-sm font-medium text-slate-600">20 L customers owe</p>
          <p className="text-4xl font-bold tracking-tight">{money(list.totals.due)}</p>
          <p className="text-sm text-slate-600">
            {list.totals.owing} of {list.totals.count} customers owe
            {list.totals.waiting !== "0.00" && <> · {money(list.totals.waiting)} collected, <a href="/cash/post" className="font-semibold text-(--brand)">not posted yet</a></>}
            {list.totals.advance !== "0.00" && <> · {money(list.totals.advance)} paid ahead</>}
          </p>
          <p className="text-xs text-slate-500">20 L only. Boxes are in Sales.</p>
        </Card>
      )}
      <form className="space-y-2">
        {g && <input type="hidden" name="g" value={g} />}
        <div className="flex gap-2">
          <input name="q" defaultValue={q} className={field} placeholder="Name, ref, mobile or place" aria-label="Find a 20 L customer" />
          <button className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 font-semibold text-(--brand)">Find</button>
        </div>
        {places.length > 1 && (
          <select name="p" defaultValue={p} className={field} aria-label="Place">
            <option value="">Every place</option>
            {places.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        )}
      </form>
      {groups.length > 1 && (
        <nav aria-label="Group" className="flex flex-wrap gap-2">
          <a href={link("")} aria-current={!g ? "page" : undefined} className={jarChip(!g)}>All</a>
          {groups.map((x) => <a key={x} href={link(x)} aria-current={x === g ? "page" : undefined} className={jarChip(x === g)}>{x}</a>)}
        </nav>
      )}
      {shown.length === 0 && (
        <Card>
          <p className="text-sm text-slate-600">
            {list.customers.length === 0 && !q ? (can(user, "jar_import") ? <>No 20 L customers yet. <a href="/jar/import" className="font-semibold text-(--brand)">Import the 20 L list</a> to start.</> : "No 20 L customers yet. The owner imports them.") : "Nobody here owes for 20 L."}
          </p>
        </Card>
      )}
      <ul className="space-y-2">
        {shown.map((c) => {
          const tel = phoneDisplay(c.phone, user.isSupport).href;
          const wa = c.phone.length === 10 && !user.isSupport ? `https://wa.me/91${c.phone}` : null;
          const btn = "flex min-h-11 flex-1 items-center justify-center rounded-lg border border-slate-300 text-sm font-semibold text-(--brand)";
          return (
            <li key={c.customer_id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
              <a href={`/jar/${c.customer_id}`} className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-semibold break-words">{c.name}</span>
                  <span className="block text-xs text-slate-500 break-words">{[c.place, c.group_name, c.pref, c.last_paid ? `paid ${jarDay(c.last_paid)}` : "not paid yet"].filter(Boolean).join(" · ")}</span>
                  {c.waiting !== "0.00" && <span className="block text-xs font-semibold text-amber-800">{money(c.waiting)} collected, not posted</span>}
                </span>
                <span className="shrink-0 font-bold text-red-700">{money(c.due)}</span>
              </a>
              <div className="flex gap-2">
                {tel && <a href={tel} className={btn}>Call</a>}
                {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={btn}>WhatsApp</a>}
                {can(user, "payment_receive") && <a href={`/jar/${c.customer_id}?receive=1`} className={btn}>Receive</a>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
