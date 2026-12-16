"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ActivityLog } from "@/lib/activity-log";

/** super_admin reads a plant's Activity log (read-only; each look is a line on the owner's log). The API refuses anyone else. */
export default function SuperActivityPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Activity log</h1>
        <Link href={`/super/tenants/${id}`} className="font-medium text-(--brand)">Back</Link>
      </div>
      <p className="text-sm text-slate-600">PlantOps support, read-only. This look is shown to the plant owner.</p>
      <ActivityLog url={`/api/super/tenants/${id}/activity`} links={false} />
    </div>
  );
}
