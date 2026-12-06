import { can } from "@/server/access";
import { hasOwnClaims } from "@/server/claims";
import { hasFieldDay } from "@/server/field";
import { planAccess } from "@/server/plan";
import { canSeeOwnSalary } from "@/server/salary-slip";
import type { AtUser } from "@/server/session";

type Current = "attendance" | "field" | "claims" | "salary" | "plan";

/**
 * "My attendance · Field day · My claims · My salary" (docs/SALARY_EXTRAS_PHASE_PLAN.md mock-ups 2 and 7; Field day:
 * docs/FIELD_DAY_PHASE_PLAN.md, only with the Field staff tick). My claims only for
 * Field staff (or someone with a claim on record); My salary ONLY when the owner allowed them to see their own salary; Month
 * plan only when the owner ticked "Can see Month plan" for them (migration 0017). With none
 * there are no tabs at all, so nothing hints that those pages exist.
 */
export function MyTabs({ attendanceHref, current, field = false, claims, salary, plan = false }: { attendanceHref: string; current: Current; field?: boolean; claims: boolean; salary: boolean; plan?: boolean }) {
  if (!field && !claims && !salary && !plan) return null;
  const tab = (href: string, label: string, on: boolean) => (
    <a
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex min-h-10 items-center rounded-full px-4 text-sm font-semibold ${on ? "bg-(--brand) text-(--brand-contrast)" : "border border-slate-200 bg-white text-slate-800"}`}
    >
      {label}
    </a>
  );
  return (
    <nav aria-label="Mine" className="flex flex-wrap gap-1.5">
      {tab(attendanceHref, "My attendance", current === "attendance")}
      {field && tab("/my/field", "Field day", current === "field")}
      {claims && tab("/my/claims", "My claims", current === "claims")}
      {salary && tab("/my/salary", "My salary", current === "salary")}
      {plan && tab("/plan", "Month plan", current === "plan")}
    </nav>
  );
}

/** Which tabs this person has, worked out on the server: `<MyTabs {...await myTabs(user)} current="…" />`. */
export async function myTabs(user: AtUser) {
  const [field, claims, salary, plan] = await Promise.all([hasFieldDay(user), hasOwnClaims(user), canSeeOwnSalary(user), planAccess(user)]);
  // the Month plan tab only for a ticked person; owners and Supervisors reach it from their own tabs
  return { attendanceHref: can(user, "see_today") ? "/my" : "/", field, claims, salary, plan: plan === "shared" };
}
