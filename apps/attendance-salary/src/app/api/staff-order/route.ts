import { handle, json, readJson } from "@/server/http";
import { requireApiUser } from "@/server/session";
import { saveStaffOrder, StaffOrderInput } from "@/server/staff-order";

/** Owner: the plant's order of staff for every Attendance list (Staff → Arrange staff). */
export const POST = handle(async (req) => {
  const user = await requireApiUser();
  return json(await saveStaffOrder(user, await readJson(req, StaffOrderInput)));
});
