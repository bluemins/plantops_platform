import { z } from "zod";

export * from "./gst";

/** Every PlantOps module. Adding a module = add it here + a row in platform.modules (seed). */
export const MODULE_IDS = [
  "lab_records",
  "document_store",
  "floor_stock",
  "complaint_box",
  "order_capture",
  "preventive_mgmt",
  "amc",
  "attendance_salary",
  "job_applications",
  "marketing_contacts",
] as const;
export const ModuleId = z.enum(MODULE_IDS);
export type ModuleId = z.infer<typeof ModuleId>;

/** Roles a plant user can hold. A user may hold several. */
export const ROLE_IDS = [
  "tenant_admin",
  "lab_technician",
  "lab_lead",
  "document_keeper",
  "store_keeper",
  "complaint_desk",
  "order_desk",
  "maintenance_technician",
  "plant_staff",
  "office_staff",
  "supervisor",
  "hr_desk",
  "stock_viewer",
  "document_viewer",
  "order_viewer",
  "delivery_staff",
  "accounts",
  "marketing_staff",
] as const;
export const RoleId = z.enum(ROLE_IDS);
export type RoleId = z.infer<typeof RoleId>;

/** The working module each staff role operates. tenant_admin and plant_staff are not tied to one module. */
export const ROLE_MODULE: Record<Exclude<RoleId, "tenant_admin" | "plant_staff" | ViewRole>, ModuleId> = {
  lab_technician: "lab_records",
  /** a lab technician who can also approve batches, release holds, verify entries and set limits */
  lab_lead: "lab_records",
  /** adds, renews and archives the plant's licences and certificates */
  document_keeper: "document_store",
  store_keeper: "floor_stock",
  /** logs customer complaints and follows them up (resolving and reopening are owner-only) */
  complaint_desk: "complaint_box",
  /** enters orders, marks them delivered or cancelled (rates, customer upload and undo delivered are owner-only) */
  order_desk: "order_capture",
  maintenance_technician: "preventive_mgmt",
  /** Attendance desk: marks IN / OUT for people without a phone, fixes times, gives advances; never sees salaries */
  office_staff: "attendance_salary",
  /** Attendance: the Today board (read-only) and IN / OUT alerts */
  supervisor: "attendance_salary",
  /** Job applications: sees and calls applicants, changes status, adds notes (openings, CSV and Remove now are owner-only) */
  hr_desk: "job_applications",
  /** Order Capture's Calls tab (calls customers back, marks Attended, saves new callers) + Shop locations (v0.45.0); no orders, no amounts */
  delivery_staff: "order_capture",
  /** Order Capture after delivery (owner, 2026-11-06): bills, Make bill, Receive payment, a customer's account; orders read-only */
  accounts: "order_capture",
  /**
   * Sales customers (owner, 2026-11-07): the customer list and pages, adds customers, edits their details incl. the
   * mobile (GST details and payment terms stay owner-only), comments, contact persons, shop location; sees a customer's
   * bills / payments / statement read-only; never orders
   */
  marketing_staff: "order_capture",
};

/**
 * View-only roles (owner, 2026-10-19; docs/VIEW_ROLES_PHASE_PLAN.md): the person opens that one module read-only and
 * never works in it (they are NOT in ROLE_MODULE, so roleWorksIn stays false: never staff, never responsible for a
 * document, never in a module's working-role lists). A Stock viewer sees only the sections the owner picks for them; an
 * Order viewer sees the orders without amounts (like Plant staff).
 */
export type ViewRole = "stock_viewer" | "document_viewer" | "order_viewer";
export const VIEW_ROLE_MODULE: Record<ViewRole, ModuleId> = {
  stock_viewer: "floor_stock",
  document_viewer: "document_store",
  order_viewer: "order_capture",
};
const isViewRole = (role: RoleId): role is ViewRole => role in VIEW_ROLE_MODULE;
/** Does this role give the read-only view of this module? */
export const viewRoleFor = (role: RoleId, moduleId: ModuleId) => isViewRole(role) && VIEW_ROLE_MODULE[role] === moduleId;

/**
 * Modules whose viewers can be ticked for alerts ("Gets alerts", owner 2026-10-19). Not Order Capture: its new-order
 * alert carries the amount, which viewers never see.
 */
export const VIEWER_ALERTS: readonly ModuleId[] = ["floor_stock", "document_store"];

/**
 * Roles that work in a module but never get its alerts by a tick (owner, 2026-11-04; docs/CALLS_PHASE_PLAN.md): Order
 * Capture's other alerts carry amounts, so Delivery staff get only "Customer called", sent to them by name. Marketing staff
 * (owner, 2026-11-07) don't work on orders, so Sales' order alerts are not for them.
 */
export const NO_ALERT_TICK_ROLES: readonly RoleId[] = ["delivery_staff", "marketing_staff"];

/**
 * May someone with this role be ticked for (and receive) this module's alerts? A role that works there, or the module's
 * view role where VIEWER_ALERTS allows it. Owners always get alerts and are handled separately.
 */
export function getsAlertsIn(role: RoleId, moduleId: ModuleId): boolean {
  if (NO_ALERT_TICK_ROLES.includes(role)) return false;
  return roleWorksIn(role, moduleId) || (viewRoleFor(role, moduleId) && VIEWER_ALERTS.includes(moduleId));
}

/**
 * The only modules plant_staff WORKS in (owner, 2026-10-15): Plant staff marks "this person is an employee", so it
 * opens the employment module (own attendance and overtime; salary stays owner-only). Work in any other module needs
 * that module's own role (Store keeper, Document keeper, Complaint desk, ...). A new module is NOT added automatically.
 */
export const PLANT_STAFF_MODULES: readonly ModuleId[] = ["attendance_salary"];

/**
 * Modules whose alerts go to owners only (owner, 2026-10-15): nobody can be ticked for them ("Gets alerts"), and a
 * ticked row is ignored when sending. An event about one person still reaches that person (also_user_ids +
 * only_listed). Attendance: a worker must never see a colleague's attendance.
 */
export const OWNER_ONLY_ALERTS: readonly ModuleId[] = ["attendance_salary"];

/**
 * Modules plant_staff may OPEN but not work in (owner, 2026-10-14): Order Capture shows them the orders (customer,
 * phone, products, quantities) read-only and without amounts. They stay out of roleWorksIn for these modules, so they
 * are never that module's staff, never ticked for its alerts and never in its alert contacts.
 */
export const PLANT_STAFF_VIEW_ONLY: readonly ModuleId[] = ["order_capture"];

/**
 * Does this person have only the read-only view of this module: plant staff in a view-only module, or the module's view
 * role (Stock / Document / Order viewer), and no owner or working role there?
 */
export function viewOnlyIn(roles: readonly RoleId[], moduleId: ModuleId): boolean {
  const viewer = (roles.includes("plant_staff") && PLANT_STAFF_VIEW_ONLY.includes(moduleId)) || roles.some((r) => viewRoleFor(r, moduleId));
  return viewer && !roles.includes("tenant_admin") && !roles.some((r) => roleWorksIn(r, moduleId));
}

/**
 * Roles that may open ANOTHER module for one page only (owner, 2026-11-10; docs/PURCHASES_PHASE_PLAN.md P5): a Store
 * keeper opens Sales for "Purchases received" (date, vendor, item, quantity; never prices, payments, orders or
 * customers). Like a view role, it never works there (roleWorksIn false) and gets none of its alerts.
 */
export const PAGE_VIEW_ROLES: Partial<Record<RoleId, ModuleId>> = { store_keeper: "order_capture" };

/** Does this person open this module only for their one page (and hold no owner, working or view role there)? */
export function pageViewIn(roles: readonly RoleId[], moduleId: ModuleId): boolean {
  return roles.some((r) => PAGE_VIEW_ROLES[r] === moduleId) && !roles.includes("tenant_admin") && !roles.some((r) => roleWorksIn(r, moduleId)) && !viewOnlyIn(roles, moduleId);
}

/**
 * Is this person an employee (tracked in Attendance, paid through Salary, marks their own attendance)? Only Plant
 * staff: Office staff and Supervisors work in Attendance but are tracked only when they also hold Plant staff.
 */
export function isEmployee(roles: readonly RoleId[]): boolean {
  return roles.includes("plant_staff");
}

/**
 * Roles whose launcher tile gets the "desk" view of a module's numbers (owner, 2026-10-17): Attendance's Office staff
 * and Supervisor see the attendance numbers (in now / not marked / no exit), never money.
 */
export const DESK_ROLES: Partial<Record<ModuleId, readonly RoleId[]>> = {
  attendance_salary: ["office_staff", "supervisor"],
  /** Delivery staff see the calls numbers (waiting, calls today), never orders or amounts */
  order_capture: ["delivery_staff"],
};

/**
 * How far back Office staff and Supervisors may add or cancel someone's IN / OUT in Attendance (owner, 2026-11-06):
 * set per person by the owner on Manage users (platform table `fix_days_back`, migration 0022). 0 = today only,
 * 2 = today and the 2 days before. No saved number = the default. Owners have no limit.
 */
export const FIX_DAYS_DEFAULT = 2;
export const FIX_DAYS_MAX = 31;
export const FixDaysBack = z.number().int().min(0).max(FIX_DAYS_MAX);
/** Does this person get a "days back" limit? Office staff or Supervisor, not an owner. */
export function hasFixLimit(roles: readonly RoleId[]) {
  return !roles.includes("tenant_admin") && (roles.includes("office_staff") || roles.includes("supervisor"));
}

/**
 * Does this staff role work in this module? plant_staff works only in PLANT_STAFF_MODULES. tenant_admin is not a
 * working role (owners get the read-only view).
 */
export function roleWorksIn(role: RoleId, moduleId: ModuleId): boolean {
  if (role === "tenant_admin") return false;
  if (role === "plant_staff") return PLANT_STAFF_MODULES.includes(moduleId);
  if (isViewRole(role)) return false;
  return ROLE_MODULE[role] === moduleId;
}

/** Plan limits JSON stored in tenant_plans.limits. A missing limit means "no limit". */
const LimitValues = z.record(z.string(), z.number().int().nonnegative());
export const PlanLimits = z.object({
  platform: z.object({ max_users: z.number().int().positive().optional() }).catchall(z.number()).default({}),
  modules: z.partialRecord(ModuleId, LimitValues).default({}),
});
export type PlanLimits = z.infer<typeof PlanLimits>;

export const TenantPlan = z.object({
  tenant_id: z.uuid(),
  plan_name: z.string().min(1),
  enabled_modules: z.array(ModuleId),
  limits: PlanLimits,
  renews_on: z.string().nullable(),
});
export type TenantPlan = z.infer<typeof TenantPlan>;

export const TOKEN_ISSUER = "plantops-platform";

/** SSO token payload. Contents are fixed by CLAUDE.md - ask before changing. Never put limits in here. */
export const TokenPayload = z.object({
  iss: z.literal(TOKEN_ISSUER),
  aud: ModuleId,
  iat: z.number(),
  exp: z.number(),
  jti: z.uuid(),
  tenant_id: z.uuid(),
  user_id: z.uuid(),
  roles: z.array(RoleId),
  enabled_modules: z.array(ModuleId),
});
export type TokenPayload = z.infer<typeof TokenPayload>;

/** Response of GET /api/m/tenants/:tid/users/:uid/status (module re-check every few minutes). */
export const UserStatus = z.object({
  active: z.boolean(),
  /** shown as "Sign" / "Verified By" in module records; optional so a module keeps working with an older platform */
  display_name: z.string().optional(),
  roles: z.array(RoleId),
  enabled_modules: z.array(ModuleId),
  /** Attendance only, for Office staff / Supervisors: how many days back they may fix (absent = FIX_DAYS_DEFAULT) */
  fix_days_back: FixDaysBack.optional(),
});
export type UserStatus = z.infer<typeof UserStatus>;

// ---------- launcher tile numbers (CLAUDE.md "Launcher tiles") ----------

/**
 * Summary request token: the platform asks a module for a plant's tile numbers. Signed with the same key as
 * the SSO token but a different purpose and no user - it can never be used as a login.
 */
export const SUMMARY_TOKEN_SECONDS = 60;
/**
 * Whose tile asks for numbers: the owner's read-only summary, a working staff member's, or "desk" = a non-owner holding
 * one of DESK_ROLES for that module (docs/ATTENDANCE_ROLES_PHASE_PLAN.md Phase 0 finding 2). A module that doesn't know
 * "desk" treats it like "staff". "viewer" = a view-only person (viewOnlyIn, v0.27.0); a module that doesn't know it
 * treats it like "staff".
 */
/** "reports" (v0.43.0) / "customers" (v0.44.0): the owner's Reports and Customers cards on the dashboard; only Order Capture
 * (Sales) is asked for them. "marketing" (v0.46.0): a Marketing staff tile in Sales (customer numbers, no plant money) */
/** "setup" (v0.93.0): Business details → Setup checklist asks a module which setup steps are done, at MODULE_SETUP_PATH
 * only (docs/SETUP_CHECKLIST_PHASE_PLAN.md); a summary endpoint never gets it. */
/** "activity" (v0.109.0): the owner's Activity log asks a module for its change records, at MODULE_ACTIVITY_PATH only
 * (docs/ACTIVITY_LOG_PHASE_PLAN.md); a summary endpoint never gets it. */
/** "jar" (v0.116.0): the 20 L card (docs/JAR_ACCOUNT_PHASE_PLAN.md): counts of 20 L customers, never money; only Sales is asked. */
export const SummaryView = z.enum(["owner", "staff", "desk", "viewer", "reports", "customers", "marketing", "purchases", "accounts_desk", "jar", "setup", "activity"]);
export type SummaryView = z.infer<typeof SummaryView>;
export const SummaryRequestPayload = z.object({
  iss: z.literal(TOKEN_ISSUER),
  aud: ModuleId,
  iat: z.number(),
  exp: z.number(),
  jti: z.uuid(),
  purpose: z.literal("summary"),
  tenant_id: z.uuid(),
  view: SummaryView,
});
export type SummaryRequestPayload = z.infer<typeof SummaryRequestPayload>;

/** What a module answers at GET <base_url>/api/plantops/summary. */
export const BadgeTone = z.enum(["ok", "info", "warn", "danger"]);
export const ModuleSummary = z.object({
  badges: z.array(z.object({ text: z.string().trim().min(1).max(40), tone: BadgeTone })).max(3),
});
export type ModuleSummary = z.infer<typeof ModuleSummary>;
export const MODULE_SUMMARY_PATH = "/api/plantops/summary";

// ---------- Business details → Setup checklist (docs/SETUP_CHECKLIST_PHASE_PLAN.md, owner 2026-11-29) ----------

/**
 * Each step's status, worked out live from the plant's own data and never stored (SC2). "doing" = partly done (the detail
 * says how much); "waiting" = needs an earlier step first; "unknown" = couldn't be checked just now (another module
 * didn't answer). A module leaves out a step that doesn't apply to the plant.
 */
export const SetupStatus = z.enum(["done", "doing", "todo", "waiting", "unknown"]);
export type SetupStatus = z.infer<typeof SetupStatus>;
/** What a module answers at GET <base_url>/api/plantops/setup (summary request token, view "setup"): counts and yes / no only,
 * never money, names or phones. Labels, reasons and links live in SETUP_STEPS, so a module only names a key. */
export const ModuleSetup = z.object({
  steps: z.array(z.object({ key: z.string().min(1).max(60), status: SetupStatus, detail: z.string().trim().max(120).optional() })).max(60),
});
export type ModuleSetup = z.infer<typeof ModuleSetup>;
export const MODULE_SETUP_PATH = "/api/plantops/setup";

// ---------- Activity log (docs/ACTIVITY_LOG_PHASE_PLAN.md, owner 2026-12-16) ----------

/**
 * One change as a module tells it to the platform's Activity log: when, who (the name the module saved with it, and the
 * PlantOps user id when the module knows it; "Someone" + a user id = the platform fills in the name), what in plain words, and whether it is a cancel / correction / removal
 * (`flag`: shown in red). `link` = a path inside the module. Read live from the module's own append-only records; the
 * platform never stores a copy.
 */
export const ActivityEntry = z.object({
  at: z.iso.datetime({ offset: true }),
  by: z.string().trim().min(1).max(120),
  user_id: z.uuid().nullable(),
  text: z.string().trim().min(1).max(1000),
  flag: z.boolean(),
  reason: z.string().trim().max(500).nullable(),
  link: z.string().startsWith("/").max(300).nullable(),
});
export type ActivityEntry = z.infer<typeof ActivityEntry>;
/** What a module answers at GET <base_url>/api/plantops/activity?from=YYYY-MM-DD&to=YYYY-MM-DD (summary request token,
 * view "activity"); India dates, both included. `more` = there were more than ACTIVITY_MAX_ENTRIES; the newest are sent. */
export const ModuleActivity = z.object({ entries: z.array(ActivityEntry).max(2000), more: z.boolean() });
export type ModuleActivity = z.infer<typeof ModuleActivity>;
export const MODULE_ACTIVITY_PATH = "/api/plantops/activity";
export const ACTIVITY_MAX_DAYS = 31;
export const ACTIVITY_MAX_ENTRIES = 2000;
/** Modules that answer the Activity log, in the order of the page's module chips (release 1 + 2; owner 2026-12-16). */
export const ACTIVITY_MODULES: ModuleId[] = ["order_capture", "attendance_salary", "floor_stock", "lab_records", "document_store", "complaint_box", "job_applications"];
const ACTIVITY_DAY = /^\d{4}-\d{2}-\d{2}$/;
const realDay = (d: string) => ACTIVITY_DAY.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

/** The India dates `from`..`to` (both included) as a time range: from 00:00 IST on `from` to before 00:00 IST the day after `to`. */
export function activityRange(from: string, to: string): { start: Date; end: Date } {
  const start = new Date(`${from}T00:00:00+05:30`);
  const end = new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 24 * 3600 * 1000);
  return { start, end };
}

/** Checks the dates: real days, from ≤ to, at most ACTIVITY_MAX_DAYS days. Null when they are fine, else the message. */
export function activityBadRange(from: string, to: string): string | null {
  if (!realDay(from) || !realDay(to)) return "from and to must be dates (YYYY-MM-DD)";
  if (from > to) return "from must be on or before to";
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days > ACTIVITY_MAX_DAYS) return `at most ${ACTIVITY_MAX_DAYS} days at a time`;
  return null;
}

/** A cancel, correction, removal, undo or write-off: the lines worth checking (red on the page). */
export function isCorrectionAction(action: string): boolean {
  return /(^|[._])(cancel|correct|correction|fix|remove|undo|undelivered|unpaid|unlink|unmatch|edit|write_off|turn_down|withdrawn|reset|cancelled)([._]|$)/.test(action);
}

/** A feature card on the checklist; module null = checked by the platform itself. */
export type SetupFeature = { id: string; title: string; module: ModuleId | null };
export const SETUP_FEATURES: SetupFeature[] = [
  { id: "business", title: "Business details", module: null },
  { id: "books", title: "Books and Profit & Loss", module: "order_capture" },
  { id: "gst", title: "GST bills → Zoho", module: "order_capture" },
  { id: "purchases", title: "Purchases", module: "order_capture" },
  { id: "cash", title: "Cash book", module: "order_capture" },
  { id: "orders", title: "Orders and bills", module: "order_capture" },
];
/** One step: its card, what to do, why it matters, and the screen where it's done (a path in its module, or the platform's). */
export type SetupStep = { feature: string; label: string; why: string; path: string };
export const SETUP_STEPS: Record<string, SetupStep> = {
  // platform (checked by the platform itself)
  "business.address": { feature: "business", label: "Address, city, state and PIN code", why: "Printed on bills and statements", path: "/admin/business" },
  "business.phone": { feature: "business", label: "Plant phone number", why: "Shown to customers on bills and statements", path: "/admin/business" },
  "business.look": { feature: "business", label: "Logo and brand colour", why: "Every screen and the installed app use them", path: "/admin/business" },
  "business.support": { feature: "business", label: "Customer support phone and hours", why: "The WhatsApp bot and the customer app give them to customers", path: "/admin/business" },
  "business.gstin": { feature: "business", label: "Plant GSTIN", why: "Your products carry GST, so GST bills need it", path: "/admin/business" },
  "business.gst_rates": { feature: "business", label: "GST rate on every product", why: "GST bills and the Zoho file take the rate from the product", path: "/admin/business" },
  "business.push": { feature: "business", label: "Phone alerts on for every owner", why: "Hold, low stock and the morning report reach you on the phone", path: "/notifications" },
  // Sales: Books (docs/FINANCIALS_PHASE_PLAN.md)
  "books.start": { feature: "books", label: "Books start date", why: "The Profit & Loss counts from this day", path: "/books" },
  "books.sort": { feature: "books", label: "Sort your costs into groups", why: "Costs not sorted show as \"Not sorted yet\" in the Profit & Loss", path: "/books/sort" },
  "books.bank_opening": { feature: "books", label: "Each bank account with its balance on the day before the books start", why: "The starting point for every bank balance", path: "/books/bank" },
  "books.bank_months": { feature: "books", label: "Month-end bank balances from the statements", why: "Shows money in the bank month by month", path: "/books/bank" },
  "books.repeat": { feature: "books", label: "Repeat expenses (rent, internet, loan EMI)", why: "Monthly costs paid from the bank are otherwise missing", path: "/books" },
  "books.power": { feature: "books", label: "Electricity bill for every month", why: "A month without power cost makes that month's profit too high", path: "/books" },
  "books.stock_prices": { feature: "books", label: "A price for every counted stock item", why: "Items without a price are left out of the stock value", path: "/books/stock" },
  "books.opening_stock": { feature: "books", label: "Opening stock on the books start date", why: "The first month's cost of goods needs it", path: "/books/stock/value" },
  "books.salary": { feature: "books", label: "Salary marked paid in Attendance for every month", why: "A month without paid salary shows a blank profit", path: "/reports/pl" },
  // Sales: GST bills → Zoho
  "gst.salesperson": { feature: "gst", label: "Salesperson on GST invoices", why: "Zoho's import needs a salesperson on every GST invoice", path: "/rates" },
  "gst.waiting": { feature: "gst", label: "GST invoices sent to Zoho", why: "A GST bill isn't a tax invoice until it's made in Zoho", path: "/bills/gst" },
  // Sales: Purchases
  "purchases.gst_tick": { feature: "purchases", label: "\"GST bill\" ticked on bills from GST vendors", why: "Reports and the GST check count only ticked bills", path: "/purchases" },
  // Sales: Cash book
  "cash.started": { feature: "cash", label: "Cash book started with the cash counted", why: "Every day's expected cash starts from it", path: "/cash" },
  "cash.vehicles": { feature: "cash", label: "Vehicles added", why: "Van reports pick the vehicle", path: "/cash/settings" },
  "cash.jar_month": { feature: "cash", label: "Last month's 20 L month update", why: "20 L customers' dues come from the monthly report", path: "/jar/month" },
  // Sales: Orders and bills
  "orders.unbilled": { feature: "orders", label: "Every delivered order has a bill", why: "A delivered order without a bill isn't counted as owed", path: "/accounts" },
};

/** GET /api/m/tenants/:tid/branding - what a module needs to show the plant's look. */
export const TenantBranding = z.object({
  tenant_id: z.uuid(),
  name: z.string(),
  brand_color: z.string().nullable(),
  /** platform path; fetch it with module credentials */
  logo_url: z.string().nullable(),
  /** the plant code (Job applications builds the plant's public link from it); optional for an older platform */
  code: z.string().optional(),
  /** Business details → customer support phone / hours (v0.28.1); null until filled, absent from an older platform */
  support_phone: z.string().nullable().optional(),
  support_hours: z.string().nullable().optional(),
  /** Business details → the plant's GSTIN (v0.41.0; its first two digits = the plant's GST state); null until filled */
  gstin: z.string().nullable().optional(),
  /** Business details → address, city, state, PIN code, phone (v0.104.0: Sales prints them on GST tax invoices) */
  address: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  pincode: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
});
export type TenantBranding = z.infer<typeof TenantBranding>;

/**
 * GET /api/m/plants/by-code/:code (Job applications and Document Store only): which plant a public page belongs to (the
 * job page; the public documents for the plant's website). Only an active plant with the asking module switched on;
 * nothing else about it.
 */
export const PublicPlant = z.object({ tenant_id: z.uuid(), name: z.string() });
export type PublicPlant = z.infer<typeof PublicPlant>;

/**
 * GET /api/m/tenants/:tid/alert-contacts - active owners plus users holding one of the calling module's
 * roles, for alerts (e.g. WhatsApp on a failed lab test). The module picks whom to alert.
 */
export const AlertContact = z.object({
  user_id: z.uuid(),
  display_name: z.string(),
  phone: z.string().nullable(),
  /** for email reminders (Document Store); optional so a module keeps working with an older platform */
  email: z.string().nullable().optional(),
  roles: z.array(RoleId),
});
export type AlertContact = z.infer<typeof AlertContact>;

/**
 * POST /api/m/tenants/:tid/notifications - a module reports an event; the PLATFORM decides who receives it: the
 * plant's active owners + the people the owner ticked for this module + also_user_ids, each checked (active, this
 * plant, works in the module), minus exclude_user_id. Shown in the bell and, at level "push", on installed phones.
 * The same module + dedupe_key is stored once per person, so a retry is safe. CLAUDE.md "Notifications".
 */
export const NotificationInput = z.object({
  /** e.g. "floor_stock.count_saved" */
  kind: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().max(300).default(""),
  /** a path inside the module ("/day/2026-10-11"); the platform opens it through /sso/start */
  link: z
    .string()
    .max(500)
    .regex(/^\/(?!\/)[^\s\\]*$/, "must be a path inside the module")
    .nullable()
    .default(null),
  /** "push": phone + bell; "bell": launcher list only */
  level: z.enum(["push", "bell"]).default("push"),
  dedupe_key: z.string().trim().min(1).max(200),
  /** whoever did it - they are not notified about their own action */
  exclude_user_id: z.uuid().nullable().optional(),
  /** people the event is about (e.g. the technician whose batch was approved); checked like everyone else */
  also_user_ids: z.array(z.uuid()).max(20).optional(),
  /** only also_user_ids, nobody else (e.g. "you are now responsible for …"); each is still checked */
  only_listed: z.boolean().optional(),
  /**
   * leave out people whose only link to the module is its view role (Floor Stock sends Stock viewers their own version,
   * limited to their sections)
   */
  no_viewers: z.boolean().optional(),
  /** each also_user_ids person must also be ticked for this module ("Gets alerts") and allowed its alerts (getsAlertsIn) */
  if_ticked: z.boolean().optional(),
});
export type NotificationInput = z.input<typeof NotificationInput>;
export const NotificationResult = z.object({ recipients: z.number().int(), created: z.number().int() });
export type NotificationResult = z.infer<typeof NotificationResult>;

/**
 * Every notification kind people can configure (N4): its module (null = PlantOps itself), a plain label for the
 * settings screen, `urgent` - always phone + bell and can't be changed (decided 2026-10-11) - and `bellOnly` - never
 * on phones anyway, so the only choice is bell or off. `aboutYou` - sent to the person it is about; in an
 * OWNER_ONLY_ALERTS module these are the only kinds a non-owner can receive.
 * A kind not listed here can't be configured and is always delivered as sent.
 */
export const NOTIFICATION_KINDS: Record<
  string,
  {
    module: ModuleId | null;
    label: string;
    urgent?: true;
    bellOnly?: true;
    aboutYou?: true;
    /** non-owners holding one of these roles receive it (Attendance's Supervisor, Order Capture's Delivery staff); only they see it in settings */
    roles?: readonly RoleId[];
    /** owners never receive it (Attendance's every-scan bell goes to supervisors only) */
    noOwners?: true;
  }
> = {
  "floor_stock.count_saved": { module: "floor_stock", label: "Stock count saved" },
  "floor_stock.count_corrected": { module: "floor_stock", label: "Stock count corrected" },
  "floor_stock.low_stock": { module: "floor_stock", label: "Low stock" },
  "floor_stock.count_check": { module: "floor_stock", label: "Check the count" },
  "floor_stock.count_missing": { module: "floor_stock", label: "Today's count not done (evening)" },
  "floor_stock.setup_changed": { module: "floor_stock", label: "Sections & items changed by staff", bellOnly: true },
  // Machine log (owner, 2026-12-06): owners only (only_listed to the plant's owners), bell only
  "floor_stock.machine_logged": { module: "floor_stock", label: "Machine log: filter / inkjet change logged", bellOnly: true, roles: ["tenant_admin"] },
  "floor_stock.machine_due": { module: "floor_stock", label: "Machine log: a change is due", bellOnly: true, roles: ["tenant_admin"] },
  "lab_records.batch_held": { module: "lab_records", label: "Batch ON HOLD (failed test)", urgent: true },
  "lab_records.form_failed": { module: "lab_records", label: "Form 3 / Form 4 FAIL", urgent: true },
  "lab_records.batch_ready": { module: "lab_records", label: "Batch ready for approval" },
  "lab_records.batch_approved": { module: "lab_records", label: "Batch approved" },
  "lab_records.batch_rejected": { module: "lab_records", label: "Batch rejected" },
  "lab_records.entry_corrected": { module: "lab_records", label: "Result corrected", bellOnly: true },
  "lab_records.daily_reminder": { module: "lab_records", label: "Morning reminder (holds, Form 1)" },
  "lab_records.no_tests_today": { module: "lab_records", label: "No lab tests today (evening)" },
  "document_store.expiry": { module: "document_store", label: "Document expiring / expired", urgent: true },
  "document_store.responsible": { module: "document_store", label: "You are made responsible for a document" },
  "document_store.added": { module: "document_store", label: "New document added", bellOnly: true },
  "document_store.renewed": { module: "document_store", label: "Document renewed", bellOnly: true },
  "document_store.storage": { module: "document_store", label: "Document storage nearly full" },
  "complaint_box.new": { module: "complaint_box", label: "New complaint" },
  "complaint_box.resolved": { module: "complaint_box", label: "Your complaint resolved" },
  "complaint_box.reopened": { module: "complaint_box", label: "Complaint reopened" },
  "complaint_box.still_open": { module: "complaint_box", label: "Complaint still open (reminder)" },
  "complaint_box.updated": { module: "complaint_box", label: "Note added / in progress", bellOnly: true },
  "complaint_box.storage": { module: "complaint_box", label: "Complaint Box storage nearly full" },
  "order_capture.new": { module: "order_capture", label: "New order" },
  "order_capture.delivered": { module: "order_capture", label: "Your order delivered", bellOnly: true },
  "order_capture.cancelled": { module: "order_capture", label: "Order cancelled", bellOnly: true },
  "order_capture.note": { module: "order_capture", label: "Note added to an order", bellOnly: true },
  "order_capture.feedback_low": { module: "order_capture", label: "Unhappy customer on WhatsApp" },
  "order_capture.handoff": { module: "order_capture", label: "WhatsApp customer asks for a person" },
  "order_capture.lead": { module: "order_capture", label: "WhatsApp lead (not an order yet)" },
  "order_capture.return_request": { module: "order_capture", label: "Damaged boxes reported in the customer app" },
  "order_capture.app_signup": { module: "order_capture", label: "New shop signed up in the customer app" },
  "order_capture.reminder_failed": { module: "order_capture", label: "WhatsApp reminders stopped (Twilio refused)" },
  "order_capture.call": { module: "order_capture", label: "Customer called", roles: ["delivery_staff"], noOwners: true },
  "order_capture.payment": { module: "order_capture", label: "Payment received", bellOnly: true },
  "order_capture.bill_cancelled": { module: "order_capture", label: "Bill cancelled", bellOnly: true },
  "order_capture.bill_edited": { module: "order_capture", label: "Bill details changed", bellOnly: true },
  "order_capture.payment_cancelled": { module: "order_capture", label: "Payment cancelled", bellOnly: true },
  "order_capture.purchase_bill": { module: "order_capture", label: "Purchase bill recorded", bellOnly: true },
  "order_capture.vendor_payment": { module: "order_capture", label: "Payment made to a vendor", bellOnly: true },
  "order_capture.purchase_cancelled": { module: "order_capture", label: "Purchase bill or vendor payment cancelled", bellOnly: true },
  "order_capture.cash_closed": { module: "order_capture", label: "Cash book: day closed (cash in hand)", bellOnly: true },
  "order_capture.cash_short": { module: "order_capture", label: "Cash book: count short or extra" },
  "order_capture.cash_expense": { module: "order_capture", label: "Cash book: big expense" },
  "order_capture.cash_not_closed": { module: "order_capture", label: "Cash book: a day not closed" },
  "order_capture.cash_advance_failed": { module: "order_capture", label: "Cash book: an advance didn't reach Attendance", bellOnly: true },
  "order_capture.drop_redeem": { module: "order_capture", label: "Customer app: a shop asked for a free box (points)" },
  "order_capture.drop_push_failed": { module: "order_capture", label: "Customer app: pushes to shops' phones are failing", bellOnly: true },
  // owners only (sent with only_listed to the plant's owners): the evening Day report (owner, 2026-11-16)
  "order_capture.day_report": { module: "order_capture", label: "Day report (evening)", roles: ["tenant_admin"] },
  // owners only (only_listed to the plant's owners): the 8:30 am morning report, Plant answers Phase 5 (owner, 2026-11-28)
  "order_capture.morning_report": { module: "order_capture", label: "Morning report (8:30 am)", roles: ["tenant_admin"] },
  "attendance_salary.corrected": { module: "attendance_salary", label: "Your attendance was changed", aboutYou: true },
  "attendance_salary.outside": { module: "attendance_salary", label: "Mark refused: outside the plant", bellOnly: true },
  "attendance_salary.no_exit": { module: "attendance_salary", label: "People who didn't mark OUT (morning)", bellOnly: true },
  "attendance_salary.salary_review": { module: "attendance_salary", label: "Month-end salary review" },
  "attendance_salary.salary_paid": { module: "attendance_salary", label: "Your salary is paid", aboutYou: true },
  "attendance_salary.claim_new": { module: "attendance_salary", label: "New claim (field duty / expense)" },
  "attendance_salary.claim_decided": { module: "attendance_salary", label: "Your claim approved / not approved", aboutYou: true },
  "attendance_salary.storage": { module: "attendance_salary", label: "Attendance storage nearly full" },
  "attendance_salary.advance_given": { module: "attendance_salary", label: "Advance given by Office staff" },
  "attendance_salary.desk_fix": { module: "attendance_salary", label: "Attendance changed by Office staff", bellOnly: true },
  "attendance_salary.scan": { module: "attendance_salary", label: "Someone marked IN / OUT", bellOnly: true, roles: ["supervisor"], noOwners: true },
  "attendance_salary.not_marked": { module: "attendance_salary", label: "People not marked (morning)", roles: ["supervisor"] },
  "attendance_salary.field_not_ended": { module: "attendance_salary", label: "A field day was not ended (morning)", bellOnly: true },
  "job_applications.new": { module: "job_applications", label: "New job application", bellOnly: true },
  "job_applications.storage": { module: "job_applications", label: "Job applications storage nearly full" },
  "platform.user_locked": { module: null, label: "Someone locked out", urgent: true },
  "platform.support_opened": { module: null, label: "PlantOps support viewed your data", bellOnly: true },
  "platform.module_on": { module: null, label: "Module switched on" },
  "platform.module_off": { module: null, label: "Module switched off", bellOnly: true },
  "platform.plan_changed": { module: null, label: "Plan updated", bellOnly: true },
  "platform.plan_renewal": { module: null, label: "Plan renewal coming up" },
};
export const NotificationMode = z.enum(["push", "bell", "off"]);
export type NotificationMode = z.infer<typeof NotificationMode>;

/** GET /api/m/tenants/:tid/skus - the plant's products. Modules store sku_id as a plain reference. */
export const TenantSku = z.object({
  id: z.uuid(),
  name: z.string(),
  sku_code: z.string().nullable(),
  /** size of ONE bottle/jar */
  volume_ml: z.number().int(),
  /** 1 = single unit; e.g. 24 for a case of 24 */
  units_per_pack: z.number().int(),
  pack_type: z.string(),
  status: z.enum(["active", "inactive"]),
  /** HSN code (from Zoho Items, v0.37.0); optional so modules still read older answers */
  hsn: z.string().nullable().optional(),
  /** GST rate in percent, set by the owner on Products (v0.41.0); null = not set; absent from an older platform */
  gst_rate: z.number().nullable().optional(),
});
export type TenantSku = z.infer<typeof TenantSku>;

// ---------- support view (CLAUDE.md "Support token") ----------

/**
 * super_admin opens one plant's module data READ-ONLY. Same signing key as the SSO token, but a `purpose`
 * and no user/roles, so it can never be used as a login. Modules accept it only via verifySupportToken,
 * refuse every write with it and log each view where the plant owner can see it.
 */
export const SUPPORT_TOKEN_SECONDS = 15 * 60;
export const SupportTokenPayload = z.object({
  iss: z.literal(TOKEN_ISSUER),
  aud: ModuleId,
  iat: z.number(),
  exp: z.number(),
  jti: z.uuid(),
  purpose: z.literal("support"),
  tenant_id: z.uuid(),
  super_admin_id: z.uuid(),
  read_only: z.literal(true),
});
export type SupportTokenPayload = z.infer<typeof SupportTokenPayload>;

// ---------- module-to-module lookups (docs/FIELD_DAY_PHASE_PLAN.md "the lookup ticket") ----------

/** What one module may ask of another, server to server. */
export const LookupScope = z.enum(["customers", "customer_location", "salary_totals", "day_report", "stock_levels", "stock_answers", "stock_quantities"]);
export type LookupScope = z.infer<typeof LookupScope>;
/**
 * The only module pairs that may ask each other anything: from → to → scopes. Attendance's field day log reads Sales'
 * customer list (name / place only) and saves a shop's location from a field visit. Sales' Business charts read
 * Attendance's salary totals per month and per day (owner 2026-11-16: totals only, never a name or a person's pay).
 * Sales' Day report (owner only, owner 2026-11-16) reads one day's counts from Floor Stock, Attendance (never money),
 * Complaint Box and Job applications. Anything not listed is refused.
 */
export const LOOKUPS: Partial<Record<ModuleId, Partial<Record<ModuleId, readonly LookupScope[]>>>> = {
  attendance_salary: { order_capture: ["customers", "customer_location"] },
  order_capture: {
    attendance_salary: ["salary_totals", "day_report"],
    // stock_levels: Plant answers O1 (owner 2026-11-28): the last count's finished-goods closing stock per product
    // stock_answers: Plant answers S1–S4 + the morning report (owner 2026-11-28, P4-a): count status, materials not
    // updated, Can make and days of stock. Counts only: no money, no phones
    // stock_quantities: Books F2 (owner 2026-11-28, F2-j): items, Contents, recipes, closing on dates, production in a
    // period, for stock value and the cost of one box. Counts only: Sales keeps the prices
    floor_stock: ["day_report", "stock_levels", "stock_answers", "stock_quantities"],
    complaint_box: ["day_report"],
    job_applications: ["day_report"],
  },
};

/**
 * One module's part of Sales' Day report (GET /api/plantops/day-report?date=YYYY-MM-DD with a `day_report` lookup
 * ticket). The module writes its own wording; Sales only shows it. Nothing is stored.
 */
export const DayReportTone = z.enum(["ok", "warn", "bad"]);
export const DayReportPart = z.object({
  /** one line for the section's header, e.g. "Counted 6:40 pm · 2 low" */
  summary: z.string().max(100),
  tone: DayReportTone.optional(),
  rows: z.array(z.object({ label: z.string().max(100), value: z.string().max(300), tone: DayReportTone.optional() })).max(60),
  /** things the owner should act on: shown in "Needs you" at the top */
  attention: z.array(z.string().max(200)).max(8),
});
export type DayReportPart = z.infer<typeof DayReportPart>;
/**
 * Floor Stock's last count for Sales' Plant answers (GET /api/plantops/stock-levels with a `stock_levels` lookup ticket):
 * the closing stock of each finished product linked to a PlantOps product, as counted. Counts only, no money, no names
 * of people. `counted_on` null = no count yet. Nothing is stored.
 */
export const StockLevels = z.object({
  counted_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  counted_at: z.string().nullable(),
  items: z.array(z.object({ sku_id: z.uuid(), name: z.string().max(120), unit: z.string().max(40), closing: z.number() })).max(500),
});
export type StockLevels = z.infer<typeof StockLevels>;
/**
 * Floor Stock's stock facts for Sales' Plant answers S1–S4 and the morning report (GET /api/plantops/stock-answers with
 * a `stock_answers` lookup ticket, owner 2026-11-28). Counts only: no money, no phone numbers; `by` is the name of whoever
 * counted. `days` = yesterday's and today's count day (today first counts from 5 am IST). Days of stock are "about", at the
 * rate of the last 28 days. Nothing is stored.
 */
const YMD = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const StockAnswers = z.object({
  count_day: YMD,
  days: z
    .array(
      z.object({
        date: YMD,
        done: z.boolean(),
        counted_at: z.string().nullable(),
        by: z.string().max(100).nullable(),
        corrections: z.number().int().min(0),
        not_updated: z.array(z.object({ name: z.string().max(120), unit: z.string().max(40), closing: z.number(), expected: z.number().nullable(), also: z.array(z.string().max(120)).max(10) })).max(200),
      }),
    )
    .max(2),
  last_counted_on: YMD.nullable(),
  history: z.object({ counted_days: z.number().int().min(0), from: YMD.nullable(), to: YMD.nullable(), enough: z.boolean() }),
  products: z
    .array(
      z.object({
        sku_id: z.uuid().nullable(),
        item_id: z.uuid(),
        name: z.string().max(120),
        unit: z.string().max(40),
        closing: z.number().nullable(),
        can_make: z.object({ state: z.enum(["ok", "no_recipe", "problem"]), boxes: z.number().nullable(), bottles: z.number().nullable(), limiting: z.array(z.string().max(120)).max(20), problems: z.array(z.string().max(200)).max(20) }),
        sold_per_day: z.number().nullable(),
        days_of_stock: z.number().nullable(),
        why: z.enum(["ok", "not_sold", "not_enough_history", "not_counted"]),
      }),
    )
    .max(300),
  materials: z
    .array(
      z.object({
        item_id: z.uuid(),
        name: z.string().max(120),
        unit: z.string().max(40),
        closing: z.number().nullable(),
        per_day: z.number().nullable(),
        days_left: z.number().nullable(),
        why: z.enum(["ok", "no_recipe", "not_used", "not_enough_history", "not_counted", "measure"]),
      }),
    )
    .max(500),
});
export type StockAnswers = z.infer<typeof StockAnswers>;
/**
 * Floor Stock's quantities for Sales' Books F2 (GET /api/plantops/stock-quantities?on=<dates>&from=&to= with a
 * `stock_quantities` lookup ticket, owner 2026-11-28): every item with its section kind, unit, Contents and recipe (what
 * one bottle needs, bottles per box), the latest count version on or before each asked date (closing + second number),
 * and production per item from `from` to `to`. Counts only: no money (prices stay in Sales). Nothing is stored.
 */
const MEASURE = z.enum(["pcs", "g", "kg", "ml", "L", "m"]);
export const StockQuantities = z.object({
  items: z
    .array(
      z.object({
        item_id: z.uuid(),
        name: z.string().max(120),
        section: z.string().max(80),
        kind: z.enum(["finished", "stock"]),
        unit: z.string().max(40),
        second_unit: z.string().max(40).nullable(),
        sku_id: z.uuid().nullable(),
        active: z.boolean(),
        content: z.object({ qty: z.number(), measure: MEASURE, second_is_pieces: z.boolean(), damage_pct: z.number() }).nullable(),
        recipe: z.object({ per_box: z.number().nullable(), lines: z.array(z.object({ material_item_id: z.uuid(), qty: z.number(), measure: MEASURE })).max(50) }).nullable(),
      }),
    )
    .max(1000),
  stocks: z
    .array(
      z.object({
        asked: YMD,
        counted_on: YMD.nullable(),
        closing: z.array(z.object({ item_id: z.uuid(), qty: z.number(), second: z.number().nullable() })).max(1000),
      }),
    )
    .max(40),
  production: z.object({ from: YMD.nullable(), to: YMD.nullable(), counted_days: z.number().int().min(0), items: z.array(z.object({ item_id: z.uuid(), qty: z.number() })).max(1000) }),
});
export type StockQuantities = z.infer<typeof StockQuantities>;
export function lookupAllowed(from: ModuleId, to: ModuleId, scope: LookupScope): boolean {
  return LOOKUPS[from]?.[to]?.includes(scope) ?? false;
}
export const LOOKUP_TOKEN_SECONDS = 60;
/** A 60-second platform-signed ticket for one plant, one scope, one target module. Never a login. */
export const LookupTicketPayload = z.object({
  iss: z.literal(TOKEN_ISSUER),
  aud: ModuleId,
  iat: z.number(),
  exp: z.number(),
  jti: z.uuid(),
  purpose: z.literal("lookup"),
  tenant_id: z.uuid(),
  from: ModuleId,
  scope: LookupScope,
});
export type LookupTicketPayload = z.infer<typeof LookupTicketPayload>;
/** POST /api/m/tenants/:tid/lookup-ticket { to, scope } */
export const LookupTicketRequest = z.object({ to: ModuleId, scope: LookupScope }).strict();
/** The ticket and the target module's address (its registered base URL). */
export const LookupTicketAnswer = z.object({ ticket: z.string().min(1), url: z.string().url() });
export type LookupTicketAnswer = z.infer<typeof LookupTicketAnswer>;

// ---------- error log (STABILITY_PLAN B-09) ----------

/**
 * One server error, as a module sends it to the platform (POST /api/m/errors) and as the platform records its own.
 * Only where and what went wrong: never form contents, query strings, cookies, phone numbers or money. The app is
 * never in it: the platform takes it from the module's credentials.
 */
export const ErrorReport = z.object({
  method: z.string().regex(/^[A-Z]{1,10}$/),
  /** path only, no query string */
  path: z.string().min(1).max(300).regex(/^\/[^?#\s]*$/),
  /** api = a JSON route, page = a screen, action = a server action, proxy = the module's proxy */
  kind: z.enum(["api", "page", "action", "proxy"]),
  message: z.string().min(1).max(500),
  stack: z.string().max(2000).nullable().default(null),
  tenant_id: z.uuid().nullable().default(null),
  user_id: z.uuid().nullable().default(null),
});
export type ErrorReport = z.infer<typeof ErrorReport>;

const longDigits = /\d{7,}/g; // phone numbers, account numbers: never kept, even inside an error message
const clean = (s: string, max: number) => s.replace(longDigits, "#######").slice(0, max);

/**
 * Turns a caught error into an ErrorReport: the path without its query string, the message cut to 500 characters,
 * the first 12 lines of the code trace, and long digit runs (phones) blanked out.
 */
export function buildErrorReport(
  err: unknown,
  where: { method: string; path: string; kind: ErrorReport["kind"]; tenant_id?: string | null; user_id?: string | null },
): ErrorReport {
  const e = err instanceof Error ? err : null;
  const message = clean((e ? `${e.name === "Error" ? "" : `${e.name}: `}${e.message}` : String(err)).trim() || "(no message)", 500);
  const stack = e?.stack ? clean(e.stack.split("\n").slice(1, 13).map((l) => l.trim()).join("\n"), 2000) || null : null;
  const path = (where.path.split(/[?#]/)[0] || "/").replace(/\s/g, "").slice(0, 300);
  const method = /^[A-Z]{1,10}$/.test(where.method.toUpperCase()) ? where.method.toUpperCase() : "GET";
  const uuid = (v: string | null | undefined) => (v && z.uuid().safeParse(v).success ? v : null);
  return {
    method,
    path: path.startsWith("/") ? path : `/${path}`,
    kind: where.kind,
    message,
    stack,
    tenant_id: uuid(where.tenant_id),
    user_id: uuid(where.user_id),
  };
}
