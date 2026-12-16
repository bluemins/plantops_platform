import Link from "next/link";
import { redirect } from "next/navigation";
import { ActivityLog } from "@/lib/activity-log";
import { ownerPageAccess, pageUser } from "@/server/page-guard";

export const dynamic = "force-dynamic";

/** The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md). Owners only, checked here on the server. */
export default async function ActivityPage() {
  const access = ownerPageAccess(await pageUser(), "/admin/activity");
  if (!access.ok) redirect(access.to);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Activity log</h1>
        <Link href="/home" className="font-medium text-(--brand)">Back</Link>
      </div>
      <p className="text-sm text-slate-600">
        What everyone did in every module, by date. Read live from each module. Nothing here can be changed or deleted.
      </p>
      <ActivityLog url="/api/admin/activity" me={access.user.userId} />
    </div>
  );
}
