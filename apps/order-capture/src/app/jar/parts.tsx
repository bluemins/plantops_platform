// Shared pieces of the 20 L tile (docs/JAR_ACCOUNT_PHASE_PLAN.md): its own header and menu, no Sales tabs.
import type { TenantBranding } from "@plantops/types";
import { can } from "@/server/access";
import type { OcUser } from "@/server/session";
import { Header } from "../header";

export type JarTab = "dues" | "customers" | "payments" | "month" | "check";
export const jarDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const MODE: Record<string, string> = { cash: "Cash", upi: "UPI", bank: "Bank", cheque: "Cheque", other: "Other" };
export const jarChip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-semibold ${on ? "border-(--brand) bg-(--brand-soft) text-(--brand)" : "border-slate-300 bg-white text-slate-700"}`;

export function JarHeader({ user, plant, current }: { user: OcUser; plant: TenantBranding | null; current?: JarTab }) {
  const tabs: [JarTab, string, string][] = [
    ["dues", "/jar", "Dues"],
    ["customers", "/jar/customers", "Customers"],
  ];
  if (can(user, "jar_payments")) tabs.push(["payments", "/jar/payments", "Payments"]);
  if (can(user, "jar_import")) tabs.push(["month", "/jar/month", "Month update"]);
  if (can(user, "jar_check")) tabs.push(["check", "/jar/check", "Buys both"]);
  return (
    <div className="space-y-4 print:hidden">
      <Header user={user} plant={plant} title="20 L" home="/jar" />
      <nav aria-label="20 L" className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1">
        {tabs.map(([k, href, label]) => (
          <a key={k} href={href} aria-current={k === current ? "page" : undefined} className={`flex min-h-11 flex-1 items-center justify-center rounded-lg px-1.5 text-center text-xs font-semibold whitespace-nowrap sm:px-3 sm:text-sm ${k === current ? "bg-(--brand-soft) text-(--brand)" : "text-slate-600"}`}>
            {label}
          </a>
        ))}
      </nav>
    </div>
  );
}
