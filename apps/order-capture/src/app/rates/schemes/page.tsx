import { redirect } from "next/navigation";
import { Card } from "@plantops/ui";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { activeProducts } from "@/server/rates";
import { BUSINESS_TYPES, BUSINESS_WORD } from "@/lib/business-type";
import { istToday, listSchemes, typeCounts, type SchemeRow } from "@/server/schemes";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { BackLink } from "../../parts";
import { EndScheme, SchemeForm } from "./editor";

const STATE: Record<SchemeRow["state"], string> = { running: "Running", later: "Starts later", over: "Over", ended: "Ended" };
const date = (d: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

/**
 * Bluemins Connect 0.8 (owner 2026-12-18: "add free boxes automatically"): "every 12 boxes, 1 free" per product. Shown
 * to Standard shops in the app and added on their app orders; staff orders and Elite shops never get them.
 */
export default async function SchemesPage() {
  const user = await requirePageUser("/rates/schemes");
  if (!can(user, "schemes_view")) redirect("/");
  const [plant, rows, products, counts] = await Promise.all([kit.branding(user.tenantId), listSchemes(user), activeProducts(user.tenantId), typeCounts(user)]);
  const live = rows.filter((s) => s.state === "running" || s.state === "later");
  const canEdit = can(user, "schemes") && !user.isSupport;
  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <BackLink href="/rates">← Rates</BackLink>
      <h1 className="text-2xl font-bold">Schemes</h1>
      <p className="text-slate-600">
        Free boxes on customer-app orders of Standard shops, counted per product in one order (24 boxes on “every 12, 1 free” = 2 free). The shop sees the scheme
        in the app. Each scheme is for the customer types you tick, and every shop of that type gets it. A shop sees it only once
        its kind of business is known: the app asks the shop on its Home, or set it on the customer&apos;s page. Staff orders and
        Elite shops don&apos;t get them. One scheme per product and type at a time.
      </p>
      <section aria-label="By customer type" className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="font-semibold">By customer type</p>
        <ul className="divide-y divide-slate-100">
          {BUSINESS_TYPES.map((t) => {
            const mine = live.filter((s) => s.types.includes(t));
            return (
              <li key={t} className="py-2">
                <p>
                  <span className="font-medium">{BUSINESS_WORD[t]}</span> <span className="text-sm text-slate-600">· {counts.get(t) ?? 0} customers</span>
                </p>
                <p className="text-sm text-slate-700">
                  {mine.length
                    ? mine.map((s) => `${s.product}: every ${s.every}, ${s.free} free${s.state === "later" ? ` (from ${date(s.starts_on)})` : ""}`).join(" · ")
                    : "No scheme"}
                </p>
              </li>
            );
          })}
          <li className="py-2 text-sm text-slate-600">No kind of business yet: {counts.get(null) ?? 0} customers (they see no scheme)</li>
        </ul>
      </section>
      {canEdit && <SchemeForm products={products.map((p) => ({ id: p.id, name: p.name }))} today={istToday()} />}
      {rows.length === 0 ? (
        <Card>No schemes yet.</Card>
      ) : (
        rows.map((s) => (
          <section key={s.id} aria-label={s.product} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div>
              <p className="font-semibold">{s.product}</p>
              <p>
                Every {s.every} boxes, {s.free} free · {date(s.starts_on)} to {date(s.ends_on)}
              </p>
              <p className="text-sm">For {s.types.map((t) => BUSINESS_WORD[t]).join(", ")}</p>
              <p className="text-sm text-slate-600">
                {STATE[s.state]} · by {s.by}
                {s.ended ? ` · ended by ${s.ended.by}` : ""}
              </p>
            </div>
            {canEdit && (s.state === "running" || s.state === "later") && <EndScheme id={s.id} product={s.product} />}
          </section>
        ))
      )}
    </div>
  );
}
