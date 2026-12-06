import { redirect } from "next/navigation";
import { addDays, istDay } from "@/lib/days";
import { kit } from "@/server/kit";
import { listMachines, MAX_DAYS_BACK } from "@/server/machines";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { BackLink } from "../../parts";
import { LogForm } from "./log-form";

/** "Log a change": owner or store keeper (support and viewers go back home). */
export default async function LogPage({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const user = await requirePageUser("/machines/log");
  if (!user.canCount || user.isSupport) redirect("/");
  const [plant, items, sp] = await Promise.all([kit.branding(user.tenantId), listMachines(user), searchParams]);
  const today = istDay();
  return (
    <div className="space-y-5">
      <Header user={user} plant={plant} />
      <BackLink />
      <h1 className="text-2xl font-bold">Log a change</h1>
      {items.length === 0 ? (
        <p className="text-slate-600">The Machine log list is empty. {user.isOwner ? <a className="font-semibold text-(--brand) underline" href="/machines/setup">Set it up</a> : "Please ask the plant owner to set it up."}</p>
      ) : (
        <LogForm
          items={items.map((i) => ({ id: i.id, name: i.name, last: i.last ? { done_on: i.last.done_on, by: i.last.by, days: i.days_since ?? 0 } : null }))}
          picked={items.some((i) => i.id === sp.item) ? sp.item! : null}
          today={today}
          earliest={addDays(today, -MAX_DAYS_BACK)}
        />
      )}
    </div>
  );
}
