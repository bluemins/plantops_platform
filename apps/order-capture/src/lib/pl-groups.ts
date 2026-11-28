// Cost groups (Books F1, docs/FINANCIALS_PHASE_PLAN.md F1-a / F1-b): ONE list used by purchase items, cash-book expense
// types and other expenses, and by the Profit & Loss (and later the Break-even planner). Salary (Attendance) and Bad debts
// (write-offs) are filled in automatically and never picked. Equipment and Loan EMI are money out but not costs: shown
// below the profit until Assets (F4) and Loans (F5) split them into depreciation and interest.

export const PL_GROUPS = [
  "raw_material",
  "packing",
  "consumables",
  "power",
  "van_running",
  "rent",
  "repairs",
  "transport",
  "office",
  "licences_testing",
  "other",
  "equipment",
  "loan_emi",
] as const;
export type PlGroup = (typeof PL_GROUPS)[number];

export const PL_GROUP_LABEL: Record<PlGroup, string> = {
  raw_material: "Raw material",
  packing: "Packing",
  consumables: "Consumables",
  power: "Power",
  van_running: "Van running",
  rent: "Rent",
  repairs: "Repairs & spares",
  transport: "Transport",
  office: "Office",
  licences_testing: "Licences & testing",
  other: "Other",
  equipment: "Equipment (not a cost)",
  loan_emi: "Loan EMI (not a cost)",
};

/** What each group holds, shown under the choice */
export const PL_GROUP_HINT: Record<PlGroup, string> = {
  raw_material: "Preforms, bottles, jars",
  packing: "Caps, labels, shrink, cartons",
  consumables: "Chemicals, filters, ink",
  power: "Electricity, generator",
  van_running: "Diesel, toll, trip meals",
  rent: "Rent",
  repairs: "Repairs, spares, membranes",
  transport: "Freight, courier, hired vehicle",
  office: "Phone, internet, stationery, software",
  licences_testing: "FSSAI, BIS, lab fees",
  other: "Anything else",
  equipment: "Machines, pumps, dispensers: an asset",
  loan_emi: "Loan instalments",
};

/** Cost of goods (gross profit), running costs, and money out that is not a cost */
export const COGS_GROUPS: readonly PlGroup[] = ["raw_material", "packing", "consumables"];
export const RUNNING_GROUPS: readonly PlGroup[] = ["power", "van_running", "rent", "repairs", "transport", "office", "licences_testing", "other"];
export const NOT_COST_GROUPS: readonly PlGroup[] = ["equipment", "loan_emi"];

export const isPlGroup = (v: unknown): v is PlGroup => typeof v === "string" && (PL_GROUPS as readonly string[]).includes(v);

/** Where an other expense was paid from. Cash is never here: it goes in the cash book (F1-d). */
export const PAID_FROM = ["bank", "upi", "card", "other"] as const;
export type PaidFrom = (typeof PAID_FROM)[number];
export const PAID_FROM_LABEL: Record<PaidFrom, string> = { bank: "Bank", upi: "UPI", card: "Card", other: "Other" };

/**
 * The starter guess from a name (F1-c), checked in this order: machines first ("bottle filling machine" is equipment, not
 * a bottle), membranes before chemicals. null = no idea (stays "Not sorted yet").
 */
const RULES: [PlGroup, RegExp][] = [
  ["loan_emi", /\b(emi|loan)\b/],
  ["equipment", /machine|generator|\bmotor|\bpump|compressor|dispenser|\buv\b|\bro plant|\btank\b|inverter|computer|laptop|printer|weighing|furniture|almirah/],
  ["licences_testing", /fssai|\bbis\b|licen[cs]e|lab test|testing|pollution|certificat|\baudit\b|\brenewal\b/],
  ["power", /electric(ity)? bill|electricity|\bpower\b|tpcodl|tpwodl|tpnodl|tpsodl|cesu|\bunits?\b consumed/],
  ["repairs", /membrane|repair|spare|bearing|\bbelt\b|gasket|valve|\bpipe|fitting|welding|electrician|plumber|mechanic|maintenance|servic(e|ing)/],
  ["raw_material", /preform|\bbottle|\bjar\b|\bjars\b|\bcan\b|\bcontainer/],
  ["packing", /\bcaps?\b|closure|label|shrink|carton|\bbox(es)?\b|sticker|\btape\b|\broll\b|bopp|pouch|\bring\b|handle|\bseal/],
  ["consumables", /chemical|antiscalant|chlorine|\bhypo|\balum\b|sodium|\bacid\b|\bsalt\b|filter|cartridge|candle|micron|\bink\b|inkjet|solvent|make ?up|reagent|test kit|\bozone\b/],
  ["van_running", /diesel|petrol|\bfuel|\btoll\b|\bmeal|tiffin|\bvan\b|parking/],
  ["transport", /freight|transport|courier|cartage|loading|unloading|lorry|\bauto fare|tempo|hamali/],
  ["rent", /\brent\b/],
  ["office", /stationer|printing|xerox|\bphone|mobile recharge|recharge|internet|broadband|wi-?fi|software|\bpaper\b|\bpen\b|postage/],
  ["other", /\btea\b|snack|food|refreshment|donation|puja|pooja|cleaning|sweeper|misc/],
];

export function guessGroup(name: string): PlGroup | null {
  const n = ` ${name.toLowerCase().replace(/[^a-z0-9.\- ]+/g, " ").replace(/\s+/g, " ")} `;
  for (const [g, re] of RULES) if (re.test(n)) return g;
  return null;
}
