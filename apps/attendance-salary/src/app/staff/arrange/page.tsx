import { notFound } from "next/navigation";
import { can } from "@/server/access";
import { waitingClaims } from "@/server/claims";
import { kit } from "@/server/kit";
import { activeEmployees } from "@/server/people";
import { requirePageUser } from "@/server/session";
import { Header } from "../../header";
import { OwnerNav } from "../../owner-nav";
import { ArrangeList } from "./arrange-list";

/** Owner: the plant's order of staff for every Attendance list (migration 0016, owner 2026-12-06). */
export default async function ArrangeStaffPage() {
  const user = await requirePageUser("/staff/arrange");
  if (!can(user, "staff_order")) notFound();
  const [plant, staff] = await Promise.all([kit.branding(user.tenantId), activeEmployees(user.tenantId)]);
  return (
    <div className="space-y-4">
      <Header user={user} plant={plant} />
      <OwnerNav user={user} current="staff" claimsWaiting={await waitingClaims(user)} />
      <h1 className="text-xl font-bold">Arrange staff</h1>
      <p className="text-sm text-slate-700">
        Move people with ↑ ↓. This order is used on Today, Mark for someone, Staff, Month plan, Salary, Claims and the CSV downloads. Everyone who opens Attendance sees
        it. New people go at the end until you move them.
      </p>
      {staff.platformDown ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">PlantOps can&apos;t be reached right now. Try again in a minute.</p>
      ) : staff.active.length < 2 ? (
        <p className="text-slate-600">There is nothing to arrange yet.</p>
      ) : (
        <ArrangeList initial={staff.active} />
      )}
    </div>
  );
}
