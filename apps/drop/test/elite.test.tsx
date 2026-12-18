// Bluemins Connect C3, Elite screens, drawn from sample answers of the Sales customer API (the mock-up's numbers):
// Home's Elite block (and none of it for Standard), Deliveries with filters, Payments, the Statement, its PDF lines,
// Polls without points.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App as KApp } from "konsta/react";
import type { Deliveries, Home, Payments, Polls, Statement } from "../src/api";
import { HomeView } from "../src/screens/Home";
import { DeliveriesView } from "../src/screens/Deliveries";
import { PaymentsView } from "../src/screens/Payments";
import { StatementView, ranges } from "../src/screens/Statement";
import { PollsView } from "../src/screens/Polls";
import { rs, statementLines } from "../src/pdf";

afterEach(cleanup);
const draw = (ui: React.ReactNode) => render(<KApp theme="material">{ui}</KApp>);
const nav = { deliveries: () => {}, payments: () => {}, statement: () => {} };

const HOME: Home = {
  shop: { name: "Shree Stores" },
  orders: [{ status: "received", date: "2026-12-18", time: null, lines: [{ product: "Bluemins 1L", size: "1L", unit: "box", qty: 20, free: 0 }] }],
  dues: [{ brand: "Bluemins", paise: 425000 }],
  boxes: null,
  support: { phone: "9437000111", hours: null },
  points: null,
  tier: "elite",
  elite: { balance: 425000, last_delivery: { date: "2026-12-16", text: "1L × 20 box, 500ml × 10 box" }, last_payment: { date: "2026-12-15", number: "P-0287", amount: 286500 } },
};

describe("Elite Home", () => {
  it("You owe with Statement, last delivery and payment, the Elite tag; no per-brand Due section", () => {
    draw(<HomeView home={HOME} goPoints={() => {}} nav={nav} hour={9} />);
    expect(screen.getByText("★ Elite")).toBeTruthy();
    expect(screen.getByText("You owe")).toBeTruthy();
    expect(screen.getByText("₹4,250")).toBeTruthy();
    expect(screen.getByText("16 Dec · 1L × 20 box, 500ml × 10 box")).toBeTruthy();
    expect(screen.getByText("₹2,865 · 15 Dec")).toBeTruthy();
    expect(screen.getByText(/The amount shows once it is billed/)).toBeTruthy();
    expect(screen.queryByText("Due")).toBeNull();
  });
  it("points left from before: a link to the Points screen", () => {
    draw(<HomeView home={HOME} goPoints={() => {}} nav={nav} leftover={{ balance: 640, ends_on: "2028-01-31" }} />);
    expect(screen.getByText("640 points left · use them by 31 Jan 2028")).toBeTruthy();
  });
  it("advance and nothing due", () => {
    draw(<HomeView home={{ ...HOME, elite: { ...HOME.elite!, balance: -50000 } }} goPoints={() => {}} nav={nav} />);
    expect(screen.getByText("Paid in advance")).toBeTruthy();
    expect(screen.getByText("₹500")).toBeTruthy();
  });
  it("a Standard shop sees none of it (also when an older Sales sends no tier)", () => {
    draw(<HomeView home={{ ...HOME, tier: "standard", elite: null }} goPoints={() => {}} nav={nav} />);
    expect(screen.queryByText("You owe")).toBeNull();
    expect(screen.queryByText("★ Elite")).toBeNull();
    expect(screen.getByText("Due")).toBeTruthy();
    cleanup();
    const { tier: _t, elite: _e, ...old } = HOME;
    draw(<HomeView home={old} goPoints={() => {}} nav={nav} />);
    expect(screen.queryByText("You owe")).toBeNull();
  });
});

const DELIVERIES: Deliveries = {
  since: "2025-12-18",
  deliveries: [
    { date: "2026-12-16", time: "10:20", lines: [{ product: "Bluemins 1L", size: "1L", unit: "box", qty: 20, free: 0 }, { product: "Bluemins 500ml", size: "500ml", unit: "box", qty: 10, free: 0 }], bill: { number: "B-0412", total: 300000, due: 300000, state: "not_paid", due_date: "2026-12-17" } },
    { date: "2026-12-09", time: "11:00", lines: [{ product: "Bluemins 1L", size: "1L", unit: "box", qty: 20, free: 1 }], bill: { number: "B-0398", total: 170000, due: 125000, state: "part_paid", due_date: "2026-12-16" } },
    { date: "2026-08-19", time: "09:00", lines: [{ product: "Bluemins 1L", size: "1L", unit: "box", qty: 25, free: 0 }], bill: { number: "B-0352", total: 212500, due: 0, state: "paid", due_date: null } },
  ],
};

describe("Deliveries", () => {
  it("last 3 months by month, bills with their state; 12 months; not paid only", () => {
    draw(<DeliveriesView data={DELIVERIES} today="2026-12-18" />);
    expect(screen.getByText("2 deliveries · 50 box")).toBeTruthy();
    expect(screen.getByText("Not paid yet")).toBeTruthy();
    expect(screen.getByText("Part paid · ₹1,250 left")).toBeTruthy();
    expect(screen.getByText("Bill B-0412 · due 17 Dec")).toBeTruthy();
    expect(screen.queryByText("Bill B-0352")).toBeNull();
    fireEvent.click(screen.getByText("12 months"));
    expect(screen.getByText("Bill B-0352")).toBeTruthy();
    expect(screen.getByText("Paid")).toBeTruthy();
    fireEvent.click(screen.getByText("Not paid only"));
    expect(screen.queryByText("Bill B-0352")).toBeNull();
    expect(screen.getByText("Bill B-0412 · due 17 Dec")).toBeTruthy();
  });
});

const PAYMENTS: Payments = {
  since: "2025-12-18",
  balance: 425000,
  payments: [
    { date: "2026-12-15", number: "P-0287", amount: 286500, mode: "UPI", bills: [{ number: "B-0371", amount: 241500 }, { number: "B-0398", amount: 45000 }], advance: 0 },
    { date: "2026-12-02", number: "P-0261", amount: 145000, mode: "Cash", bills: [{ number: "B-0352", amount: 145000 }], advance: 0 },
    { date: "2026-11-22", number: "P-0240", amount: 70000, mode: null, bills: [], advance: 70000 },
  ],
};

describe("Payments", () => {
  it("this month's total, each payment and the bills it paid, an advance", () => {
    draw(<PaymentsView data={PAYMENTS} goStatement={() => {}} today="2026-12-18" />);
    expect(screen.getByText("₹4,315")).toBeTruthy();
    expect(screen.getByText("15 Dec · P-0287 · UPI")).toBeTruthy();
    expect(screen.getByText("B-0371")).toBeTruthy();
    expect(screen.getByText("₹2,415")).toBeTruthy();
    expect(screen.getByText("₹700 kept as advance")).toBeTruthy();
  });
});

const ST: Statement = {
  shop: "Shree Stores",
  from: "2026-12-01",
  to: "2026-12-18",
  opening: 386500,
  closing: 425000,
  rows: [
    { date: "2026-12-02", kind: "payment", number: "P-0261", debit: 0, credit: 145000, balance: 241500 },
    { date: "2026-12-09", kind: "bill", number: "B-0398", debit: 170000, credit: 0, balance: 411500 },
    { date: "2026-12-15", kind: "payment", number: "P-0287", debit: 0, credit: 286500, balance: 125000 },
    { date: "2026-12-17", kind: "bill", number: "B-0412", debit: 300000, credit: 0, balance: 425000 },
  ],
};

describe("Statement", () => {
  it("opening, rows with the running balance, what they owe, billed and paid", () => {
    draw(<StatementView st={ST} plant="Bluemins" />);
    expect(screen.getByText("₹3,865")).toBeTruthy();
    expect(screen.getByText("−₹2,865")).toBeTruthy();
    expect(screen.getByText("₹1,250")).toBeTruthy();
    expect(screen.getByText("You owe on 18 Dec")).toBeTruthy();
    expect(screen.getByText("Billed ₹4,700 · Paid ₹4,315")).toBeTruthy();
    expect(screen.getByText("Share as PDF")).toBeTruthy();
  });
  it("this month / last month ranges", () => {
    expect(ranges("2026-12-18")).toEqual({ thisMonth: { from: "2026-12-01", to: "2026-12-18" }, lastMonth: { from: "2026-11-01", to: "2026-11-30" } });
    expect(ranges("2027-01-05").lastMonth).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("the PDF's lines: same rows, Rs. instead of ₹", () => {
    expect(rs(425000)).toBe("Rs. 4,250");
    expect(rs(-50050)).toBe("-Rs. 500.50");
    const l = statementLines(ST, "Bluemins");
    expect(l.head).toEqual(["Bluemins: Statement", "Shree Stores", "1 Dec 2026 to 18 Dec 2026"]);
    expect(l.rows[0]).toEqual(["1 Dec 2026", "Opening balance", "", "", "Rs. 3,865"]);
    expect(l.rows[3]).toEqual(["15 Dec 2026", "Payment P-0287", "", "Rs. 2,865", "Rs. 1,250"]);
    expect(l.foot).toBe("You owe on 18 Dec 2026: Rs. 4,250");
    expect(JSON.stringify(l)).not.toContain("₹");
  });
});

describe("Polls for Elite", () => {
  it("says Elite customers don't collect points; no points pill", () => {
    const data: Polls = { points_each: 0, this_week: { counted: false }, polls: [], answered: { count: 2, points: 0 }, elite: true };
    draw(<PollsView data={data} send={async () => {}} />);
    expect(screen.getByText("Elite customers don't collect points.")).toBeTruthy();
    expect(screen.getByText("Answered: 2")).toBeTruthy();
    expect(screen.queryByText(/points for answering/)).toBeNull();
  });
});
