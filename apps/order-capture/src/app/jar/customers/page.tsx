import { redirect } from "next/navigation";
import { Card } from "@plantops/ui";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { jarList } from "@/server/jar-account";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { jarChip, jarDay, JarHeader } from "../parts";

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const SHOW = [["all", "All"], ["owes", "Owes"], ["paid", "Paid up"], ["boxes", "Also buys boxes"]] as const;

/** 20 L → Customers: every 20 L customer, by name. */
export default async function JarCustomersPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/jar/customers");
  if (!can(user, "jar_view")) redirect("/");
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 100);
  const show = SHOW.find(([s]) => s === one(sp.show))?.[0] ?? "all";
  const [plant, list] = await Promise.all([kit.branding(user.tenantId), jarList(user, q)]);
  const is = (s: string) => list.customers.filter((c) => s === "all" || (s === "owes" ? c.due !== "0.00" : s === "paid" ? c.due === "0.00" : c.boxes));
  const shown = is(show).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-4 pb-8">
      <JarHeader user={user} plant={plant} current="customers" />
      <form className="flex gap-2">
        {show !== "all" && <input type="hidden" name="show" value={show} />}
        <input name="q" defaultValue={q} className="min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base" placeholder="Name, ref, mobile or place" aria-label="Find a 20 L customer" />
        <button className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 font-semibold text-(--brand)">Find</button>
      </form>
      <nav aria-label="Show" className="flex flex-wrap gap-2">
        {SHOW.map(([s, l]) => (
          <a key={s} href={`/jar/customers?${new URLSearchParams({ ...(q ? { q } : {}), ...(s !== "all" ? { show: s } : {}) })}`} aria-current={s === show ? "page" : undefined} className={jarChip(s === show)}>
            {l} · {is(s).length}
          </a>
        ))}
      </nav>
      {shown.length === 0 ? (
        <Card><p className="text-sm text-slate-600">{q ? "No 20 L customer matches." : "Nobody here."}</p></Card>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {shown.map((c) => (
            <li key={c.customer_id}>
              <a href={`/jar/${c.customer_id}`} className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-slate-50">
                <span className="min-w-0">
                  <span className="block font-semibold break-words">{c.name}{c.boxes && <span className="ml-2 inline-block rounded bg-slate-100 px-1.5 text-xs font-semibold text-slate-700">also boxes</span>}</span>
                  <span className="block text-xs text-slate-500 break-words">{[`ref ${c.ref}`, c.phone, c.place, c.group_name, c.last_paid ? `paid ${jarDay(c.last_paid)}` : null, c.active ? null : "switched off"].filter(Boolean).join(" · ")}</span>
                </span>
                <span className={`shrink-0 font-bold ${c.due !== "0.00" ? "text-red-700" : "text-green-700"}`}>{c.due !== "0.00" ? money(c.due) : c.advance !== "0.00" ? `${money(c.advance)} ahead` : "Paid up"}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-(--brand)">
        {can(user, "jar_import") && <a href="/jar/import">Import the 20 L list</a>}
        {can(user, "ledger_export") && <a href="/api/jar/export">CSV</a>}
      </div>
      {list.imports.length > 0 && can(user, "jar_payments") && (
        <p className="text-xs text-slate-500">Imported: {list.imports.map((i) => `${i.file} (${jarDay(i.at.slice(0, 10))}, ${i.by}, ${money(i.total)})`).join("; ")}</p>
      )}
    </div>
  );
}
