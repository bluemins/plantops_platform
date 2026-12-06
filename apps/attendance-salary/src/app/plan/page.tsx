import { notFound } from "next/navigation";
import { fmtMonth, istMonth } from "@/lib/days";
import { waitingClaims } from "@/server/claims";
import { kit } from "@/server/kit";
import { orNotFound } from "@/server/pages";
import { monthPlan, planAccess } from "@/server/plan";
import { requirePageUser } from "@/server/session";
import { Header } from "../header";
import { MyTabs, myTabs } from "../my-tabs";
import { OwnerNav } from "../owner-nav";
import { PlanGrid } from "./plan-grid";

type Search = Promise<Record<string, string | string[] | undefined>>;

const arrow = "grid h-11 w-11 place-items-center rounded-xl border border-slate-200 bg-white text-xl";

/**
 * Month plan (docs/MONTH_PLAN_PHASE_PLAN.md, mock-up https://claude.ai/artifact/6dNMnGChREw6RCWfzXPmt8): owner and
 * Supervisor plan who works which day; days gone by show who came. Only for planning: never attendance or salary.
 * PlantOps support reads it. A person the owner ticked "Can see Month plan" (migration 0017): today on, view only, no
 * notes (mock-up https://claude.ai/artifact/2K2gB5Lv3DxAt8nQv6BHWv). Everyone else: "not found".
 */
export default async function PlanPage({ searchParams }: { searchParams: Search }) {
  const user = await requirePageUser("/plan");
  const access = await planAccess(user);
  if (!access) notFound();
  const sp = await searchParams;
  const month = typeof sp.m === "string" ? sp.m : istMonth();
  const [plant, plan] = await Promise.all([kit.branding(user.tenantId), orNotFound(monthPlan(user, month))]);
  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      {access === "shared" && !user.who.includes("office") ? (
        <MyTabs {...await myTabs(user)} current="plan" />
      ) : (
        <OwnerNav user={user} current="plan" claimsWaiting={await waitingClaims(user)} />
      )}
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
      {plan.shared ? (
        <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700">View only, shared by the owner. Shows today and later; ask the Supervisor or the owner to change a day.</p>
      ) : (
        <p className="text-sm text-slate-600">For planning only: the plan never changes attendance or salary.</p>
      )}
      {plan.sharedWith && (
        // owners only (MP9b): a ticked person never sees who else has the plan
        <p className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
          {plan.sharedWith.length === 0 ? (
            <>Not shared with anyone. To let someone see it (view only), tick &quot;Can see Month plan&quot; on their page in <a href="/staff" className="font-semibold text-(--brand)">Staff</a>.</>
          ) : (
            <>
              <strong>Shared with {plan.sharedWith.length === 1 ? "1 person" : `${plan.sharedWith.length} people`}:</strong> {plan.sharedWith.join(", ")}. They see today and later only (no days gone by, no notes) and can&apos;t change anything. Change it on each person&apos;s page in{" "}
              <a href="/staff" className="font-semibold text-(--brand)">Staff</a>.
            </>
          )}
        </p>
      )}
      {plan.platformDown && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">PlantOps can&apos;t be reached right now, so the staff list is empty. Try again in a minute.</p>}
      {!plan.platformDown && plan.people.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-600">Nobody has the Plant staff role yet. Give it to each employee on PlantOps → Manage users.</p>
      ) : (
        <PlanGrid plan={plan} prevLabel={fmtMonth(plan.prev ?? plan.month)} />
      )}
    </div>
  );
}
