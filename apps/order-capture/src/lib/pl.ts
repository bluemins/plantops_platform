// Profit & Loss arithmetic (Books F1, docs/FINANCIALS_PHASE_PLAN.md "F1 in detail"). Pure: the server reads the facts
// (src/server/pl.ts), this file adds them up, a column per calendar month. Nothing is stored.
//   Sales (after discounts, before GST)
// − Cost of goods (raw material, packing, consumables: what was BOUGHT until stock prices come in F2)
// = Gross profit
// − Running costs: salary (Attendance's paid months), the running groups, bad debts (write-offs), not sorted yet
// = Profit before depreciation and interest (blank for a month whose salary isn't known: never ₹0)
// Below: Equipment bought and Loan EMI paid (money out, not costs, until F4 / F5).
import { COGS_GROUPS, NOT_COST_GROUPS, RUNNING_GROUPS, type PlGroup } from "./pl-groups";

export type CostSource = "purchase" | "cash" | "staff_cash" | "van" | "other_expense";
export type PlCost = { date: string; group: PlGroup | null; amount: bigint; source: CostSource; label: string; guessed?: boolean };
export type PlSalary = { state: "in"; months: Record<string, bigint> } | { state: "off" | "unreachable" };
export type PlFacts = {
  sales: { date: string; before: bigint }[];
  costs: PlCost[];
  writeOffs: { date: string; amount: bigint }[];
  salary: PlSalary;
  /**
   * Books F2: the stock value at the END of a day (null = not known: no fresh count, no price). When a month has a value
   * on the day before it starts and on its last day, cost of goods = opening + bought − closing (what was used).
   */
  stockAt?: (day: string) => bigint | null;
};

export type PlColumn = { key: string; label: string; from: string; to: string };
export type PlRow = { id: string; label: string; values: (bigint | null)[]; total: bigint | null };

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

/** One column per calendar month touching [from, to], each clipped to the period. */
export function plColumns(from: string, to: string): PlColumn[] {
  if (from > to) return [];
  const out: PlColumn[] = [];
  let [y, m] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  const multiYear = y !== ty;
  while (y < ty || (y === ty && m <= tm)) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    const start = `${key}-01`;
    const end = lastDay(y, m);
    out.push({ key, label: multiYear ? `${MONTH[m - 1]} ${String(y).slice(2)}` : MONTH[m - 1]!, from: start < from ? from : start, to: end > to ? to : end });
    m += 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

const sumOrNull = (xs: (bigint | null)[]) => (xs.some((x) => x === null) ? null : xs.reduce<bigint>((a, b) => a + (b as bigint), 0n));

export type Pl = {
  columns: PlColumn[];
  sales: PlRow;
  cogs: PlRow[];
  /** F2: stock at the start and end of each month (null = not known; that month's cost of goods = what was bought) */
  openingStock: PlRow;
  closingStock: PlRow;
  cogsTotal: PlRow;
  gross: PlRow;
  /** gross profit as % of sales per column (one decimal), null without sales */
  grossPct: (number | null)[];
  running: PlRow[];
  runningTotal: PlRow;
  profit: PlRow;
  notCost: PlRow[];
  trust: {
    salary: PlSalary["state"];
    /** month keys whose salary isn't known (not marked paid yet) */
    salaryMissing: string[];
    unsorted: bigint;
    unsortedNames: string[];
    /** month keys with no Power cost at all (an electricity bill not entered?) */
    noPower: string[];
    /** Zoho purchase lines without an item: counted by the name's guess */
    guessedLines: number;
    /** F2: month keys whose cost of goods is what was used (stock known at both ends) / only what was bought */
    stockUsed: string[];
    stockNotKnown: string[];
  };
};

export function buildPl(f: PlFacts, from: string, to: string): Pl {
  const columns = plColumns(from, to);
  const at = (date: string) => columns.findIndex((c) => date >= c.from && date <= c.to);
  const zeros = () => columns.map(() => 0n as bigint);
  const row = (id: string, label: string, values: (bigint | null)[]): PlRow => ({ id, label, values, total: sumOrNull(values) });

  const sales = zeros();
  for (const s of f.sales) {
    const i = at(s.date);
    if (i >= 0) sales[i]! += s.before;
  }

  const byGroup = new Map<PlGroup | "unsorted", bigint[]>();
  const unsortedNames = new Set<string>();
  let guessedLines = 0;
  for (const c of f.costs) {
    const i = at(c.date);
    if (i < 0) continue;
    const g = c.group ?? "unsorted";
    if (!byGroup.has(g)) byGroup.set(g, zeros());
    byGroup.get(g)![i]! += c.amount;
    if (!c.group) unsortedNames.add(c.label);
    if (c.guessed) guessedLines += 1;
  }
  const groupRow = (g: PlGroup | "unsorted", label: string) => row(g, label, byGroup.get(g) ?? zeros());

  const cogs = COGS_GROUPS.map((g) => groupRow(g, LABELS[g]));
  const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const open = columns.map((c) => f.stockAt?.(dayBefore(c.from)) ?? null);
  const close = columns.map((c) => f.stockAt?.(c.to) ?? null);
  const used = columns.map((_, i) => open[i] !== null && close[i] !== null);
  const openingStock: PlRow = { id: "opening_stock", label: "Opening stock", values: open.map((v, i) => (used[i] ? v : null)), total: null };
  const closingStock: PlRow = { id: "closing_stock", label: "Closing stock", values: close.map((v, i) => (used[i] ? v : null)), total: null };
  // the period's own opening / closing for the Total column, only when every month is known
  if (used.length && used.every(Boolean)) {
    openingStock.total = open[0]!;
    closingStock.total = close[close.length - 1]!;
  }
  const cogsTotal = row(
    "cogs_total",
    "Cost of goods",
    columns.map((_, i) => cogs.reduce((a, r) => a + (r.values[i] as bigint), 0n) + (used[i] ? (open[i] as bigint) - (close[i] as bigint) : 0n)),
  );
  const gross = row("gross", "Gross profit", columns.map((_, i) => sales[i]! - (cogsTotal.values[i] as bigint)));
  const grossPct = columns.map((_, i) => (sales[i]! > 0n ? Number(((gross.values[i] as bigint) * 1000n) / sales[i]!) / 10 : null));

  const salaryValues: (bigint | null)[] = columns.map((c) => (f.salary.state === "in" ? (f.salary.months[c.key] ?? null) : null));
  const salaryMissing = f.salary.state === "off" ? [] : columns.filter((_, i) => salaryValues[i] === null).map((c) => c.key);
  const bad = zeros();
  for (const w of f.writeOffs) {
    const i = at(w.date);
    if (i >= 0) bad[i]! += w.amount;
  }
  const running: PlRow[] = [
    row("salary", "Salary", salaryValues),
    ...RUNNING_GROUPS.map((g) => groupRow(g, LABELS[g])),
    row("bad_debts", "Bad debts (write-offs)", bad),
    groupRow("unsorted", "Not sorted yet"),
  ];
  // Attendance off: salary isn't in PlantOps, so the profit leaves it out (said on the page); otherwise unknown = blank
  const runningTotal = row(
    "running_total",
    "Running costs",
    columns.map((_, i) => {
      let t = 0n;
      for (const r of running) {
        const v = r.values[i]!;
        if (v === null) {
          if (r.id === "salary" && f.salary.state === "off") continue;
          return null;
        }
        t += v;
      }
      return t;
    }),
  );
  const profit = row("profit", "Profit before depreciation and interest", columns.map((_, i) => (runningTotal.values[i] === null ? null : (gross.values[i] as bigint) - (runningTotal.values[i] as bigint))));
  const notCost = NOT_COST_GROUPS.map((g) => groupRow(g, g === "equipment" ? "Equipment bought" : "Loan EMI paid"));
  const power = byGroup.get("power");

  return {
    columns,
    sales: row("sales", "Sales", sales),
    cogs,
    openingStock,
    closingStock,
    cogsTotal,
    gross,
    grossPct,
    running,
    runningTotal,
    profit,
    notCost,
    trust: {
      salary: f.salary.state,
      salaryMissing,
      unsorted: (byGroup.get("unsorted") ?? []).reduce((a, b) => a + b, 0n),
      unsortedNames: [...unsortedNames].sort((a, b) => a.localeCompare(b)),
      noPower: columns.filter((_, i) => !power || power[i] === 0n).map((c) => c.key),
      guessedLines,
      stockUsed: columns.filter((_, i) => used[i]).map((c) => c.key),
      stockNotKnown: columns.filter((_, i) => !used[i]).map((c) => c.key),
    },
  };
}

const LABELS: Record<PlGroup, string> = {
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
  equipment: "Equipment bought",
  loan_emi: "Loan EMI paid",
};

/**
 * Shares a purchase bill's discount / adjustment / rounding (bill before GST − the lines' sum) over its lines in
 * proportion, so each group carries its part; the paise left over go to the biggest line. No lines → nothing to share.
 */
export function shareBillDifference(lines: bigint[], billBefore: bigint): bigint[] {
  const sum = lines.reduce((a, b) => a + b, 0n);
  const diff = billBefore - sum;
  if (!lines.length || diff === 0n) return lines.slice();
  if (sum === 0n) {
    const out = lines.map(() => 0n);
    out[0] = diff;
    return out;
  }
  const out = lines.map((l) => l + (diff * l) / sum);
  const left = billBefore - out.reduce((a, b) => a + b, 0n);
  let big = 0;
  lines.forEach((l, i) => {
    if (l > lines[big]!) big = i;
  });
  out[big]! += left;
  return out;
}

/** Financial year containing a day: 1 Apr – 31 Mar. */
export function fyOf(day: string) {
  const [y, m] = day.split("-").map(Number) as [number, number];
  const start = m >= 4 ? y : y - 1;
  return { from: `${start}-04-01`, to: `${start + 1}-03-31`, label: `FY ${start}-${String((start + 1) % 100).padStart(2, "0")}` };
}

/** The quarter (Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar) containing a day. */
export function quarterOf(day: string) {
  const [y, m] = day.split("-").map(Number) as [number, number];
  const q0 = Math.floor((m - 1) / 3) * 3 + 1; // 1, 4, 7, 10
  return { from: `${y}-${String(q0).padStart(2, "0")}-01`, to: lastDay(y, q0 + 2) };
}
