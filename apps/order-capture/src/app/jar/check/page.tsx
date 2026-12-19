import { redirect } from "next/navigation";
import { Card } from "@plantops/ui";
import { money } from "@/lib/money";
import { can } from "@/server/access";
import { jarCheck } from "@/server/jar-account";
import { kit } from "@/server/kit";
import { requirePageUser } from "@/server/session";
import { jarDay, JarHeader, MODE } from "../parts";
import { MovePayment } from "./move-payment";

/** 20 L → Buys both: customers with a boxes AND a 20 L account; the owner moves a payment that is on the wrong one. */
export default async function JarCheckPage() {
  const user = await requirePageUser("/jar/check");
  if (!can(user, "jar_check")) redirect("/jar");
  const [plant, list] = await Promise.all([kit.branding(user.tenantId), jarCheck(user)]);
  const move = can(user, "payment_move");
  return (
    <div className="space-y-4 pb-8">
      <JarHeader user={user} plant={plant} current="check" />
      <h1 className="text-2xl font-bold">Customers who buy both</h1>
      <p className="text-sm text-slate-600">One customer, two accounts: boxes and 20 L. Check that each payment is on the right one. Moving a payment changes only what it paid, never its amount.</p>
      {list.length === 0 && <Card><p className="text-sm text-slate-600">No 20 L customer buys boxes.</p></Card>}
      {list.map((c) => (
        <section key={c.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold break-words">{c.name} <span className="text-sm font-normal text-slate-500">{c.place} · {c.phone}</span></h2>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <a href={`/jar/${c.id}`} className="rounded-xl bg-sky-50 p-3 text-sky-900"><span className="block text-xs">20 L account ›</span><b>{c.jar.due !== "0.00" ? `${money(c.jar.due)} due` : c.jar.advance !== "0.00" ? `${money(c.jar.advance)} ahead` : "Paid up"}</b></a>
            <a href={`/customers/${c.id}`} className="rounded-xl bg-slate-100 p-3"><span className="block text-xs">Boxes account ›</span><b>{c.boxes.due !== "0.00" ? `${money(c.boxes.due)} due` : c.boxes.advance !== "0.00" ? `${money(c.boxes.advance)} advance` : "Paid up"}</b></a>
          </div>
          {c.payments.length === 0 && <p className="text-sm text-slate-500">No payments yet.</p>}
          <ul className="divide-y divide-slate-100">
            {c.payments.map((p) => (
              <li key={p.id} className="space-y-1 py-2 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="min-w-0"><b>{p.number}</b> · {jarDay(p.date)} · {MODE[p.mode] ?? p.mode}
                    <span className={`block text-xs font-semibold ${p.split ? "text-amber-800" : p.account === "jar" ? "text-sky-900" : "text-slate-600"}`}>{p.split ? `Paid both: ${money(p.split.boxes)} boxes, ${money(p.split.jar)} 20 L` : p.account === "jar" || !p.on_boxes ? "20 L" : "Boxes"}</span>
                  </span>
                  <b className="shrink-0">{money(p.amount)}</b>
                </div>
                {move && p.can_move && (
                  <div className="flex flex-wrap gap-x-4">
                    {p.account !== "jar" && <MovePayment id={p.id} to="jar" label={p.split ? "All of it was for 20 L" : "Move to 20 L"} />}
                    {(p.account === "jar" || p.split || !p.on_boxes) && <MovePayment id={p.id} to="sales" label={p.split ? "All of it was for boxes" : "Move to boxes"} />}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
