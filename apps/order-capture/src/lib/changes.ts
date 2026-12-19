// "Recent changes": audit rows in plain words for the owner ("Rates: 500ml unit box → case").
import { NOT_REASON_TEXT } from "./leads";
import { rateText } from "./rates";
import { BUSINESS_WORD, type BusinessType } from "./business-type";

const NOT_INTERESTED: Record<string, string> = NOT_REASON_TEXT;

type Change = { from: unknown; to: unknown };
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const phone = (v: unknown) => (typeof v === "string" && v.length === 10 ? `${v.slice(0, 5)} ${v.slice(5)}` : show(v));
const plural = (n: unknown, word: string) => `${show(n)} ${word}${n === 1 ? "" : "s"}`;

/** One audit row as a sentence. */
/** " (field visit, ±8 m)", " from a Maps link", " (±12 m)" */
export function locationHow(d: Record<string, unknown>): string {
  const acc = typeof d.accuracy_m === "number" ? `±${d.accuracy_m} m` : null;
  if (d.source === "map_link") return " from a Maps link";
  if (d.source === "field_visit") return ` (field visit${acc ? `, ${acc}` : ""})`;
  return acc ? ` (${acc})` : "";
}

export function describeChange(action: string, details: Record<string, unknown>): string {
  const changes = (details.changes ?? {}) as Record<string, Change>;
  switch (action) {
    case "rates.set": {
      const list = (details.rates ?? []) as { product: string; unit?: Change; rate?: Change; brand?: Change }[];
      const parts = list.map((r) => {
        const bits: string[] = [];
        if (r.unit) bits.push(`unit ${show(r.unit.from)} → ${show(r.unit.to)}`);
        if (r.rate) bits.push(`rate ${rateText(r.rate.from as string | null)} → ${rateText(r.rate.to as string | null)}`);
        if (r.brand) bits.push(`brand ${r.brand.from === "" ? "none" : show(r.brand.from)} → ${r.brand.to === "" ? "none" : show(r.brand.to)}`);
        return `${r.product}: ${bits.join(", ")}`;
      });
      return `Rates changed. ${parts.join("; ")}`;
    }
    case "customer.add":
      return `Added customer ${show(details.name)}, ${show(details.place)} (${phone(details.phone)})${details.from === "call" ? " from a phone call" : ""}${details.from_app ? ": signed up in the customer app" : ""}`;
    case "customer.app_profile":
      return `Shop profile from the customer app: ${show(details.name)}, ${show(details.business)}, ${show(details.place)} (contact ${show(details.contact)})${details.filled ? "; filled in the customer" : ""}`;
    case "customer.app_type":
      return `Kind of business from the customer app: ${show(details.business)}`;
    case "signup.accept":
      return `New shop from the customer app accepted after a call: ${show(details.name)}, ${show(details.place)}`;
    case "signup.reject": {
      const c = (details.cancelled ?? []) as string[];
      return `Not a real shop: ${show(details.name)}, ${show(details.place)} switched off (${show(details.reason)})${c.length ? `; cancelled ${c.join(", ")}` : ""}`;
    }
    case "return.request":
      return `Damaged boxes reported in the customer app: ${show(details.ref)}, ${show(details.name)}, ${`${show(details.boxes)} ${details.boxes === 1 ? "box" : "boxes"}`} of ${show(details.product)} from ${show(details.order)}`;
    case "return.replace":
      return `Damaged boxes ${show(details.ref)} (${show(details.name)}): ${show(details.boxes)} free ${details.order ? `added to ${show(details.order)}` : "on their next order"}`;
    case "return.decline":
      return `Damaged boxes ${show(details.ref)} (${show(details.name)}) turned down: ${show(details.reason)}`;
    case "scheme.add":
      return `Scheme added: ${show(details.product)}, every ${show(details.every)} get ${show(details.free)} free, ${show(details.from)} to ${show(details.till)}${Array.isArray(details.types) ? `, for ${(details.types as string[]).map((t) => BUSINESS_WORD[t as BusinessType] ?? t).join(", ")}` : ""}`;
    case "scheme.end":
      return `Scheme ended now: ${show(details.product)} (every ${show(details.every)} get ${show(details.free)} free)`;
    case "lead.order":
      return `WhatsApp lead ${show(details.ref)}: order ${show(details.order)} made from it`;
    case "lead.note":
      return `WhatsApp lead ${show(details.ref)}: note "${show(details.text)}"`;
    case "lead.not_interested":
      return `WhatsApp lead ${show(details.ref)}: not interested (${show(NOT_INTERESTED[String(details.reason)] ?? details.reason)}${details.text ? `: ${show(details.text)}` : ""})`;
    case "lead.reopen":
      return `WhatsApp lead ${show(details.ref)}: opened again`;
    case "place.start":
      return `Place list started with ${plural(details.count, "place")}`;
    case "place.add":
      return `Place added to the list: ${show(details.place)}`;
    case "place.off":
      return `Place switched off: ${show(details.place)} (no longer suggested; customers keep it)`;
    case "place.on":
      return `Place switched back on: ${show(details.place)}`;
    case "customer.brands": {
      const list = (details.brands ?? []) as string[];
      return `Brands ${show(details.name)} buys: ${list.length ? list.join(", ") : "every brand"}`;
    }
    case "drop.switch":
      return `Customer app ${details.enabled ? "switched on" : "switched off"} for ${show(details.name)}`;
    case "drop.brands": {
      const list = (details.brands ?? []) as string[];
      return `Customer app brands for ${show(details.name)}: ${list.length ? list.join(", ") : `${show(details.main)} only`}`;
    }
    case "drop.tier":
      return details.tier === "elite"
        ? `Customer app: ${show(details.name)} is now Elite (every delivery and payment in the app, no points)`
        : `Customer app: ${show(details.name)} is now Standard (points)`;
    case "drop.phone_add":
      return `Customer app: extra phone ${phone(details.phone)} added for ${show(details.name)}`;
    case "drop.phone_remove":
      return `Customer app: extra phone ${phone(details.phone)} removed from ${show(details.name)}`;
    case "drop.make_main":
      return `Customer app: ${phone(details.to)} is now the main phone of ${show(details.name)} (was ${phone(details.from)}): ${show(details.reason)}`;
    case "drop.points_settings": {
      const rewards = (details.rewards ?? []) as string[];
      return `Customer app points settings from ${show(details.effective_from)}: start ${show(details.start_date)}, ₹${show(details.rupees_per_point)} a point, paid within ${show(details.late_days)} days of delivery, poll ${show(details.poll_points)} points; free boxes ${rewards.length ? rewards.join(", ") : "none"}`;
    }
    case "drop.poll_add":
      return `Customer app poll published: "${show(details.question)}" (${show(details.opens_on)} to ${show(details.closes_on)})`;
    case "drop.poll_auto":
      return details.on ? "Weekly polls switched on: one question opens by itself every Monday" : "Weekly polls switched off";
    case "drop.poll_skip":
      return `Weekly poll question ${details.skip ? "skipped" : "used again"}: "${show(details.question)}"`;
    case "drop.poll_close":
      return `Customer app poll closed early: "${show(details.question)}"`;
    case "export.poll_csv":
      return `Customer app poll answers downloaded (CSV): "${show(details.question)}", ${plural(details.answers, "answer")}`;
    case "drop.reward_add":
      return `Customer app free box (points) ${show(details.reward)} added to ${show(details.order)} for ${show(details.name)}`;
    case "drop.reward_cancel":
      return `Customer app free box (points) ${show(details.reward)} cancelled for ${show(details.name)}, ${show(details.points)} points back: ${show(details.reason)}`;
    case "ignored.add":
      return `Number ${phone(details.phone)} added to Not an order number (${show(details.label)})`;
    case "ignored.remove":
      return `Number ${phone(details.phone)} removed from Not an order number`;
    case "customer.update": {
      const parts: string[] = [];
      if (changes.name) parts.push(`name ${show(changes.name.from)} → ${show(changes.name.to)}`);
      if (changes.place) parts.push(`place ${show(changes.place.from)} → ${show(changes.place.to)}`);
      if (changes.active) parts.push(changes.active.to ? "switched on" : "switched off");
      return `Customer ${show(details.name)} (${phone(details.phone)}): ${parts.join(", ")}`;
    }
    case "customer.details": {
      // Edit customer, Select → Place / Payment terms, Places → Merge: name, place and mobile with their values, other
      // fields (GST details, address, terms…) by name
      const parts = Object.entries(changes).map(([key, c]) =>
        key === "phone" ? `mobile ${phone(c.from)} → ${phone(c.to)}` : key === "name" || key === "place" ? `${key} ${show(c.from)} → ${show(c.to)}` : key.replace(/_/g, " "),
      );
      return `Customer ${show(details.name)} (${phone(details.phone)}): ${parts.join(", ") || "details changed"}${details.reason ? ` (${show(details.reason)})` : ""}`;
    }
    case "customer.location":
      return details.kind === "clear"
        ? `Shop location cleared for ${show(details.name)}: ${show(details.reason)}`
        : `Shop location saved for ${show(details.name)}${locationHow(details)}`;
    case "customer.write_off":
      return `Written off ₹${show(details.amount)} for ${show(details.customer)} (${Array.isArray(details.bills) ? details.bills.join(", ") : ""}): ${show(details.reason)}`;
    case "customer.promise":
      return `Promise to pay noted for ${show(details.name)}: ${show(details.promised_on)}${details.amount ? `, ₹${show(details.amount)}` : ""}`;
    case "customer.reminders":
      return `Customer ${show(details.name)} (${phone(details.phone)}): ${details.reminders ? "agreed to WhatsApp reminders (on the phone)" : "WhatsApp reminders stopped"}`;
    case "customers.upload":
      return `Uploaded customers${details.file ? ` from ${show(details.file)}` : ""}: ${show(details.added)} new, ${show(details.updated)} updated, ${show(details.unchanged)} unchanged, ${plural(details.rejected, "row")} rejected`;
    case "bot.order":
      return `WhatsApp order ${show(details.ref)}: ${show(details.customer)}, ${show(details.place)} (${plural(details.lines, "product")})`;
    // sales ledger lines that had no wording until the Activity log (v0.109.0)
    case "bill.make":
      return `Made bill ${show(details.number)}${details.invoice_no ? ` (GST invoice ${show(details.invoice_no)})` : ""} ₹${show(details.total)} for ${show(details.customer)} (order ${show(details.order)})`;
    case "bill.cancel":
      return `Cancelled bill ${show(details.number)} ₹${show(details.total)} for ${show(details.customer)}`;
    case "bill.gst_invoice":
      return `Bill ${show(details.number)}: Zoho GST invoice no. ${show(details.from)} → ${show(details.to)}`;
    case "bill.settings":
      return "Changed the bill settings";
    case "payment.receive": {
      const jar = details.account === "jar"; // 20 L has no bills (owner, 2026-12-19)
      const bills = jar ? "" : Array.isArray(details.bills) && details.bills.length ? ` for ${details.bills.join(", ")}` : "";
      const advance = details.advance && details.advance !== "0.00" ? ` (₹${show(details.advance)} kept as advance)` : "";
      return `Received ${jar ? "20 L payment" : "payment"} ${show(details.number)} ₹${show(details.amount)} from ${show(details.customer)} (${show(details.mode)})${bills}${advance}`;
    }
    case "payment.move":
      return `Moved payment ${show(details.number)} ₹${show(details.amount)} of ${show(details.customer)} to ${details.to === "jar" ? "20 L" : "boxes"}: ${show(details.reason)}`;
    case "payment.cancel":
      return `Cancelled payment ${show(details.number)} ₹${show(details.amount)} from ${show(details.customer)}`;
    case "customer.person":
      return details.active === undefined
        ? `Added contact person ${show(details.person)}${details.phone ? ` (${phone(details.phone)})` : ""}`
        : `Contact person ${show(details.person)} ${details.active ? "switched on" : "switched off"}`;
    case "jar.month":
      return `20 L month update ${show(details.month)}: ${plural(details.billed, "customer")} got month dues (₹${show(details.billed_total)})`;
    case "jar.month_undo":
      return `Undid the 20 L month update ${show(details.month)}: ${plural(details.bills, "month due")} taken back (₹${show(details.total)})`;
    case "zoho.import":
      return `Imported Zoho contacts, invoices and payments (export of ${show(details.export_date)})`;
    case "zoho.match":
      return `Linked Zoho contact ${show(details.contact)} to customer ${show(details.customer)}${details.new_customer ? " (new customer)" : ""}`;
    case "zoho.unmatch":
      return `Unlinked Zoho contact ${show(details.contact)}`;
    case "bill.edit": {
      const c = (details.changes ?? {}) as Record<string, { from: string | null; to: string | null }>;
      const label: Record<string, string> = { salesperson: "salesperson", vehicle: "vehicle", reference_no: "reference no.", terms: "terms", due_date: "due date", notes: "notes", private_note: "private note" };
      const sp = c.salesperson ? ` (salesperson ${show(c.salesperson.from ?? "none")} → ${show(c.salesperson.to)})` : "";
      return `Bill ${show(details.number)} details changed for ${show(details.customer)}: ${Object.keys(label).filter((k) => c[k]).map((k) => label[k]).join(", ")}${sp}. Reason: ${show(details.reason)}`;
    }
    case "invoice.series": {
      const a = (details.after ?? {}) as Record<string, unknown>;
      return `GST invoice numbers ${details.before ? "changed" : "set"}: prefix "${show(a.prefix)}", next invoice ${show(details.next_invoice)}${a.year_in_number ? " (year in the number)" : ""}`;
    }
    case "invoice.format":
      return `GST invoice ${show(details.format)} format settings changed`;
    case "invoice.defaults": {
      const a = (details.after ?? {}) as Record<string, unknown>;
      return `GST invoices: default format ${a.format === "detailed" ? "Detailed" : "Standard"}${a.name ? `, business name "${show(a.name)}"` : ""}`;
    }
    case "gst.gstr1_download":
      return `GSTR-1 for ${show(details.month)} downloaded (${details.kind === "json" ? "JSON" : "Excel"}, ${show(details.invoices)} invoices)`;
    case "gst.filed":
      return `${show(details.month)} marked as filed with GST (GSTR-1)`;
    case "invoice.signature":
      return "New signature picture uploaded for GST invoices";
    case "bill.link":
      return `Bill ${show(details.number)} linked to order ${show(details.order)} (${show(details.customer)}${details.bill_customer && details.bill_customer !== details.customer ? `; bill under ${show(details.bill_customer)}` : ""})`;
    case "bill.unlink":
      return `Bill ${show(details.number)} taken off order ${show(details.order)} (${show(details.customer)}): ${show(details.reason)}`;
    case "purchases.import":
      return `Imported purchases from Zoho: ${plural(details.vendors_new, "vendor")}, ${plural(details.items_new, "item")}, ${plural(details.bills_new, "bill")} (₹${show(details.billed)}), ${plural(details.payments_new, "payment")} (₹${show(details.paid)})`;
    case "vendor.add":
      return `Vendor ${show(details.name)} added${details.gstin ? ` (GSTIN ${show(details.gstin)})` : ""}`;
    case "vendor.update":
      return `Vendor ${show(details.name)} changed: ${Array.isArray(details.changed) ? (details.changed as string[]).join(", ") : ""}`;
    case "purchase.bill":
      return `Purchase bill ${show(details.number)} from ${show(details.vendor)}: ₹${show(details.total)}${details.paid_now ? `, paid now (${show(details.paid_now)})` : ""}`;
    case "purchase.payment":
      return `Paid ₹${show(details.amount)} to ${show(details.vendor)} (${show(details.number)}, ${show(details.mode)})`;
    case "purchase.payment_mode":
      return `Payment ${show(details.number)} to ${show(details.vendor)}: ${show(details.from)} → ${show(details.to)}`;
    case "purchase.bill_gst":
      return `Purchase bill ${show(details.number)} (${show(details.vendor)}): ${details.gst_bill ? "marked GST bill" : "GST bill tick removed"}`;
    case "purchase.bill_copy":
      return `Purchase bill ${show(details.number)} (${show(details.vendor)}): bill copy added (${show(details.type)}${details.file ? `, ${show(details.file)}` : ""})`;
    case "purchase.bill_cancel":
      return `Purchase bill ${show(details.number)} (${show(details.vendor)}, ₹${show(details.total)}) cancelled: ${show(details.reason)}`;
    case "purchase.payment_cancel":
      return `Payment ${show(details.number)} to ${show(details.vendor)} (₹${show(details.amount)}) cancelled: ${show(details.reason)}`;
    // cash book (docs/CASHBOOK_PHASE_PLAN.md)
    case "cash.start":
      return `Started the cash book on ${show(details.date)} with ₹${show(details.counted)}`;
    case "cash.entry":
      return `Cash ${show(details.ref)}: ${show(details.kind)} ₹${show(details.amount)}${details.category ? ` (${show(details.category)})` : ""}${details.person ? ` (${show(details.person)})` : ""} on ${show(details.date)}`;
    case "cash.cancel":
      return `Cash ${show(details.ref)} (₹${show(details.amount)}) cancelled: ${show(details.reason)}`;
    case "cash.spent":
      return `Spent from cash given: ${show(details.person)} ₹${show(details.amount)} (${show(details.category)}) on ${show(details.date)}`;
    case "cash.spent_cancel":
      return `Spent from cash given (${show(details.person)}, ₹${show(details.amount)}) cancelled: ${show(details.reason)}`;
    case "cash.close":
      return `Closed the cash book for ${show(details.date)}: ₹${show(details.counted)} counted, difference ₹${show(details.difference)}`;
    case "cash.close_fix":
      return `Corrected the cash close of ${show(details.date)}: ₹${show(details.counted)} counted (${show(details.reason)})`;
    case "cash.category_add":
      return `Added expense type "${show(details.name)}"`;
    case "cash.vehicle_add":
      return `Added vehicle "${show(details.name)}"`;
    case "cash.category_edit":
    case "cash.vehicle_edit":
      return `${action === "cash.vehicle_edit" ? "Vehicle" : "Expense type"} "${show(details.name)}"${details.was !== details.name ? ` (was "${show(details.was)}")` : ""}${details.active === false ? ", switched off" : ""}`;
    // cash book C2: 20 L customers and collections
    case "jar.import":
      return `Imported 20 L customers from ${show(details.file)}: ${show(details.customers_new)} new, ${show(details.added_to_existing)} added to existing, ₹${show(details.imported)} opening balances${Number(details.left_out) ? `, ${show(details.left_out)} left out` : ""}`;
    case "cash.collection":
      return `Collection${details.ref ? ` ${show(details.ref)}` : ""} on ${show(details.cash_date)}: ₹${show(details.cash)} cash${details.online !== "0.00" ? `, ₹${show(details.online)} online` : ""} (${plural(details.lines, "line")}, waiting to post)`;
    case "collection.post":
      return `Posted a collection of ₹${show(details.amount)} as ${show(details.payment)} on ${show(details.customer)}'s account`;
    case "collection.turn_down":
      return `Turned down a collection of ₹${show(details.amount)} from ${show(details.customer)}: ${show(details.reason)}`;
    // cash book C3: van reports
    case "cash.van":
      return `Van report ${show(details.ref)}: ${show(details.vehicle)} (${show(details.person)}) on ${show(details.date)}, sold ₹${show(details.sales)}, ₹${show(details.handed_in)} handed in${details.difference !== "0.00" ? ` (difference ₹${show(details.difference)})` : ""}`;
    case "van.credit_bill":
      return `Billed a van "not paid" line: ${show(details.bill)} for ${show(details.customer)}, ₹${show(details.amount)} (${show(details.vehicle)}, ${show(details.entry)})`;
    case "van.credit_turn_down":
      return `Turned down a van "not paid" line of ₹${show(details.amount)} for ${show(details.customer)}: ${show(details.reason)}`;
    case "export.csv":
      return `Exported the orders (CSV, ${plural(details.orders, "order")}, ${plural(details.lines, "line")})`;
    // Books F1 (docs/FINANCIALS_PHASE_PLAN.md)
    case "books.start":
      return `Books start date set to ${show(details.start_date)}${details.was ? ` (was ${show(details.was)})` : ""}`;
    case "books.sort":
      return `Sorted ${show(details.kind)} "${show(details.name)}" into ${show(details.group)}${details.was ? ` (was ${show(details.was)})` : ""}`;
    case "books.expense":
      return `Other expense ${show(details.ref)}: ${show(details.group)} ₹${show(details.amount)} on ${show(details.date)}${details.paid_to ? ` (${show(details.paid_to)})` : ""}${details.repeat ? `, repeat "${show(details.repeat)}"` : ""}`;
    case "books.expense_cancel":
      return `Other expense ${show(details.ref)} (₹${show(details.amount)}) cancelled: ${show(details.reason)}`;
    case "books.expense_copy":
      return `Added a bill copy (${show(details.type)}) to other expense ${show(details.ref)}`;
    case "books.repeat_add":
      return `Added repeat expense "${show(details.name)}": ₹${show(details.amount)} on day ${show(details.day)} each month`;
    case "books.stock_link":
      return `Linked purchase item "${show(details.purchase_item)}" to Floor Stock item "${show(details.stock_item)}"`;
    case "books.stock_unlink":
      return `Unlinked purchase item "${show(details.purchase_item)}" from Floor Stock`;
    case "books.stock_factor":
      return `"${show(details.purchase_item)}": 1 counted unit = ${show(details.factor)} bought units`;
    case "books.stock_price":
      return `Stock ${show(details.kind)} for "${show(details.item)}": ₹${show(details.amount)} from ${show(details.from)}`;
    case "books.opening_stock":
      return `Opening stock on ${show(details.on)}: ₹${show(details.total)} (estimate)`;
    case "books.bank_add":
      return `Added bank account "${show(details.name)}" (${show(details.kind)})${details.opening ? `, ₹${show(details.opening)} on ${show(details.on)}` : ""}`;
    case "books.bank_edit":
      return `Bank account "${show(details.name)}"${details.was ? ` (was "${show(details.was)}")` : ""}${details.active === false ? ", switched off" : ""}`;
    case "books.bank_balance":
      return `Bank balance ${show(details.account)} on ${show(details.date)}: ₹${show(details.balance)}`;
    case "books.bank_balance_fix":
      return `Corrected bank balance ${show(details.account)} on ${show(details.date)}: ₹${show(details.balance)} (was ₹${show(details.was)}): ${show(details.reason)}`;
    case "books.bank_copy":
      return `Added a statement copy (${show(details.type)}) for ${show(details.date)}`;
    case "books.repeat_edit":
      return `Repeat expense "${show(details.name)}": ₹${show(details.amount)} on day ${show(details.day)}${details.active === false ? ", switched off" : ""}`;
    default:
      return action;
  }
}
