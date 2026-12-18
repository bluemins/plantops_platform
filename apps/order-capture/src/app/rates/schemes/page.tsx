import { redirect } from "next/navigation";
import { Card } from "@plantops/ui";
import { can } from "@/server/access";
import { kit } from "@/server/kit";
import { activeProducts } from "@/server/rates";
import { istToday, listSchemes, type SchemeRow } from "@/server/schemes";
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
  const [plant, rows, products] = await Promise.all([kit.branding(user.tenantId), listSchemes(user), activeProducts(user.tenantId)]);
  const canEdit = can(user, "schemes") && !user.isSupport;
  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <BackLink href="/rates">← Rates</BackLink>
      <h1 className="text-2xl font-bold">Schemes</h1>
      <p className="text-slate-600">
        Free boxes on customer-app orders of Standard shops, counted per product in one order (24 boxes on “every 12, 1 free” = 2 free). The shop sees the scheme
        in the app. Staff orders and Elite shops don&apos;t get them. One scheme per product at a time.
      </p>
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
