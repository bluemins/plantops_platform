// Books F1, the pure rules (docs/FINANCIALS_PHASE_PLAN.md "F1 in detail"): the starter guess from a name, the month
// columns, a purchase bill's discount shared over its lines, and the Profit & Loss arithmetic (every group, salary
// missing = blank never ₹0, Attendance off = left out and said, equipment / EMI below the profit).
import { describe, expect, it } from "vitest";
import { buildPl, fyOf, plColumns, quarterOf, shareBillDifference, type PlFacts } from "@/lib/pl";
import { guessGroup } from "@/lib/pl-groups";

const R = (r: number) => BigInt(Math.round(r * 100));

describe("starter guess from a name", () => {
  it.each([
    ["Preform 18.5 g", "raw_material"],
    ["Empty Bottle 1L", "raw_material"],
    ["Cap D Blue", "packing"],
    ["Label BM 500", "packing"],
    ["Shrink roll", "packing"],
    ["Antiscalant 25 kg", "consumables"],
    ["Inkjet ink", "consumables"],
    ["Ozone generator 10 g/h", "equipment"],
    ["Bottle filling machine", "equipment"],
    ["RO membrane 8040", "repairs"],
    ["Electrician", "repairs"],
    ["Freight charges", "transport"],
    ["Diesel", "van_running"],
    ["Tea / snacks", "other"],
    ["Stationery", "office"],
    ["FSSAI lab test", "licences_testing"],
    ["Electricity bill", "power"],
    ["Loan EMI", "loan_emi"],
    ["Shop rent", "rent"],
  ])("%s → %s", (name, group) => expect(guessGroup(name)).toBe(group));
  it("no idea → null (stays Not sorted yet)", () => {
    expect(guessGroup("Misc XYZ-12")).toBe("other");
    expect(guessGroup("Item 42")).toBeNull();
  });
});

describe("columns and periods", () => {
  it("a column per month, clipped to the period", () => {
    expect(plColumns("2026-04-15", "2026-06-10")).toEqual([
      { key: "2026-04", label: "Apr", from: "2026-04-15", to: "2026-04-30" },
      { key: "2026-05", label: "May", from: "2026-05-01", to: "2026-05-31" },
      { key: "2026-06", label: "Jun", from: "2026-06-01", to: "2026-06-10" },
    ]);
    expect(plColumns("2026-12-01", "2027-01-31").map((c) => c.label)).toEqual(["Dec 26", "Jan 27"]);
    expect(plColumns("2026-05-01", "2026-04-01")).toEqual([]);
  });
  it("financial year and quarter", () => {
    expect(fyOf("2026-11-28")).toEqual({ from: "2026-04-01", to: "2027-03-31", label: "FY 2026-27" });
    expect(fyOf("2027-02-01").from).toBe("2026-04-01");
    expect(quarterOf("2026-11-28")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(quarterOf("2027-02-10")).toEqual({ from: "2027-01-01", to: "2027-03-31" });
  });
});

describe("a purchase bill's discount / rounding shared over its lines", () => {
  it("in proportion, paise left over to the biggest line; the shares add up to the bill", () => {
    const s = shareBillDifference([R(1000), R(500), R(100)], R(1440)); // ₹160 discount
    expect(s.reduce((a, b) => a + b, 0n)).toBe(R(1440));
    expect(s).toEqual([R(900), R(450), R(90)]);
    const odd = shareBillDifference([R(333.33), R(333.33), R(333.34)], R(1000.01));
    expect(odd.reduce((a, b) => a + b, 0n)).toBe(R(1000.01));
  });
  it("no difference: unchanged; lines of ₹0: all on the first", () => {
    expect(shareBillDifference([R(10), R(20)], R(30))).toEqual([R(10), R(20)]);
    expect(shareBillDifference([0n, 0n], R(5))).toEqual([R(5), 0n]);
  });
});

const facts = (over: Partial<PlFacts> = {}): PlFacts => ({
  sales: [
    { date: "2026-10-05", before: R(400000) },
    { date: "2026-10-20", before: R(245000) },
    { date: "2026-11-10", before: R(620200) },
    { date: "2026-09-30", before: R(999999) }, // outside the period
  ],
  costs: [
    { date: "2026-10-02", group: "raw_material", amount: R(230000), source: "purchase", label: "Preform" },
    { date: "2026-10-02", group: "packing", amount: R(70000), source: "purchase", label: "Cap" },
    { date: "2026-10-03", group: "consumables", amount: R(18000), source: "purchase", label: "Antiscalant" },
    { date: "2026-11-02", group: "raw_material", amount: R(220000), source: "purchase", label: "Preform" },
    { date: "2026-11-02", group: "packing", amount: R(66000), source: "purchase", label: "Cap" },
    { date: "2026-11-02", group: "consumables", amount: R(17000), source: "purchase", label: "Antiscalant" },
    { date: "2026-10-04", group: "power", amount: R(48000), source: "other_expense", label: "Other expense" },
    { date: "2026-10-09", group: "van_running", amount: R(41400), source: "van", label: "Van report costs" },
    { date: "2026-11-09", group: "van_running", amount: R(41400), source: "cash", label: "Diesel" },
    { date: "2026-10-05", group: "rent", amount: R(20000), source: "other_expense", label: "Other expense" },
    { date: "2026-11-05", group: "rent", amount: R(20000), source: "other_expense", label: "Other expense" },
    { date: "2026-11-12", group: null, amount: R(18400), source: "cash", label: "Tea" },
    { date: "2026-11-12", group: null, amount: R(100), source: "purchase", label: "Misc" },
    { date: "2026-10-15", group: "equipment", amount: R(85000), source: "purchase", label: "Ozone generator" },
    { date: "2026-10-07", group: "loan_emi", amount: R(20000), source: "other_expense", label: "Other expense" },
    { date: "2026-10-20", group: "repairs", amount: R(500), source: "purchase", label: "Valve", guessed: true },
  ],
  writeOffs: [{ date: "2026-11-20", amount: R(3250) }],
  salary: { state: "in", months: { "2026-10": R(249000) } },
  ...over,
});

describe("the Profit & Loss", () => {
  it("Oct–Nov: sales, cost of goods, gross profit and %, running costs, profit; November's salary not paid = blank", () => {
    const pl = buildPl(facts(), "2026-10-01", "2026-11-28");
    expect(pl.columns.map((c) => c.key)).toEqual(["2026-10", "2026-11"]);
    expect(pl.sales.values).toEqual([R(645000), R(620200)]);
    expect(pl.cogsTotal.values).toEqual([R(318000), R(303000)]);
    expect(pl.gross.values).toEqual([R(327000), R(317200)]);
    expect(pl.grossPct).toEqual([50.6, 51.1]);
    const run = Object.fromEntries(pl.running.map((r) => [r.id, r.values]));
    expect(run.salary).toEqual([R(249000), null]);
    expect(run.power).toEqual([R(48000), 0n]);
    expect(run.van_running).toEqual([R(41400), R(41400)]);
    expect(run.repairs).toEqual([R(500), 0n]);
    expect(run.bad_debts).toEqual([0n, R(3250)]);
    expect(run.unsorted).toEqual([0n, R(18500)]);
    // Oct: 249000 + 48000 + 41400 + 20000 + 500 = 358900 → 327000 − 358900
    expect(pl.runningTotal.values).toEqual([R(358900), null]);
    expect(pl.profit.values).toEqual([R(-31900), null]);
    expect(pl.profit.total).toBeNull();
    expect(pl.notCost.map((r) => r.values)).toEqual([[R(85000), 0n], [R(20000), 0n]]);
    expect(pl.trust).toMatchObject({ salary: "in", salaryMissing: ["2026-11"], unsorted: R(18500), unsortedNames: ["Misc", "Tea"], noPower: ["2026-11"], guessedLines: 1 });
  });

  it("salary known for every month: totals add up", () => {
    const pl = buildPl(facts({ salary: { state: "in", months: { "2026-10": R(249000), "2026-11": R(250000) } } }), "2026-10-01", "2026-11-30");
    expect(pl.profit.values[1]).toBe(R(317200) - (R(250000) + R(41400) + R(20000) + R(3250) + R(18500)));
    expect(pl.profit.total).toBe((pl.profit.values[0] as bigint) + (pl.profit.values[1] as bigint));
  });

  it("Attendance didn't answer: salary blank, profit blank (never ₹0)", () => {
    const pl = buildPl(facts({ salary: { state: "unreachable" } }), "2026-10-01", "2026-10-31");
    expect(pl.running.find((r) => r.id === "salary")!.values).toEqual([null]);
    expect(pl.profit.values).toEqual([null]);
    expect(pl.trust.salaryMissing).toEqual(["2026-10"]);
  });

  it("Attendance off: salary left out of the profit (the page says so)", () => {
    const pl = buildPl(facts({ salary: { state: "off" } }), "2026-10-01", "2026-10-31");
    expect(pl.profit.values).toEqual([R(327000) - R(109900)]);
    expect(pl.trust).toMatchObject({ salary: "off", salaryMissing: [] });
  });

  it("nothing at all: zeros, no % without sales", () => {
    const pl = buildPl({ sales: [], costs: [], writeOffs: [], salary: { state: "off" } }, "2026-04-01", "2026-04-30");
    expect(pl.gross.values).toEqual([0n]);
    expect(pl.grossPct).toEqual([null]);
    expect(pl.profit.values).toEqual([0n]);
  });
});
