// Who may do what in Order Capture: ONE table, used by every route and page (docs/ORDER_CAPTURE_PHASE_PLAN.md
// "Who uses it"). Checked on the server every time; the screens only hide buttons the table already refuses.
import { forbidden } from "./http";

/**
 * owner = tenant_admin; desk = Order desk (plant staff are NOT desk: roleWorksIn); viewer = plant staff without Order
 * desk (viewOnlyIn: sees the orders, never amounts, never writes; owner 2026-10-14); delivery = Delivery staff (the
 * Calls tab only, never orders, customers or amounts; docs/CALLS_PHASE_PLAN.md); accounts = Accounts (bills and payments
 * after delivery; orders read-only with amounts; owner 2026-11-06: "only users with Accounts see the Bills section");
 * support = PlantOps, read-only; marketing = Marketing staff (owner, 2026-11-07: customers and their details incl. the
 * mobile, a customer's bills / payments / statement read-only; never orders; GST details and payment terms owner-only).
 * store = a Store keeper (Floor Stock's role) opening Sales for "Purchases received" only: what was bought, never prices,
 * payments, orders or customers (owner, 2026-11-10; pageViewIn in packages/types).
 * A person can hold Order desk AND Accounts (or Marketing staff): `also` adds the other sets of rights.
 */
export type Who = "owner" | "desk" | "viewer" | "delivery" | "accounts" | "marketing" | "store" | "support";

export type Action =
  | "read" // the order list, an order
  | "see_amounts" // rates, line amounts, order totals (everywhere: list, order page, history, WhatsApp text)
  | "copy_list" // tick pending orders and copy them as a WhatsApp message
  | "view_customers" // the customer list
  | "enter" // a new order; change the lines of a pending order
  | "customers" // add a customer, edit name / place, switch off / on
  | "deliver" // Pending -> Delivered
  | "cancel" // Pending -> Cancelled, with a reason
  | "undo_delivered" // Delivered -> Pending, with a reason
  | "add_note" // a note on a saved order, any status (owner 2026-10-14)
  | "rates" // set each product's unit and default rate
  | "view_rates" // see the Rates page (support: read-only)
  | "customer_upload" // CSV upload with preview
  | "view_changes" // Recent changes
  | "export" // CSV
  | "pending_summary" // all pending orders added up: total value, quantity / rate / amount per product
  | "pending_quantities" // the same card with boxes only, no ₹ (owner 2026-12-04: staff who see the Pending list)
  | "consent" // tick / untick "Agreed to WhatsApp reminders" on a customer (read out on the phone)
  | "reminder_pilot" // the WhatsApp reminder pilot page
  | "support_log" // the owner's "Support access" page
  | "calls_view" // the Calls tab: waiting numbers, attended today
  | "calls_attend" // mark a number attended, saving a new caller to the customer list
  | "calls_numbers" // the owner's calls numbers page
  | "view_ignored" // the "Not an order number" list (its labels can be private)
  | "calls_ignore" // add / remove a number on that list
  | "leads_view" // WhatsApp leads: the Leads tab and a lead's page, no amounts (owner 2026-12-09; support reads)
  | "leads_work" // a note on a lead, Not interested, Open again (Make order itself is `enter`)
  | "zoho_import" // bring Zoho's contacts, invoices and payments into the sales ledger (docs/ZOHO_IMPORT_PHASE_PLAN.md)
  | "zoho_match" // the Match screen: link Zoho contacts to customers, or add them as customers
  | "ledger_view" // the Bills section: the plant's Bills / Payments lists, GST invoices to make (amounts)
  | "account_view" // one customer's (or Zoho contact's) page with bills, payments and statement; a bill's page
  | "bill_make" // make a delivered order's bill; the Zoho GST invoice no. on a bill
  | "bill_cancel" // cancel a bill, with a reason
  | "bill_edit" // change a saved bill's details (salesperson, vehicle, reference, terms / due, notes), with a reason (owner 2026-12-05)
  | "payment_receive" // receive a payment from a customer
  | "payment_cancel" // cancel a payment, with a reason
  | "write_off" // write off a customer's unpaid bills (money not coming back), with a reason; no undo (owner, 2026-11-20)
  | "ledger_export" // bills / payments CSV
  | "ledger_totals" // the plant's totals: still due, overdue bills, received (owner 2026-11-06: owner only)
  | "reports" // Reports: sales by item / customer (owner 2026-11-07: owner only; support reads)
  | "answers" // Reports → Plant answers (docs/MORNING_REPORT_PHASE_PLAN.md; owner only, support reads, D5 / D8)
  | "answers_private" // its private cards: salary, attendance, applicants (owner only, never support; D8)
  | "answers_copy" // Copy as WhatsApp message on an answer (owner only; support never copies, D8)
  | "accounts_desk" // Accounts desk: order stages + customer dues, no plant ₹ totals or CSV (owner 2026-11-23; support reads)
  | "payment_promise" // note when a customer said they will pay (owner 2026-11-23); never changes a bill or payment
  | "bill_link_view" // the Link bills to orders list (owner 2026-11-10; support reads)
  | "bill_link" // link an imported Zoho bill to a delivered order, or unlink it with a reason (owner only)
  // customer page Part 2 (docs/CUSTOMER_PAGE_PHASE_PLAN.md, owner 2026-11-07)
  | "customer_edit" // GST details (legal name, treatment, GSTIN, state, billing address) and payment terms; a pasted Maps link
  | "customer_details" // the other customer fields incl. the mobile (with a reason); contact persons
  | "customer_comment" // add a comment on a customer (read with ledger_view)
  | "location_view" // a customer's shop location and the Shop locations search (no amounts)
  | "location_save" // "Save my location here" (standing at the shop)
  | "location_clear" // clear a wrong pin, with a reason
  | "map_view" // the Shop map and By place (docs/SHOP_MAP_PHASE_PLAN.md D2: who already sees shop locations)
  | "locations_check" // Locations to check: pins that look wrong (who may clear a pin, + support)
  | "route" // Plan route: pending orders' shops in a short order, products and quantities only (D5: Delivery staff too)
  // Brands a customer buys (owner, 2026-11-15): New order / Change order list only these brands for the customer
  | "brands_view" // see a customer's "Brands they buy"
  | "brands_set" // change them
  | "customers_bulk" // Select on the customer list: brands / place / payment terms / Drop for many at once
  | "places" // Customers → Places: places in use and look-alike spellings (G4 step 1; owner, support reads)
  | "places_merge" // Merge look-alike spellings into one place (owner only, G4)
  | "places_suggest" // the place list suggested in a customer place box (G4 step 2): whoever types a place
  | "places_add" // add a place to the list (G4-c: owner, Order desk, Accounts, Marketing staff)
  | "places_manage" // start the list, switch a place off / on (owner only, G4 step 2)
  // Drop, the customer app (docs/CUSTOMER_APP_PHASE_PLAN.md Phase 1, owner 2026-11-08)
  | "drop_view" // a customer's Drop card: switch, brands, phones, last login
  | "drop_manage" // switch a shop on / off for Drop, brands shown, Make main phone
  | "drop_phones" // add / remove a shop's extra phones
  | "drop_shops" // the Drop shops list (pilot numbers)
  | "drop_points_view" // the points settings page (support: read-only)
  | "drop_points_settings" // change the points settings
  | "drop_rewards_view" // free boxes asked with points; a shop's points balance
  | "drop_rewards" // add a free box asked to an order, cancel a request (with a reason)
  | "drop_polls_view" // the Drop polls and their results (support: read-only)
  | "drop_polls" // new poll, close a poll early, results CSV
  // Purchases (docs/PURCHASES_PHASE_PLAN.md, owner 2026-11-10): vendors, purchase bills, payments made, with amounts
  | "purchases_view" // the Purchases tab: vendors, purchase bills, payments made, a vendor's page, a bill's page
  | "purchase_import" // bring Zoho's vendors, purchase items, bills and payments made into Purchases
  | "purchase_enter" // add / edit a vendor, record a purchase bill, pay a vendor, correct a payment's mode (owner 2026-11-10: Accounts enters them)
  | "purchase_cancel" // cancel a purchase bill or a payment made, with a reason
  | "purchases_received" // what was bought (date, vendor, item, quantity), no prices: Store keepers too (P5)
  | "payables" // what is owed to vendors, by age (Reports → Payables; P3)
  | "invoice_settings" // GST invoices: number series, formats, signature (owner only; GI1, docs/GST_INVOICE_PHASE_PLAN.md)
  | "invoice_settings_view" // the same settings read-only (support)
  | "invoice_print" // print / PDF a GST tax invoice (whoever sees the bill's page)
  | "gstr1_view" // GSTR-1 month page + Excel / JSON for the CA (GI4, owner 2026-12-08)
  | "gstr1_file" // mark a month as filed with GST (owner only, final)
  | "find_bill" // "Find a bill": any sales or purchase bill by its number (owner 2026-12-05, docs/FIND_BILL_PHASE_PLAN.md)
  // Cash book (docs/CASHBOOK_PHASE_PLAN.md, owner 2026-11-10): the plant's petty cash
  | "cash_view" // the day sheet and the cash book (amounts)
  | "cash_enter" // an expense, staff cash, money in / out
  | "cash_close" // close a day: the cash counted in the box
  | "cash_owner" // start the cash book, categories / vehicles, cancel an entry, correct a close
  | "jar_import" // bring the 20 L customers and what they owe in from the 20 L pending report (cash book C2)
  | "jar_view" // the 20 L tile: what each 20 L customer owes, their 20 L account (owner, 2026-12-19: apart from Sales; Marketing staff read)
  | "jar_payments" // the 20 L payments list
  | "jar_edit" // change anything in 20 L (receive, post, cancel, write off): the owner only, the other 20 L app keeps the transactions (owner, 2026-12-19)
  | "jar_check" // customers with boxes AND 20 L: both accounts side by side
  | "payment_move" // move a payment to the customer's other account (owner only, with a reason)
  | "collection_post" // post a collection line from the cash book onto the customer's account (or turn it down)
  // Books F1 (docs/FINANCIALS_PHASE_PLAN.md, D3 owner 2026-11-28: only the owner enters and sees; support reads, logged)
  | "books_view" // the Books tab (other / repeat expenses, sorting costs) and Reports → Profit & Loss
  // Bluemins Connect 0.8 + 0.9 (owner, 2026-12-18): damaged-box returns, schemes, new shops from the app
  | "returns_view" // the damaged-box requests and their photos (no amounts)
  | "returns_decide" // Replace free / Turn down
  | "schemes_view" // Rates → Schemes (support reads)
  | "schemes" // add a scheme, End now (owner only)
  | "signup_check" // a new shop from the app: Accepted after call / Not a real shop
  | "books_edit"; // add / cancel other expenses, repeat expenses, sort costs into groups, the books start date

export const ACCESS: Record<Action, readonly Who[]> = {
  read: ["owner", "desk", "viewer", "accounts", "support"],
  see_amounts: ["owner", "desk", "accounts", "support"],
  copy_list: ["owner", "desk", "viewer"],
  view_customers: ["owner", "desk", "accounts", "marketing", "support"],
  enter: ["owner", "desk"],
  customers: ["owner", "desk", "marketing"],
  deliver: ["owner", "desk"],
  cancel: ["owner", "desk"],
  undo_delivered: ["owner", "accounts"], // Accounts too (owner, 2026-11-13); refused while the order has an open bill
  add_note: ["owner", "desk"],
  rates: ["owner"],
  view_rates: ["owner", "support"],
  customer_upload: ["owner"],
  view_changes: ["owner", "support"],
  export: ["owner"],
  pending_summary: ["owner"],
  pending_quantities: ["desk", "viewer", "accounts", "support"], // owner has pending_summary (with ₹)
  consent: ["owner", "desk"],
  reminder_pilot: ["owner", "support"],
  support_log: ["owner"],
  calls_view: ["owner", "desk", "delivery", "support"],
  calls_attend: ["owner", "desk", "delivery"],
  calls_numbers: ["owner", "support"],
  view_ignored: ["owner", "support"],
  calls_ignore: ["owner"],
  leads_view: ["owner", "desk", "marketing", "support"], // L2 (owner, 2026-12-09)
  leads_work: ["owner", "desk", "marketing"],
  zoho_import: ["owner"],
  zoho_match: ["owner"],
  ledger_view: ["owner", "accounts", "support"],
  account_view: ["owner", "accounts", "marketing", "support"],
  bill_make: ["owner", "accounts"],
  bill_cancel: ["owner", "accounts"], // Accounts too (owner, 2026-11-13)
  bill_edit: ["owner", "accounts"], // details only, never money; support reads the history (owner, 2026-12-05)
  payment_receive: ["owner", "accounts"],
  payment_cancel: ["owner", "accounts"], // Accounts too (owner, 2026-11-13)
  write_off: ["owner"], // owner only (owner, 2026-11-20); Accounts and support see write-offs

  ledger_export: ["owner"],
  ledger_totals: ["owner", "support"],
  reports: ["owner", "support"],
  answers: ["owner", "support"],
  answers_private: ["owner"],
  answers_copy: ["owner"],
  // Marketing staff: view-only desk (dues, stages if they see orders) + promises; no bills / payments (owner, 2026-12-09)
  accounts_desk: ["owner", "accounts", "marketing", "support"],
  payment_promise: ["owner", "accounts", "marketing"],
  bill_link_view: ["owner", "support"],
  bill_link: ["owner"],
  customer_edit: ["owner"],
  customer_details: ["owner", "marketing"],
  customer_comment: ["owner", "marketing"],
  location_view: ["owner", "desk", "accounts", "delivery", "marketing", "support"],
  location_save: ["owner", "desk", "accounts", "delivery", "marketing"],
  location_clear: ["owner", "desk"],
  map_view: ["owner", "desk", "accounts", "delivery", "marketing", "support"],
  locations_check: ["owner", "desk", "support"],
  route: ["owner", "desk", "viewer", "accounts", "delivery", "support"],
  brands_view: ["owner", "desk", "accounts", "marketing", "support"],
  brands_set: ["owner", "desk"],
  customers_bulk: ["owner"], // change many customers at once (owner only, 2026-11-20)
  places: ["owner", "support"], // Customers → Places (G4 step 1, owner 2026-12-04)
  places_merge: ["owner"], // a merge changes many customers: owner only (G4, 2026-12-04)
  places_suggest: ["owner", "desk", "accounts", "marketing", "delivery", "support"], // names + customer counts, no money
  places_add: ["owner", "desk", "accounts", "marketing"], // G4-c (owner 2026-11-28); Delivery staff keep their spelling
  places_manage: ["owner"], // G4 step 2 (mock-up screen 4: only the owner switches off and merges)
  drop_view: ["owner", "desk", "support"],
  drop_manage: ["owner"],
  drop_phones: ["owner", "desk"],
  drop_shops: ["owner", "support"],
  drop_points_view: ["owner", "support"],
  drop_points_settings: ["owner"],
  drop_rewards_view: ["owner", "desk", "support"],
  drop_rewards: ["owner", "desk"],
  drop_polls_view: ["owner", "support"],
  drop_polls: ["owner"],
  returns_view: ["owner", "desk", "accounts", "support"],
  returns_decide: ["owner", "desk"],
  schemes_view: ["owner", "support"],
  schemes: ["owner"],
  signup_check: ["owner", "desk"],
  purchases_view: ["owner", "accounts", "support"],
  purchase_import: ["owner"],
  purchase_enter: ["owner", "accounts"],
  purchase_cancel: ["owner"],
  purchases_received: ["owner", "accounts", "store", "support"],
  payables: ["owner", "accounts", "support"],
  invoice_settings: ["owner"],
  invoice_settings_view: ["owner", "support"],
  invoice_print: ["owner", "accounts", "marketing", "support"],
  gstr1_view: ["owner", "accounts", "support"],
  gstr1_file: ["owner"],
  find_bill: ["owner", "accounts", "support"], // sales bills (ledger_view) + purchase bills (purchases_view): the same people
  cash_view: ["owner", "accounts", "support"],
  cash_enter: ["owner", "accounts"],
  cash_close: ["owner", "accounts"],
  cash_owner: ["owner"],
  jar_import: ["owner"],
  jar_view: ["owner", "accounts", "marketing", "support"],
  jar_payments: ["owner", "accounts", "support"],
  jar_check: ["owner", "support"],
  jar_edit: ["owner"],
  payment_move: ["owner"],
  collection_post: ["owner", "accounts"],
  books_view: ["owner", "support"],
  books_edit: ["owner"],
};

/** What the user is, for this table. null = no Order Capture rights at all (e.g. a store keeper). */
export interface Actor {
  who: Who | null;
  /** other sets of rights (Order desk + Accounts, + Marketing staff) */
  also?: Who[];
}

export const can = (user: Actor, action: Action) =>
  user.who !== null && (ACCESS[action].includes(user.who) || (user.also ?? []).some((w) => ACCESS[action].includes(w)));

const LEDGER: Action[] = ["ledger_view", "bill_make", "payment_receive"];

/** Throws 403 with a plain message when the table says no. */
export function requireAccess(user: Actor, action: Action) {
  if (can(user, action)) return;
  if (user.who === "support") throw forbidden("PlantOps support view is read-only");
  if (action === "jar_edit") throw forbidden("20 L is view only here: the other 20 L app keeps it. Only the owner can change it.");
  if (action === "cash_owner" || action === "books_view" || action === "books_edit") throw forbidden("Only the plant owner can do this");
  if (user.who === "desk" && LEDGER.includes(action)) throw forbidden("Bills and payments need the Accounts role. Ask the owner.");
  if (user.who === "desk") throw forbidden("Only the plant owner can do this");
  if (user.who === "viewer") throw forbidden("You can view orders only. Order desk or the owner does this.");
  if (user.who === "delivery") throw forbidden("Delivery staff work in Calls only.");
  if (user.who === "store") throw forbidden("Store keepers see purchases received only.");
  if (user.who === "accounts") throw forbidden("Accounts works on bills and payments. Order desk or the owner does this.");
  if (user.who === "marketing") throw forbidden("Marketing staff work on customers. Order desk or the owner does this.");
  throw forbidden("You don't have access to Sales");
}
