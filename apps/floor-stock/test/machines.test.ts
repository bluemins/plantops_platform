// Machine log (owner, 2026-12-06; docs/MACHINE_LOG_PHASE_PLAN.md): who may do what, the 365-day date rule, due
// reminders, cancel once, photos (whoever entered it or the owner, within 24 h, at most 3), append-only in the database,
// tenant isolation, owners-only bells, Recent changes.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NotificationInput } from "@plantops/types";
import { addDays } from "@/lib/days";
import {
  addEntryPhoto,
  addMachineItem,
  addStarterItems,
  cancelEntry,
  daysBetween,
  dueNotification,
  listMachines,
  loggedNotification,
  logChange,
  machineHistory,
  readEntryPhoto,
  reorderMachineItems,
  runMachineDue,
  STARTER_ITEMS,
  statusOf,
  updateMachineItem,
} from "@/server/machines";
import { recentChanges } from "@/server/views";
import { startFakePlatform, type FakePlatform, OWNER_ID, NOMAIL_OWNER_ID } from "./fake-platform";
import { asApp, dbError, plant, refused, stockUser } from "./helpers";

let platform: FakePlatform;
beforeAll(async () => {
  platform = await startFakePlatform();
  process.env.PLATFORM_URL = platform.url;
  process.env.STOCK_STORAGE_DIR = mkdtempSync(path.join(tmpdir(), "fs-machines-"));
});
afterAll(() => platform.close());

// 2026-12-06 12:00 India time
const NOW = new Date("2026-12-06T06:30:00Z");
const TODAY = "2026-12-06";
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);

async function setUp() {
  const p = plant();
  await addStarterItems(p.owner);
  const items = await listMachines(p.owner, { now: NOW });
  const sand = items.find((i) => i.name === "Sand filter media")!;
  return { ...p, items, sand };
}

describe("the list (owner)", () => {
  it("starter list: the six items, once; store keepers can't change the list", async () => {
    const p = await setUp();
    expect(p.items.map((i) => i.name)).toEqual(STARTER_ITEMS);
    expect((await refused(() => addStarterItems(p.owner))).status).toBe(409);
    expect((await refused(() => addMachineItem(p.keeper, { name: "Inkjet ink" }))).status).toBe(403);
    expect((await refused(() => updateMachineItem(p.keeper, p.sand.id, { remind_days: 80 }))).status).toBe(403);
  });

  it("add, rename, change every N days, switch off (history kept), re-order; a name only once", async () => {
    const p = await setUp();
    const { id } = await addMachineItem(p.owner, { name: "Inkjet ink", remind_days: 30 });
    expect((await refused(() => addMachineItem(p.owner, { name: " inkjet INK " }))).status).toBe(409);
    await updateMachineItem(p.owner, p.sand.id, { name: "Sand media", remind_days: 80 });
    await updateMachineItem(p.owner, id, { status: "off" });
    const active = await listMachines(p.owner, { now: NOW });
    expect(active.map((i) => i.name)).not.toContain("Inkjet ink");
    expect(active.find((i) => i.id === p.sand.id)).toMatchObject({ name: "Sand media", remind_days: 80 });
    const all = await listMachines(p.owner, { all: true, now: NOW });
    expect(all.find((i) => i.id === id)?.status).toBe("off");
    await reorderMachineItems(p.owner, [...all.map((i) => i.id)].reverse());
    expect((await listMachines(p.owner, { all: true, now: NOW }))[0]!.id).toBe(id);
    expect((await refused(() => reorderMachineItems(p.owner, [id]))).status).toBe(400);
  });
});

describe("logging a change", () => {
  it("owner and store keeper log; lab technician, Stock viewer and support are refused", async () => {
    const p = await setUp();
    await logChange(p.keeper, { item_id: p.sand.id, done_on: TODAY }, NOW);
    await logChange(p.owner, { item_id: p.sand.id, done_on: addDays(TODAY, -1) }, NOW);
    expect((await refused(() => logChange(p.labTech, { item_id: p.sand.id, done_on: TODAY }, NOW))).status).toBe(403);
    expect((await refused(() => logChange(p.support, { item_id: p.sand.id, done_on: TODAY }, NOW))).status).toBe(403);
    const viewer = stockUser(p.tenantId, ["stock_viewer"], "Viewer");
    expect((await refused(() => logChange(viewer, { item_id: p.sand.id, done_on: TODAY }, NOW))).status).toBe(403);
    expect((await refused(() => listMachines(viewer))).status).toBe(403);
    expect((await refused(() => listMachines(p.labTech))).status).toBe(403);
    // support reads
    expect((await listMachines(p.support, { now: NOW })).find((i) => i.id === p.sand.id)?.last?.done_on).toBe(TODAY);
  });

  it("today or up to 365 days back; never the future; a switched-off item can't be logged", async () => {
    const p = await setUp();
    await logChange(p.keeper, { item_id: p.sand.id, done_on: addDays(TODAY, -365) }, NOW);
    expect((await refused(() => logChange(p.keeper, { item_id: p.sand.id, done_on: addDays(TODAY, -366) }, NOW))).status).toBe(400);
    expect((await refused(() => logChange(p.keeper, { item_id: p.sand.id, done_on: addDays(TODAY, 1) }, NOW))).status).toBe(400);
    await updateMachineItem(p.owner, p.sand.id, { status: "off" });
    expect((await refused(() => logChange(p.keeper, { item_id: p.sand.id, done_on: TODAY }, NOW))).status).toBe(409);
  });

  it("last change, days since, due and the gaps between changes", async () => {
    const p = await setUp();
    await updateMachineItem(p.owner, p.sand.id, { remind_days: 80 });
    await logChange(p.keeper, { item_id: p.sand.id, done_on: "2026-04-01" }, NOW);
    await logChange(p.keeper, { item_id: p.sand.id, done_on: "2026-06-20", note: "2 bags" }, NOW);
    await logChange(p.keeper, { item_id: p.sand.id, done_on: "2026-09-12" }, NOW);
    const s = (await listMachines(p.owner, { now: NOW })).find((i) => i.id === p.sand.id)!;
    expect(s).toMatchObject({ days_since: 85, due_on: "2026-12-01", due: true, overdue_days: 5 });
    const h = await machineHistory(p.owner, p.sand.id, NOW);
    expect(h.entries.map((e) => [e.done_on, e.gap_days])).toEqual([["2026-09-12", 84], ["2026-06-20", 80], ["2026-04-01", null]]);
    expect(h.usual_gap).toBe(82);
  });

  it("statusOf: no reminder, never logged, due today, not yet due", () => {
    const item = { id: "x", name: "220 filter (I)", remindDays: 30, status: "active" as const };
    expect(statusOf({ ...item, remindDays: null }, { entry_id: "e", done_on: "2026-11-01", by: "A" }, TODAY)).toMatchObject({ due: false, due_on: null, days_since: 35 });
    expect(statusOf(item, null, TODAY)).toMatchObject({ due: false, last: null, days_since: null });
    expect(statusOf(item, { entry_id: "e", done_on: "2026-11-06", by: "A" }, TODAY)).toMatchObject({ due: true, overdue_days: 0 });
    expect(statusOf(item, { entry_id: "e", done_on: "2026-11-20", by: "A" }, TODAY)).toMatchObject({ due: false, due_on: "2026-12-20" });
    expect(daysBetween("2026-11-30", "2026-12-06")).toBe(6);
  });
});

describe("cancelling a wrong entry (owner)", () => {
  it("only the owner, once, with a reason; it stays crossed out and the last change falls back", async () => {
    const p = await setUp();
    await logChange(p.keeper, { item_id: p.sand.id, done_on: "2026-11-01" }, NOW);
    const wrong = await logChange(p.keeper, { item_id: p.sand.id, done_on: "2026-12-01" }, NOW);
    expect((await refused(() => cancelEntry(p.keeper, wrong.id, "wrong filter"))).status).toBe(403);
    expect((await refused(() => cancelEntry(p.support, wrong.id, "wrong filter"))).status).toBe(403);
    await cancelEntry(p.owner, wrong.id, "wrong filter, it was charcoal");
    expect((await refused(() => cancelEntry(p.owner, wrong.id, "again"))).status).toBe(409);
    const h = await machineHistory(p.owner, p.sand.id, NOW);
    expect(h.entries.find((e) => e.id === wrong.id)?.cancelled).toMatchObject({ reason: "wrong filter, it was charcoal", by: "Sujata" });
    expect(h.item.last?.done_on).toBe("2026-11-01");
  });
});

describe("photos", () => {
  it("whoever entered it or the owner, within 24 h, at most 3, photos only; others refused", async () => {
    const p = await setUp();
    const e = await logChange(p.keeper, { item_id: p.sand.id, done_on: TODAY }, NOW);
    const other = stockUser(p.tenantId, ["store_keeper"], "Bindu");
    expect((await refused(() => addEntryPhoto(other, e.id, JPEG, NOW))).status).toBe(403);
    expect((await refused(() => addEntryPhoto(p.keeper, e.id, Buffer.from("%PDF-1.4 hello"), NOW))).status).toBe(415);
    expect((await refused(() => addEntryPhoto(p.keeper, e.id, Buffer.from("plain text"), NOW))).status).toBe(415);
    const f = await addEntryPhoto(p.keeper, e.id, JPEG);
    await addEntryPhoto(p.owner, e.id, JPEG);
    await addEntryPhoto(p.keeper, e.id, JPEG);
    expect((await refused(() => addEntryPhoto(p.keeper, e.id, JPEG))).status).toBe(409);
    expect((await refused(() => addEntryPhoto(p.owner, e.id, JPEG, new Date(Date.now() + 25 * 3600_000)))).status).toBe(409);
    // read back: owner, store keeper, support (logged); viewer refused
    expect((await readEntryPhoto(p.keeper, f.id)).data.equals(JPEG)).toBe(true);
    expect((await readEntryPhoto(p.support, f.id)).contentType).toBe("image/jpeg");
    expect((await refused(() => readEntryPhoto(stockUser(p.tenantId, ["stock_viewer"]), f.id))).status).toBe(403);
    const h = await machineHistory(p.keeper, p.sand.id);
    expect(h.entries[0]!.photos).toHaveLength(3);
    expect(h.entries[0]!.can_add_photo).toBe(false);
  });

  it("no photos on a cancelled entry", async () => {
    const p = await setUp();
    const e = await logChange(p.keeper, { item_id: p.sand.id, done_on: TODAY }, NOW);
    await cancelEntry(p.owner, e.id, "entered twice");
    expect((await refused(() => addEntryPhoto(p.keeper, e.id, JPEG))).status).toBe(409);
  });
});

describe("plants and the database", () => {
  it("plant B can't see or log plant A's items or photos", async () => {
    const a = await setUp();
    const b = plant();
    const e = await logChange(a.keeper, { item_id: a.sand.id, done_on: TODAY }, NOW);
    const f = await addEntryPhoto(a.keeper, e.id, JPEG);
    expect(await listMachines(b.owner)).toEqual([]);
    expect((await refused(() => machineHistory(b.owner, a.sand.id))).status).toBe(404);
    expect((await refused(() => logChange(b.keeper, { item_id: a.sand.id, done_on: TODAY }, NOW))).status).toBe(404);
    expect((await refused(() => readEntryPhoto(b.owner, f.id))).status).toBe(404);
    expect((await refused(() => cancelEntry(b.owner, e.id, "not mine"))).status).toBe(404);
  });

  it("stock_app can't change or delete entries, cancels or photos, nor delete items", async () => {
    const p = await setUp();
    const e = await logChange(p.keeper, { item_id: p.sand.id, done_on: TODAY }, NOW);
    expect(await dbError(asApp(p.tenantId, `update floor_stock.machine_log set done_on = '2026-01-01' where id = '${e.id}'`))).toMatch(/permission denied/);
    expect(await dbError(asApp(p.tenantId, `delete from floor_stock.machine_log where id = '${e.id}'`))).toMatch(/permission denied/);
    expect(await dbError(asApp(p.tenantId, `delete from floor_stock.machine_items where id = '${p.sand.id}'`))).toMatch(/permission denied/);
    expect(await dbError(asApp(p.tenantId, `update floor_stock.machine_log_cancels set reason = 'x'`))).toMatch(/permission denied/);
    expect(await dbError(asApp(p.tenantId, `delete from floor_stock.machine_log_files`))).toMatch(/permission denied/);
    expect(await dbError(asApp(p.tenantId, `update floor_stock.machine_items set tenant_id = gen_random_uuid() where id = '${p.sand.id}'`))).toMatch(/permission denied/);
  });
});

describe("owners' bells", () => {
  it("a store keeper's change: bell to owners, opens the item; nothing for the owner's own", async () => {
    const p = await setUp();
    const saved = await logChange(p.keeper, { item_id: p.sand.id, done_on: TODAY, note: "2 bags" }, NOW);
    expect(loggedNotification(p.keeper, saved)).toMatchObject({
      kind: "floor_stock.machine_logged",
      title: "Sand filter media changed",
      body: "Atharv logged Sand filter media on 6 Dec. 2 bags",
      link: `/machines/${p.sand.id}`,
      level: "bell",
      dedupe_key: `machine_log:${saved.id}`,
    });
    expect(loggedNotification(p.owner, saved)).toBeNull();
  });

  it("the daily job: one bell per due item per cycle, to the plant's owners only", async () => {
    const p = await setUp();
    await updateMachineItem(p.owner, p.sand.id, { remind_days: 80 });
    const charcoal = p.items.find((i) => i.name === "Charcoal filter media")!;
    await updateMachineItem(p.owner, charcoal.id, { remind_days: 90 });
    const last = await logChange(p.keeper, { item_id: p.sand.id, done_on: "2026-09-12" }, NOW);
    await logChange(p.keeper, { item_id: charcoal.id, done_on: "2026-11-01" }, NOW); // not due yet
    const sent: { tenantId: string; input: NotificationInput }[] = [];
    const notify = async (tenantId: string, input: NotificationInput) => (sent.push({ tenantId, input }), { recipients: 1, created: 1 });
    await runMachineDue(NOW, notify as never);
    const mine = sent.filter((s) => s.tenantId === p.tenantId);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.input).toMatchObject({
      kind: "floor_stock.machine_due",
      title: "Sand filter media: change due 5 days ago",
      body: "Last changed 12 Sept (85 days ago); change every 80 days.".replace("Sept", new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" }).format(new Date("2026-09-12T00:00:00Z"))),
      level: "bell",
      dedupe_key: `machine_due:${p.sand.id}:${last.id}`,
      only_listed: true,
    });
    expect(new Set(mine[0]!.input.also_user_ids)).toEqual(new Set([OWNER_ID, NOMAIL_OWNER_ID]));
  });

  it("dueNotification says 'due today' on the day", () => {
    const s = statusOf({ id: "x", name: "210 filter (I)", remindDays: 30, status: "active" }, { entry_id: "e", done_on: "2026-11-06", by: "A" }, TODAY);
    expect(dueNotification(s).title).toBe("210 filter (I): change due today");
  });
});

describe("Recent changes", () => {
  it("list changes, log, cancel and photos in plain words", async () => {
    const p = await setUp();
    await updateMachineItem(p.owner, p.sand.id, { remind_days: 80 });
    const e = await logChange(p.keeper, { item_id: p.sand.id, done_on: TODAY }, NOW);
    await addEntryPhoto(p.keeper, e.id, JPEG);
    await cancelEntry(p.owner, e.id, "wrong day");
    const texts = (await recentChanges(p.owner)).map((c) => c.text);
    expect(texts).toEqual(
      expect.arrayContaining([
        "Machine log: created the starter list",
        "Machine log Sand filter media: change every — → 80 days",
        "Machine log: Sand filter media changed on 6 Dec 2026",
        "Machine log: photo added to Sand filter media of 6 Dec 2026",
        "Machine log: cancelled Sand filter media of 6 Dec 2026: wrong day",
      ]),
    );
  });
});
