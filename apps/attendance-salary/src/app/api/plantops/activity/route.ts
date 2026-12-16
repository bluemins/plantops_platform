import { activityRoute } from "@plantops/module-kit/activity";
import { attendanceActivity } from "@/server/activity";
import { kit } from "@/server/kit";

/** The owner's Activity log on the platform (docs/ACTIVITY_LOG_PHASE_PLAN.md). Only the platform can call this: a 60-second
 * ticket signed with its key, for one plant, with view "activity" (a tile ticket is refused). */
export const GET = activityRoute(kit, attendanceActivity);
