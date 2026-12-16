// The owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md, owner 2026-12-16): the platform asks each module for its own
// change records at GET /api/plantops/activity?from=YYYY-MM-DD&to=YYYY-MM-DD with a 60-second summary request token
// (view "activity"), server to server. There is no user session; nothing is stored. The module writes its own wording
// (the same sentences as its Recent changes page), so the platform only puts the lists together.
import { InvalidTokenError, verifySummaryRequest, type KeySource } from "@plantops/auth";
import { ACTIVITY_MAX_ENTRIES, activityBadRange, activityRange, isCorrectionAction, ModuleActivity, type ActivityEntry, type ModuleId } from "@plantops/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "user:<uuid>" → the uuid, anything else (system, module, support) → null. */
export function actorUserId(actor: string | null | undefined): string | null {
  const id = actor?.startsWith("user:") ? actor.slice(5) : null;
  return id && UUID.test(id) ? id : null;
}

const text = (v: unknown, max: number) => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? (t.length <= max ? t : `${t.slice(0, max - 1)}…`) : null;
};

/** One audit row as an Activity log entry: who from `details.by`, the reason from `details.reason`, red from the action. */
export function auditEntry(
  row: { at: Date; actor: string; action: string; details: Record<string, unknown> },
  sentence: string,
  link: string | null = null,
): ActivityEntry {
  return {
    at: row.at.toISOString(),
    by: text(row.details.by, 120) ?? "Someone",
    user_id: actorUserId(row.actor),
    text: text(sentence, 1000) ?? row.action,
    flag: isCorrectionAction(row.action),
    reason: text(row.details.reason, 500),
    link,
  };
}

/** Newest first, at most ACTIVITY_MAX_ENTRIES; `more` when some were left out. */
export function finishActivity(entries: ActivityEntry[]): ModuleActivity {
  const sorted = [...entries].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return { entries: sorted.slice(0, ACTIVITY_MAX_ENTRIES), more: sorted.length > ACTIVITY_MAX_ENTRIES };
}

/**
 * The route handler. `build(tenantId, start, end)` lists the plant's entries in that time range. A bad / missing token,
 * or a token for any other view (a tile ticket), is 401; bad dates are 400. The answer is checked against ModuleActivity.
 */
export function activityRoute(kit: { moduleId: ModuleId; keys: () => KeySource }, build: (tenantId: string, start: Date, end: Date) => Promise<ActivityEntry[]>) {
  return async function GET(req: Request) {
    const ask = await verifySummaryRequest(req.headers.get("authorization"), { audience: kit.moduleId, keys: kit.keys() }).catch((e: unknown) => {
      if (e instanceof InvalidTokenError) return null;
      throw e;
    });
    if (!ask || ask.view !== "activity") return Response.json({ error: "Not a valid platform request" }, { status: 401 });
    const q = new URL(req.url).searchParams;
    const from = q.get("from") ?? "";
    const to = q.get("to") ?? "";
    const bad = activityBadRange(from, to);
    if (bad) return Response.json({ error: bad }, { status: 400 });
    const { start, end } = activityRange(from, to);
    const answer = ModuleActivity.parse(finishActivity(await build(ask.tenant_id, start, end)));
    return Response.json(answer, { headers: { "cache-control": "no-store" } });
  };
}
