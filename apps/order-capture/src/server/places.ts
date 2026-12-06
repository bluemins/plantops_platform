// Customers → Places, G4 step 1 (docs/MORNING_REPORT_PHASE_PLAN.md "G4"; owner 2026-12-04, mock-up
// https://claude.ai/artifact/9RfF9VNFJT6m1KMYAvh51G). Every place typed on the plant's (switched-on) customers with its
// customer count, look-alike spellings grouped by the same rule as Locations to check (`placeSpellings`), and Merge:
// every customer with one of the chosen spellings gets the right name. No schema change: a merge is the same change as
// Customers → Select → Place, each customer through `updateCustomerDetails` (same checks, one Recent changes line each).
// Owner only (support reads the screen). Orders keep the place they were saved with; reports use the customer's place.
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { ListPlace } from "@/lib/place-list";
import { placeSpellings } from "@/lib/shop-map";
import { PLACE_MAX, PLACE_MIN } from "@/lib/upload";
import { can, requireAccess } from "./access";
import { audit } from "./audit";
import type { BulkResult } from "./customer-bulk";
import { updateCustomerDetails } from "./customer-details";
import { type OcTx, withTenant } from "./db";
import { badRequest, HttpError, notFound } from "./http";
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

export type ListedPlace = {
  id: string;
  name: string;
  active: boolean;
  /** switched-on customers with this place (any capital letters) */
  count: number;
  added_by_name: string;
  created_at: string;
};

/** The Places screen: all places (most customers first), the look-alike groups, and the plant's place list (G4 step 2)
 * with the places on customers that aren't on it ("On customers, not on the list"). */
export async function placesOverview(user: OcUser) {
  requireAccess(user, "places");
  return withTenant(user.tenantId, async (tx) => {
    const { rows } = await tx.execute<PlaceCount>(sql`
      select place, count(*)::int as count from order_capture.customers
       where tenant_id = ${user.tenantId} and active
       group by place order by count(*) desc, place`);
    const list = await listedPlaces(tx, user.tenantId);
    const onList = new Set(list.map((p) => p.name.toLowerCase()));
    const notOnList = list.length ? rows.filter((r) => !onList.has(r.place.trim().toLowerCase())) : [];
    // the starting list: one name per spelling-ignoring-capitals, the most-used one
    const start = new Set(rows.map((r) => r.place.trim().toLowerCase()).filter((x) => x.length >= 2)).size;
    return {
      places: rows,
      spellings: placeSpellings(rows),
      canMerge: can(user, "places_merge"),
      list,
      notOnList,
      startCount: list.length ? 0 : start,
      canManage: can(user, "places_manage"),
    };
  });
}

async function listedPlaces(tx: OcTx, tenantId: string): Promise<ListedPlace[]> {
  const { rows } = await tx.execute<ListedPlace>(sql`
    select p.id, p.name, p.active, p.added_by_name, to_char(p.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at,
           (select count(*)::int from order_capture.customers c
             where c.tenant_id = p.tenant_id and c.active and lower(btrim(c.place)) = lower(p.name)) as count
      from order_capture.places p
     where p.tenant_id = ${tenantId}
     order by p.active desc, count desc, p.name`);
  return rows;
}

/** What a customer place box needs: the switched-on places with their customer counts; an empty list = not started. */
export async function placeSuggestions(user: OcUser): Promise<{ places: ListPlace[]; canAdd: boolean }> {
  requireAccess(user, "places_suggest");
  return withTenant(user.tenantId, async (tx) => {
    const list = await listedPlaces(tx, user.tenantId);
    return { places: list.filter((p) => p.active).map((p) => ({ name: p.name, count: p.count })), canAdd: can(user, "places_add") };
  });
}

export const AddPlaceInput = z
  .object({ name: z.string().trim().min(PLACE_MIN, `Place: at least ${PLACE_MIN} characters`).max(PLACE_MAX) })
  .strict();

/** Add a place to the list (G4-c). A name already on it (any capital letters) is not added twice: its row is returned. */
export async function addPlace(user: OcUser, input: z.infer<typeof AddPlaceInput>): Promise<{ name: string; added: boolean; active: boolean }> {
  requireAccess(user, "places_add");
  const name = input.name.replace(/\s+/g, " ");
  return withTenant(user.tenantId, async (tx) => {
    const { rows } = await tx.execute<{ name: string }>(sql`
      insert into order_capture.places (tenant_id, name, added_by, added_by_name)
      values (${user.tenantId}, ${name}, ${user.userId}, ${user.name})
      on conflict (tenant_id, lower(name)) do nothing
      returning name`);
    if (rows.length) {
      await audit(tx, user, "place.add", null, { place: name });
      return { name, added: true, active: true };
    }
    const { rows: had } = await tx.execute<{ name: string; active: boolean }>(sql`
      select name, active from order_capture.places where tenant_id = ${user.tenantId} and lower(name) = lower(${name})`);
    return { name: had[0]!.name, added: false, active: had[0]!.active };
  });
}

/** First time only: the list starts from the places already on switched-on customers, one per spelling-ignoring-capitals
 * (the most-used spelling). Refused once the list has a place. */
export async function startPlaceList(user: OcUser): Promise<{ added: number }> {
  requireAccess(user, "places_manage");
  return withTenant(user.tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('places:' || ${user.tenantId}))`);
    const { rows: has } = await tx.execute<{ n: number }>(sql`select count(*)::int as n from order_capture.places where tenant_id = ${user.tenantId}`);
    if (has[0]!.n > 0) throw badRequest("Your place list is already started. Add places one by one.");
    const { rows } = await tx.execute<{ name: string }>(sql`
      insert into order_capture.places (tenant_id, name, added_by, added_by_name)
      select ${user.tenantId}, name, ${user.userId}::uuid, ${user.name}
        from (select distinct on (lower(btrim(place))) btrim(place) as name
                from order_capture.customers
               where tenant_id = ${user.tenantId} and active and length(btrim(place)) between ${PLACE_MIN} and ${PLACE_MAX}
               group by btrim(place)
               order by lower(btrim(place)), count(*) desc, btrim(place)) s
      on conflict (tenant_id, lower(name)) do nothing
      returning name`);
    if (!rows.length) throw badRequest("No customer has a place yet. Add places one by one.");
    await audit(tx, user, "place.start", null, { count: rows.length });
    return { added: rows.length };
  });
}

/** Switch a place off (no longer suggested; customers keep it) or back on. Owner only; audited. */
export async function setPlaceActive(user: OcUser, id: string, active: boolean): Promise<{ changed: boolean }> {
  requireAccess(user, "places_manage");
  return withTenant(user.tenantId, async (tx) => {
    const { rows } = await tx.execute<{ name: string; active: boolean }>(sql`
      select name, active from order_capture.places where tenant_id = ${user.tenantId} and id = ${id}`);
    if (!rows.length) throw notFound("That place is not on your list");
    if (rows[0]!.active === active) return { changed: false };
    await tx.execute(sql`update order_capture.places set active = ${active} where tenant_id = ${user.tenantId} and id = ${id}`);
    await audit(tx, user, active ? "place.on" : "place.off", null, { place: rows[0]!.name });
    return { changed: true };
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
  // with the list started, the merged-into name is on it (the owner chose it as the right spelling)
  if (result.changed)
    await withTenant(user.tenantId, (tx) =>
      tx.execute(sql`
        insert into order_capture.places (tenant_id, name, added_by, added_by_name)
        select ${user.tenantId}, ${to}, ${user.userId}::uuid, ${user.name}
         where exists (select 1 from order_capture.places where tenant_id = ${user.tenantId})
        on conflict (tenant_id, lower(name)) do nothing`),
    );
  return result;
}
