// Customers → Places, G4 step 1 (docs/MORNING_REPORT_PHASE_PLAN.md "G4"; owner 2026-12-04, mock-up
// https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G). Every place typed on the plant's (switched-on) customers with its
// customer count, look-alike spellings grouped by the same rule as Locations to check (`placeSpellings`), and Merge:
// every customer with one of the chosen spellings gets the right name. No schema change: a merge is the same change as
// Customers → Select → Place, each customer through `updateCustomerDetails` (same checks, one Recent changes line each).
// Owner only (support reads the screen). Orders keep the place they were saved with; reports use the customer's place.
import { sql } from "drizzle-orm";
import { z } from "zod";
import { placeSpellings } from "@/lib/shop-map";
import { PLACE_MAX, PLACE_MIN } from "@/lib/upload";
import { can, requireAccess } from "./access";
import type { BulkResult } from "./customer-bulk";
import { updateCustomerDetails } from "./customer-details";
import { withTenant } from "./db";
import { badRequest, HttpError } from "./http";
import type { OcUser } from "./session";

/** at most this many customers change in one merge (a place this big is merged in two goes) */
export const MERGE_MAX = 1000;

export const MergeInput = z
  .object({
    /** the spellings to replace, exactly as shown on the Places screen */
    from: z.array(z.string().min(1).max(PLACE_MAX)).min(1, "Pick the spellings to merge").max(20),
    /** the right name */
    to: z.string().trim().min(PLACE_MIN, `Place: at least ${PLACE_MIN} characters`).max(PLACE_MAX),
  })
  .strict();
export type MergeInput = z.input<typeof MergeInput>;

export type PlaceCount = {
  place: string;
  count: number;
};

/** The Places screen: all places (most customers first) and the look-alike groups. */
export async function placesOverview(user: OcUser) {
  requireAccess(user, "places");
  return withTenant(user.tenantId, async (tx) => {
    const { rows } = await tx.execute<PlaceCount>(sql`
      select place, count(*)::int as count from order_capture.customers
       where tenant_id = ${user.tenantId} and active
       group by place order by count(*) desc, place`);
    return { places: rows, spellings: placeSpellings(rows), canMerge: can(user, "places_merge") };
  });
}

/** Merge spellings into one place: every switched-on customer with one of `from` gets `to`. */
export async function mergePlaces(user: OcUser, input: z.infer<typeof MergeInput>): Promise<BulkResult> {
  requireAccess(user, "places_merge");
  const to = input.to;
  const from = [...new Set(input.from)].filter((p) => p !== to);
  if (!from.length) throw badRequest("Pick at least one other spelling to change.");
  const targets = await withTenant(user.tenantId, async (tx) => {
    const { rows } = await tx.execute<{ id: string; name: string }>(sql`
      select id, name from order_capture.customers
       where tenant_id = ${user.tenantId} and active and place in (${sql.join(from.map((p) => sql`${p}`), sql`, `)})
       order by name`);
    return rows;
  });
  if (!targets.length) throw badRequest("No customer has these spellings any more. Refresh the page.");
  if (targets.length > MERGE_MAX) throw badRequest(`That is ${targets.length} customers; at most ${MERGE_MAX} change in one merge. Merge one spelling at a time.`);

  const result: BulkResult = { changed: 0, same: 0, skipped: [] };
  for (const c of targets) {
    try {
      if ((await updateCustomerDetails(user, c.id, { place: to })).changed.length) result.changed++;
      else result.same++;
    } catch (err) {
      // a plain refusal for this one customer skips it, as Select → Place does; anything else stops the merge
      if (err instanceof HttpError && err.status < 500 && err.status !== 401 && err.status !== 403) result.skipped.push({ name: c.name, reason: err.message });
      else throw err;
    }
  }
  return result;
}
