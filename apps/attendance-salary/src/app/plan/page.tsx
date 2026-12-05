import { notFound } from "next/navigation";
import { fmtMonth, istMonth } from "@/lib/days";
import { can } from "@/server/access";
import { waitingClaims } from "@/server/claims";
import { kit } from "@/server/kit";
import { orNotFound } from "@/server/pages";
import { monthPlan } from "@/server/plan";
import { requirePageUser } from "@/server/session";
import { Header } from "../header";
import { OwnerNav } from "../owner-nav";
import { PlanGrid } from "./plan-grid";

type Search = Promise<Record<string, string | string[] | undefined>>;

const arrow = "grid h-11 w-11 place-items-center rounded-xl border border-slate-200 bg-white text-xl";

/**
 * Month plan (docs/MONTH_PLAN_PHASE_PLAN.md, mock-up https://claude.ai/artifact/6dNMnGChREw6RCWfzXPmt8): owner and
 * Supervisor plan who works which day; days gone by show who came. Only for planning: never attendance or salary.
 * PlantOps support reads it. Everyone else: "not found".
 */
export default async function PlanPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/plan");
  if (!can(user, "plan_view")) notFound();
  const sp = await searchParams;
  const month = typeof sp.m === "string" ? sp.m : istMonth();
  const [plant, plan] = await Promise.all([kit.branding(user.tenantId), orNotFound(monthPlan(user, month))]);
  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <OwnerNav user={user} current="plan" claimsWaiting={await waitingClaims(user)} />
      <div className="flex flex-wrap items-center gap-2">
        {plan.prev ? (
          <a href={`/plan?m=${plan.prev}`} aria-label="Previous month" className={arrow}>
            ‹
          </a>
        ) : (
          <span className="h-11 w-11" aria-hidden="true" />
        )}
        <h1 className="text-xl font-bold">{fmtMonth(plan.month)}</h1>
        {plan.next ? (
          <a href={`/plan?m=${plan.next}`} aria-label="Next month" className={arrow}>
            ›
          </a>
        ) : (
          <span className="h-11 w-11" aria-hidden="true" />
        )}
      </div>
      <p className="text-sm text-slate-600">For planning only: the plan never changes attendance or salary.</p>
      {plan.platformDown && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">PlantOps can&apos;t be reached right now, so the staff list is empty. Try again in a minute.</p>}
      {!plan.platformDown && plan.people.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-600">Nobody has the Plant staff role yet. Give it to each employee on PlantOps → Manage users.</p>
      ) : (
        <PlanGrid plan={plan} prevLabel={fmtMonth(plan.prev ?? plan.month)} />
      )}
    </div>
  );
}
