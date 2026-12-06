// Machine log (owner, 2026-12-06; docs/MACHINE_LOG_PHASE_PLAN.md): the date each filter's media / cartridge was changed
// and the inkjet printer got new make-up solution. The plant's own list (owner), "change every N days" reminders.
//   * the owner and store keepers log a change: today or up to 365 days back (D7), optional note and up to 3 photos
//   * entries are never edited or deleted: the owner cancels a wrong one with a reason, it stays crossed out
//   * a log entry never changes stock (the evening count does that)
//   * Stock viewers don't see it (D6); PlantOps support reads it (page and photo views logged)
//   * owners get a bell when someone else logs a change, and once when an item becomes due (D8, D9)
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { fileSha256, newStorageKey, sniffType } from "@plantops/module-kit/storage";
import type { NotificationInput } from "@plantops/types";
import { addDays, istDay } from "@/lib/days";
import { schema, stockDb, withTenant, type StockTx } from "./db";
import { badRequest, conflict, forbidden, HttpError, notFound } from "./http";
import { kit } from "./kit";
import { actorOf, requireCount, requireOwner, type StockUser } from "./session";
import { fileStorage, lockStorage, MAX_PHOTO_BYTES, MAX_PHOTOS, storageLimitBytes, storageUsedBytes } from "./storage";

const { auditLog, machineItems, machineLog, machineLogCancels, machineLogFiles, supportViews } = schema;

/** How far back a change may be dated (owner, 2026-12-06: 365 days, so past changes can be entered). */
export const MAX_DAYS_BACK = 365;
/** Photos are added when saving, or later by whoever entered it (or the owner), within this time. */
export const PHOTO_WINDOW_MS = 24 * 3600_000;
/** The starter list offered on first setup (the owner can edit or skip it). Common RO-plant items, nothing plant-specific. */
export const STARTER_ITEMS = ["Sand filter media", "Charcoal filter media", "220 filter (I)", "210 filter (I)", "210 filter (II)", "Inkjet make-up solution"];

/** Days between two plant dates (b − a). */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Owner, store keeper, PlantOps support. Stock viewers and everyone else: 403. */
function requireMachineView(user: StockUser) {
  if (!user.isSupport && !user.canCount) throw forbidden("The Machine log is for the plant owner and store keepers");
}

async function audit(tx: StockTx, user: StockUser, action: string, target: string | null, details: Record<string, unknown>) {
  await tx.insert(auditLog).values({ tenantId: user.tenantId, actor: actorOf(user), action, target, details: { by: user.name, ...details } });
}

// ---------- reading ----------

export interface MachineStatus {
  id: string;
  name: string;
  remind_days: number | null;
  status: "active" | "off";
  last: { entry_id: string; done_on: string; by: string } | null;
  days_since: number | null;
  /** the date the next change is due (last + N days), or null */
  due_on: string | null;
  /** due today or overdue */
  due: boolean;
  overdue_days: number;
}

export function statusOf(item: { id: string; name: string; remindDays: number | null; status: "active" | "off" }, last: MachineStatus["last"], today: string): MachineStatus {
  const daysSince = last ? daysBetween(last.done_on, today) : null;
  const dueOn = last && item.remindDays ? addDays(last.done_on, item.remindDays) : null;
  const due = dueOn !== null && dueOn <= today;
  return { id: item.id, name: item.name, remind_days: item.remindDays, status: item.status, last, days_since: daysSince, due_on: dueOn, due, overdue_days: due ? daysBetween(dueOn!, today) : 0 };
}

/** The newest change (not cancelled) per item. */
async function lastChanges(tx: StockTx, tenantId: string, itemIds: string[]) {
  if (!itemIds.length) return new Map<string, MachineStatus["last"]>();
  const rows = await tx
    .selectDistinctOn([machineLog.itemId], { item: machineLog.itemId, id: machineLog.id, doneOn: machineLog.doneOn, by: machineLog.createdByName })
    .from(machineLog)
    .leftJoin(machineLogCancels, and(eq(machineLogCancels.tenantId, machineLog.tenantId), eq(machineLogCancels.entryId, machineLog.id)))
    .where(and(eq(machineLog.tenantId, tenantId), inArray(machineLog.itemId, itemIds), sql`${machineLogCancels.id} is null`))
    .orderBy(machineLog.itemId, desc(machineLog.doneOn), desc(machineLog.createdAt));
  return new Map(rows.map((r) => [r.item, { entry_id: r.id, done_on: r.doneOn, by: r.by }]));
}

async function itemsOf(tx: StockTx, tenantId: string, opts: { activeOnly?: boolean } = {}) {
  return tx
    .select()
    .from(machineItems)
    .where(and(eq(machineItems.tenantId, tenantId), opts.activeOnly ? eq(machineItems.status, "active") : undefined))
    .orderBy(asc(machineItems.sortOrder), asc(machineItems.createdAt));
}

/** Every item with its last change and whether it is due (home card, setup). Switched-off items only with `all`. */
export async function listMachines(user: StockUser, opts: { all?: boolean; now?: Date } = {}): Promise<MachineStatus[]> {
  requireMachineView(user);
  const today = istDay(opts.now ?? new Date());
  return withTenant(user.tenantId, async (tx) => {
    const items = await itemsOf(tx, user.tenantId, { activeOnly: !opts.all });
    const last = await lastChanges(tx, user.tenantId, items.map((i) => i.id));
    return items.map((i) => statusOf(i, last.get(i.id) ?? null, today));
  });
}

export interface MachineEntry {
  id: string;
  done_on: string;
  note: string | null;
  by: string;
  by_id: string;
  entered_at: string;
  /** days after the previous change (not cancelled), or null for the first */
  gap_days: number | null;
  cancelled: { reason: string; by: string; at: string } | null;
  photos: { id: string }[];
  /** whoever entered it (or the owner) may still add photos (within 24 h, under 3) */
  can_add_photo: boolean;
}

/** One item's history, newest first. */
export async function machineHistory(user: StockUser, itemId: string, now = new Date()) {
  requireMachineView(user);
  const today = istDay(now);
  return withTenant(user.tenantId, async (tx) => {
    const [item] = await tx.select().from(machineItems).where(and(eq(machineItems.tenantId, user.tenantId), eq(machineItems.id, itemId)));
    if (!item) throw notFound("Item not found");
    const rows = await tx
      .select({ e: machineLog, c: machineLogCancels })
      .from(machineLog)
      .leftJoin(machineLogCancels, and(eq(machineLogCancels.tenantId, machineLog.tenantId), eq(machineLogCancels.entryId, machineLog.id)))
      .where(and(eq(machineLog.tenantId, user.tenantId), eq(machineLog.itemId, itemId)))
      .orderBy(desc(machineLog.doneOn), desc(machineLog.createdAt));
    const files = rows.length
      ? await tx
          .select({ id: machineLogFiles.id, entry: machineLogFiles.entryId })
          .from(machineLogFiles)
          .where(and(eq(machineLogFiles.tenantId, user.tenantId), inArray(machineLogFiles.entryId, rows.map((r) => r.e.id))))
          .orderBy(asc(machineLogFiles.createdAt))
      : [];
    // gaps between the changes that stand (oldest → newest)
    const standing = rows.filter((r) => !r.c).map((r) => r.e);
    const gap = new Map<string, number>();
    for (let k = 0; k < standing.length - 1; k++) gap.set(standing[k]!.id, daysBetween(standing[k + 1]!.doneOn, standing[k]!.doneOn));
    const entries: MachineEntry[] = rows.map(({ e, c }) => {
      const photos = files.filter((f) => f.entry === e.id).map((f) => ({ id: f.id }));
      return {
        id: e.id,
        done_on: e.doneOn,
        note: e.note,
        by: e.createdByName,
        by_id: e.createdBy,
        entered_at: e.createdAt.toISOString(),
        gap_days: gap.get(e.id) ?? null,
        cancelled: c ? { reason: c.reason, by: c.byName, at: c.at.toISOString() } : null,
        photos,
        can_add_photo: !c && photos.length < MAX_PHOTOS && mayAddPhoto(user, e, now),
      };
    });
    const status = statusOf(item, standing[0] ? { entry_id: standing[0].id, done_on: standing[0].doneOn, by: standing[0].createdByName } : null, today);
    const gaps = [...gap.values()];
    return { item: status, entries, usual_gap: gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null };
  });
}

const mayAddPhoto = (user: StockUser, e: { createdBy: string; createdAt: Date }, now: Date) =>
  !user.isSupport && user.canCount && (e.createdBy === user.userId || user.isOwner) && now.getTime() - e.createdAt.getTime() <= PHOTO_WINDOW_MS;

// ---------- setup (owner) ----------

const Name = z.string().trim().min(1, "Write the name").max(80, "Name: at most 80 characters");
const RemindDays = z.number().int().min(1, "Change every: 1 to 3650 days").max(3650, "Change every: 1 to 3650 days").nullable();
export const MachineItemInput = z.object({ name: Name, remind_days: RemindDays.optional() });
export const MachineItemPatch = z.object({ name: Name.optional(), remind_days: RemindDays.optional(), status: z.enum(["active", "off"]).optional() });

const sameName = (err: unknown) => (err as { cause?: { code?: string } }).cause?.code === "23505";

/** Owner: one new item. */
export async function addMachineItem(user: StockUser, input: z.infer<typeof MachineItemInput>) {
  requireOwner(user, "Only the plant owner can change the Machine log list");
  return withTenant(user.tenantId, async (tx) => {
    const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`coalesce(max(${machineItems.sortOrder}), 0)::int` }).from(machineItems).where(eq(machineItems.tenantId, user.tenantId));
    try {
      const [row] = await tx
        .insert(machineItems)
        .values({ tenantId: user.tenantId, name: input.name, remindDays: input.remind_days ?? null, sortOrder: n + 1, createdBy: user.userId, createdByName: user.name })
        .returning();
      await audit(tx, user, "machine.item_add", row!.id, { name: row!.name, remind_days: row!.remindDays });
      return { id: row!.id };
    } catch (err) {
      if (sameName(err)) throw conflict(`"${input.name}" is already on the list`);
      throw err;
    }
  });
}

/** Owner: the starter list, only while the plant has no items yet. */
export async function addStarterItems(user: StockUser) {
  requireOwner(user, "Only the plant owner can change the Machine log list");
  return withTenant(user.tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('floor_stock.machine_items'), hashtext(${user.tenantId}))`);
    const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(machineItems).where(eq(machineItems.tenantId, user.tenantId));
    if (n > 0) throw conflict("The list already has items");
    await tx.insert(machineItems).values(STARTER_ITEMS.map((name, k) => ({ tenantId: user.tenantId, name, sortOrder: k + 1, createdBy: user.userId, createdByName: user.name })));
    await audit(tx, user, "machine.starter", null, { names: STARTER_ITEMS });
    return { added: STARTER_ITEMS.length };
  });
}

/** Owner: rename, "change every", switch off / on. Switched-off items keep their history. */
export async function updateMachineItem(user: StockUser, id: string, patch: z.infer<typeof MachineItemPatch>) {
  requireOwner(user, "Only the plant owner can change the Machine log list");
  return withTenant(user.tenantId, async (tx) => {
    const [before] = await tx.select().from(machineItems).where(and(eq(machineItems.tenantId, user.tenantId), eq(machineItems.id, id)));
    if (!before) throw notFound("Item not found");
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    if (patch.name !== undefined && patch.name !== before.name) changes.name = { from: before.name, to: patch.name };
    if (patch.remind_days !== undefined && patch.remind_days !== before.remindDays) changes.remind_days = { from: before.remindDays, to: patch.remind_days };
    if (patch.status !== undefined && patch.status !== before.status) changes.status = { from: before.status, to: patch.status };
    if (!Object.keys(changes).length) return { id, changed: false };
    try {
      await tx
        .update(machineItems)
        .set({
          ...(changes.name ? { name: patch.name } : {}),
          ...(changes.remind_days ? { remindDays: patch.remind_days } : {}),
          ...(changes.status ? { status: patch.status } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(machineItems.tenantId, user.tenantId), eq(machineItems.id, id)));
    } catch (err) {
      if (sameName(err)) throw conflict(`"${patch.name}" is already on the list`);
      throw err;
    }
    await audit(tx, user, "machine.item_update", id, { name: patch.name ?? before.name, changes });
    return { id, changed: true };
  });
}

export const MachineOrderInput = z.object({ ids: z.array(z.uuid()).min(1).max(200) });

/** Owner: the order of the list (every item's id, in the new order). */
export async function reorderMachineItems(user: StockUser, ids: string[]) {
  requireOwner(user, "Only the plant owner can change the Machine log list");
  return withTenant(user.tenantId, async (tx) => {
    const all = await itemsOf(tx, user.tenantId);
    if (ids.length !== all.length || new Set(ids).size !== ids.length || !all.every((i) => ids.includes(i.id))) throw badRequest("Send every item once");
    for (const [k, id] of ids.entries()) await tx.update(machineItems).set({ sortOrder: k + 1 }).where(and(eq(machineItems.tenantId, user.tenantId), eq(machineItems.id, id)));
    await audit(tx, user, "machine.reorder", null, {});
    return { ok: true };
  });
}

// ---------- logging a change ----------

export const LogInput = z.object({
  item_id: z.uuid(),
  done_on: z.iso.date(),
  note: z.string().trim().max(300, "Note: at most 300 characters").optional(),
});

/** Owner or store keeper: one change. Returns the entry (and the owners' bell, sent by the route after the answer). */
export async function logChange(user: StockUser, input: z.infer<typeof LogInput>, now = new Date()) {
  requireCount(user);
  const today = istDay(now);
  if (input.done_on > today) throw badRequest("The date can't be in the future");
  if (input.done_on < addDays(today, -MAX_DAYS_BACK)) throw badRequest(`The date can be at most ${MAX_DAYS_BACK} days back`);
  return withTenant(user.tenantId, async (tx) => {
    const [item] = await tx.select().from(machineItems).where(and(eq(machineItems.tenantId, user.tenantId), eq(machineItems.id, input.item_id)));
    if (!item) throw notFound("Item not found");
    if (item.status !== "active") throw conflict(`${item.name} is switched off`);
    const [row] = await tx
      .insert(machineLog)
      .values({ tenantId: user.tenantId, itemId: item.id, doneOn: input.done_on, note: input.note || null, createdBy: user.userId, createdByName: user.name })
      .returning();
    await audit(tx, user, "machine.log", row!.id, { name: item.name, done_on: input.done_on, note: row!.note });
    return { id: row!.id, item_id: item.id, item_name: item.name, done_on: input.done_on, note: row!.note };
  });
}

export const CancelInput = z.object({ reason: z.string().trim().min(3, "Write why (3 to 300 characters)").max(300, "Write why (3 to 300 characters)") });

/** Owner: cancel a wrong entry, once, with a reason. It stays on record, crossed out. */
export async function cancelEntry(user: StockUser, entryId: string, reason: string) {
  requireOwner(user, "Only the plant owner can cancel an entry");
  return withTenant(user.tenantId, async (tx) => {
    const [e] = await tx
      .select({ e: machineLog, name: machineItems.name })
      .from(machineLog)
      .innerJoin(machineItems, and(eq(machineItems.tenantId, machineLog.tenantId), eq(machineItems.id, machineLog.itemId)))
      .where(and(eq(machineLog.tenantId, user.tenantId), eq(machineLog.id, entryId)));
    if (!e) throw notFound("Entry not found");
    const inserted = await tx
      .insert(machineLogCancels)
      .values({ tenantId: user.tenantId, entryId, reason, byUser: user.userId, byName: user.name })
      .onConflictDoNothing()
      .returning({ id: machineLogCancels.id });
    if (!inserted.length) throw conflict("This entry is already cancelled");
    await audit(tx, user, "machine.cancel", entryId, { name: e.name, done_on: e.e.doneOn, reason });
    return { item_id: e.e.itemId };
  });
}

// ---------- photos ----------

/** One photo (already shrunk on the phone) for an entry: whoever entered it, or the owner, within 24 h; at most 3. */
export async function addEntryPhoto(user: StockUser, entryId: string, data: Buffer, now = new Date()) {
  requireCount(user);
  if (!data.length) throw badRequest("The photo is empty");
  const type = sniffType(data);
  if (!type || type === "application/pdf") throw new HttpError(415, "Only photos (JPG, PNG, WebP) can be added");
  if (data.length > MAX_PHOTO_BYTES) throw new HttpError(413, "Photos can be at most 10 MB");
  const limit = await storageLimitBytes(user.tenantId);
  return withTenant(user.tenantId, async (tx) => {
    const [row] = await tx
      .select({ e: machineLog, c: machineLogCancels.id, name: machineItems.name })
      .from(machineLog)
      .innerJoin(machineItems, and(eq(machineItems.tenantId, machineLog.tenantId), eq(machineItems.id, machineLog.itemId)))
      .leftJoin(machineLogCancels, and(eq(machineLogCancels.tenantId, machineLog.tenantId), eq(machineLogCancels.entryId, machineLog.id)))
      .where(and(eq(machineLog.tenantId, user.tenantId), eq(machineLog.id, entryId)));
    if (!row) throw notFound("Entry not found");
    if (row.c) throw conflict("This entry is cancelled");
    if (row.e.createdBy !== user.userId && !user.isOwner) throw forbidden("Only whoever entered it (or the owner) can add photos");
    if (now.getTime() - row.e.createdAt.getTime() > PHOTO_WINDOW_MS) throw conflict("Photos can be added only within 24 hours of saving");
    // one upload per entry at a time, so two at once can't pass the cap together
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('floor_stock.machine_photos'), hashtext(${entryId}))`);
    const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(machineLogFiles).where(and(eq(machineLogFiles.tenantId, user.tenantId), eq(machineLogFiles.entryId, entryId)));
    if (n >= MAX_PHOTOS) throw conflict(`At most ${MAX_PHOTOS} photos per entry`);
    let usedBefore = 0;
    if (limit !== null) {
      await lockStorage(tx, user.tenantId);
      usedBefore = await storageUsedBytes(tx, user.tenantId);
      if (usedBefore + data.length > limit) throw new HttpError(413, "Storage full for your plan – ask PlantOps to extend it");
    }
    const key = newStorageKey(user.tenantId);
    // written inside the transaction: if the row fails, the stray file is never reachable (random key, no row)
    await fileStorage().put(key, data, type);
    const [f] = await tx
      .insert(machineLogFiles)
      .values({ tenantId: user.tenantId, entryId, storageKey: key, contentType: type, sizeBytes: data.length, sha256: fileSha256(data), createdBy: user.userId, createdByName: user.name })
      .returning();
    await audit(tx, user, "machine.photo", entryId, { name: row.name, done_on: row.e.doneOn });
    return { id: f!.id, size: f!.sizeBytes };
  });
}

/** A photo: owner, store keepers and PlantOps support (logged). Anyone else: 403 / 404. */
export async function readEntryPhoto(user: StockUser, fileId: string) {
  requireMachineView(user);
  const row = await withTenant(user.tenantId, async (tx) => {
    const [f] = await tx.select().from(machineLogFiles).where(and(eq(machineLogFiles.tenantId, user.tenantId), eq(machineLogFiles.id, fileId)));
    if (!f) throw notFound("Photo not found");
    if (user.isSupport) await tx.insert(supportViews).values({ tenantId: user.tenantId, superAdminId: user.userId, superAdminName: user.name, path: `/machine-photos/${fileId}` });
    return f;
  });
  return { contentType: row.contentType, data: await fileStorage().get(row.storageKey) };
}

// ---------- notifications (owners only, bell; D8, D9) ----------

const shortDate = (ymd: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);

/** "Sand filter media changed" when someone else logs a change (owners' own entries send nothing). */
export function loggedNotification(user: StockUser, saved: { id: string; item_id: string; item_name: string; done_on: string; note: string | null }): NotificationInput | null {
  if (user.isOwner || user.isSupport) return null;
  return {
    kind: "floor_stock.machine_logged",
    title: clip(`${saved.item_name} changed`, 80),
    body: clip(`${user.name} logged ${saved.item_name} on ${shortDate(saved.done_on)}.${saved.note ? ` ${saved.note}` : ""}`, 300),
    link: `/machines/${saved.item_id}`,
    level: "bell",
    dedupe_key: `machine_log:${saved.id}`,
    exclude_user_id: user.userId,
  };
}

export function dueNotification(s: MachineStatus): NotificationInput {
  const when = s.overdue_days === 0 ? "due today" : `due ${s.overdue_days} day${s.overdue_days === 1 ? "" : "s"} ago`;
  return {
    kind: "floor_stock.machine_due",
    title: clip(`${s.name}: change ${when}`, 80),
    body: clip(`Last changed ${shortDate(s.last!.done_on)} (${s.days_since} days ago); change every ${s.remind_days} days.`, 300),
    link: `/machines/${s.id}`,
    level: "bell",
    // once per cycle: a new change starts the next one
    dedupe_key: `machine_due:${s.id}:${s.last!.entry_id}`,
  };
}

/** Sends to the plant's owners only (never ticked staff). Never throws; false = not sent (no owners / PlantOps unreachable). */
export async function notifyOwners(tenantId: string, input: NotificationInput, notify = kit.notify) {
  try {
    const owners = ((await kit.contacts(tenantId)) ?? []).filter((c) => c.roles.includes("tenant_admin")).map((c) => c.user_id);
    if (!owners.length) return false;
    return Boolean(await notify(tenantId, { ...input, also_user_ids: owners.slice(0, 20), only_listed: true }));
  } catch (err) {
    console.error("[floor-stock] machine log notification failed:", (err as Error).message);
    return false;
  }
}

/** The daily job's step: every item that is due (today or overdue) gets one bell per cycle (dedupe key). */
export async function runMachineDue(now = new Date(), notify = kit.notify) {
  const today = istDay(now);
  const { rows } = await stockDb().execute<{ id: string }>(sql`select floor_stock.machine_tenants() as id`);
  const total = { plants: rows.length, due: 0, sent: 0, errors: 0 };
  for (const { id } of rows) {
    try {
      const plan = await kit.plan(id);
      if (plan && !plan.enabled_modules.includes("floor_stock")) continue;
      const due = await withTenant(id, async (tx) => {
        const items = (await itemsOf(tx, id, { activeOnly: true })).filter((i) => i.remindDays);
        const last = await lastChanges(tx, id, items.map((i) => i.id));
        return items.map((i) => statusOf(i, last.get(i.id) ?? null, today)).filter((s) => s.due);
      });
      for (const s of due) {
        total.due++;
        if (await notifyOwners(id, dueNotification(s), notify)) total.sent++;
      }
    } catch (err) {
      total.errors++;
      console.error("[floor-stock] machine due step failed for one plant:", (err as Error).message);
    }
  }
  return total;
}
