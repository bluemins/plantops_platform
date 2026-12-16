// The platform's own lines on the owner's Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md): one platform audit row as a
// sentence ("Reset the PIN of Ramu"). Secrets are never in the audit log, so they can never show here.
import { ROLE_LABELS } from "./api";
import { MODULES } from "./modules";

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const roles = (v: unknown) => (Array.isArray(v) && v.length ? v.map((r) => ROLE_LABELS[String(r)] ?? String(r)).join(", ") : "no role");
const moduleName = (v: unknown) => (typeof v === "string" && v in MODULES ? MODULES[v as keyof typeof MODULES].label : show(v));
const quote = (v: unknown, max = 80) => {
  const s = show(v);
  return `"${s.length > max ? `${s.slice(0, max - 1)}…` : s}"`;
};

/** `target` = the name of the person a user.* row is about (looked up by the caller), else null. */
export function describePlatformChange(action: string, details: Record<string, unknown>, target: string | null): string {
  const who = target ?? "a user";
  switch (action) {
    case "user.created":
      return `Added user ${who} (${show(details.username)}) as ${roles(details.roles)}`;
    case "user.updated": {
      const bits: string[] = [];
      if ("display_name" in details) bits.push(`name → ${show(details.display_name)}`);
      if ("roles" in details) bits.push(`roles → ${roles(details.roles)}`);
      if ("status" in details) bits.push(details.status === "disabled" ? "switched off" : "switched on");
      if ("phone" in details) bits.push(`mobile → ${show(details.phone)}`);
      if ("email" in details) bits.push(`email → ${show(details.email)}`);
      if ("alert_modules" in details) bits.push(`alerts → ${Array.isArray(details.alert_modules) && details.alert_modules.length ? details.alert_modules.map(moduleName).join(", ") : "none"}`);
      if ("fix_days_back" in details) bits.push(`can fix times ${show(details.fix_days_back)} days back`);
      return `Changed user ${who}${bits.length ? `: ${bits.join("; ")}` : ""}`;
    }
    case "user.renamed":
      return `Changed the username of ${who}: ${show(details.from)} → ${show(details.to)}`;
    case "user.secret_reset":
      return `Reset the PIN / password of ${who}`;
    case "user.secret_changed":
      return `${who} changed their own PIN / password`;
    case "user.locked":
      return `${who} was locked out after 5 wrong tries`;
    case "user.unlocked":
      return `Unlocked ${who}`;
    case "user.login":
      return `Logged in${typeof details.module === "string" ? ` (to open ${moduleName(details.module)})` : ""}`;
    case "tenant.profile_updated": {
      const fields = Object.keys(details).map((k) => k.replace(/_/g, " "));
      return `Changed Business details${fields.length ? ` (${fields.join(", ")})` : ""}`;
    }
    case "tenant.renamed":
      return `Renamed the plant to ${show(details.name)}`;
    case "tenant.created":
      return "PlantOps set up the plant";
    case "tenant.plan_set":
      return "PlantOps changed the plan (modules and limits)";
    case "tenant.updated":
      return details.status === "suspended" ? "PlantOps suspended the plant" : details.status === "active" ? "PlantOps reactivated the plant" : "PlantOps changed the plant's settings";
    case "sku.created":
      return `Added product ${show(details.name)}`;
    case "sku.updated":
      return `Changed product ${show(details.name ?? details.sku_code)}`;
    case "sku.zoho_import":
      return `Imported products from Zoho${details.file ? ` (${show(details.file)})` : ""}`;
    case "board.edit":
      return `Changed a Plant board card for ${show(details.for_date)}: ${quote(details.before)} → ${quote(details.after)}`;
    case "board.remove":
      return `Removed a Plant board card for ${show(details.for_date)}: ${quote(details.text)}`;
    case "board.priority":
      return `Changed a Plant board card's priority for ${show(details.for_date)}: ${show(details.before)} → ${show(details.after)}`;
    case "support.opened":
      return `PlantOps support opened ${moduleName(details.module ?? null)} (read-only)`;
    case "support.activity_viewed":
      return "PlantOps support viewed the Activity log (read-only)";
    default:
      return action;
  }
}
