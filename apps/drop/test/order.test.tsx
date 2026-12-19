// Bluemins Connect 0.7: the Order screen (products and boxes, never a price; a day + half), the pending and sent
// answers, Home's order buttons, the Ledger tab name and the Elite Certificates list.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App as KApp } from "konsta/react";
import type { Certificates, Home, OrderForm } from "../src/api";
import { OrderView, PendingView, SentView, type OrderBody } from "../src/screens/Order";
import { CertificatesView } from "../src/screens/Certificates";
import { HomeView } from "../src/screens/Home";
import { requestKey, wantedText } from "../src/format";
import { t } from "../src/text/en";

afterEach(cleanup);
const draw = (ui: React.ReactNode) => render(<KApp theme="material">{ui}</KApp>);

const FORM: OrderForm = {
  products: [
    { sku_id: "a", name: "Bluemins 1L", size: "1L", pack: "12 × 1L", unit: "box", brand: "Bluemins" },
    { sku_id: "b", name: "Bluemins 500ml", size: "500ml", pack: "24 × 500ml", unit: "box", brand: "Bluemins" },
    { sku_id: "c", name: "Mr.Charge 1L", size: "1L", pack: "12 × 1L", unit: "box", brand: "Mr.Charge" },
  ],
  last: { date: "2026-12-10", boxes: { a: 20, b: 10 } },
  days: [
    { date: "2026-12-19", tomorrow: true },
    { date: "2026-12-21", tomorrow: false },
  ],
  halves: ["morning", "afternoon", "any"],
  max_qty: 200,
  cutoff: "16:00",
  pending: null,
};

describe("Order screen", () => {
  it("Order again fills the last boxes; sends sku, boxes, day, half, note and one key", async () => {
    const sent: OrderBody[] = [];
    draw(<OrderView form={FORM} again send={async (b) => void sent.push(b)} />);
    expect(screen.getByText("30 box in all")).toBeTruthy();
    expect(screen.getByText("Tomorrow")).toBeTruthy();
    expect(screen.getByText("Mon 21 Dec")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/₹/);
    fireEvent.click(screen.getByLabelText(t.order.more("Mr.Charge 1L")));
    fireEvent.click(screen.getByText("Mon 21 Dec"));
    fireEvent.click(screen.getByText("Morning"));
    fireEvent.change(screen.getByPlaceholderText(t.order.notePlaceholder), { target: { value: " back gate " } });
    fireEvent.click(screen.getByText(t.order.send));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ lines: [{ sku_id: "a", quantity: 20 }, { sku_id: "b", quantity: 10 }, { sku_id: "c", quantity: 1 }], wanted_date: "2026-12-21", wanted_half: "morning", note: "back gate" });
    expect(sent[0]!.request_key).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
  });
  it("New order starts empty: Send is off; a refusal shows its message", async () => {
    draw(<OrderView form={FORM} again={false} send={async () => "That day can't be picked any more."} />);
    expect(screen.getByText("0 box in all")).toBeTruthy();
    expect((screen.getByText(t.order.send).closest("button") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Bluemins 1L"), { target: { value: "250" } });
    expect(screen.getByText("200 box in all")).toBeTruthy();
    fireEvent.click(screen.getByText(t.order.send));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
  it("past the cut-off: no Tomorrow, says why", () => {
    draw(<OrderView form={{ ...FORM, days: [{ date: "2026-12-21", tomorrow: false }] }} again={false} send={async () => undefined} />);
    expect(screen.queryByText("Tomorrow")).toBeNull();
    expect(screen.getByText("Orders after 16:00 can't be for tomorrow.")).toBeTruthy();
  });
  it("pending order: its number, day and boxes, Call / WhatsApp", () => {
    draw(<PendingView form={{ ...FORM, pending: { ref: "O-0412", wanted_date: "2026-12-19", wanted_half: "any", lines: [{ product: "Bluemins 1L", size: "1L", unit: "box", qty: 20 }] } }} support={{ phone: "9437000111", hours: null }} />);
    expect(screen.getByText(/O-0412 is not delivered yet/)).toBeTruthy();
    expect(screen.getByText("You asked for Sat 19 Dec, any time")).toBeTruthy();
    expect(screen.getByText("Call").closest("a")?.getAttribute("href")).toBe("tel:9437000111");
  });
  it("sent", () => {
    draw(<SentView sent={{ created: true, ref: "O-0413", wanted_date: "2026-12-19", wanted_half: "morning", lines: [{ product: "Bluemins 1L", size: "1L", unit: "box", qty: 20 }] }} back={() => {}} />);
    expect(screen.getByText(/Your order O-0413 has reached us/)).toBeTruthy();
    expect(screen.getByText("You asked for Sat 19 Dec, morning")).toBeTruthy();
  });
  it("helpers", () => {
    expect(wantedText("2026-12-19", "any")).toBe("Sat 19 Dec, any time");
    expect(wantedText(null, null)).toBeNull();
    expect(requestKey()).not.toBe(requestKey());
  });
});

const HOME: Home = { shop: { name: "Shree Stores" }, orders: [], dues: [{ brand: "Bluemins", paise: 0 }], boxes: null, support: null, points: null };

describe("Home order buttons", () => {
  it("shown with no order waiting; hidden while one is", () => {
    const asked: boolean[] = [];
    draw(<HomeView home={HOME} goPoints={() => {}} goOrder={(a) => asked.push(a)} />);
    fireEvent.click(screen.getByText("Order again"));
    fireEvent.click(screen.getByText("New order"));
    expect(asked).toEqual([true, false]);
    cleanup();
    draw(<HomeView home={{ ...HOME, orders: [{ status: "received", date: "2026-12-18", time: null, lines: [] }] }} goPoints={() => {}} goOrder={() => {}} />);
    expect(screen.queryByText("New order")).toBeNull();
  });
  it("the Elite tab is called Ledger", () => {
    expect(t.tabs.payments).toBe("Ledger");
  });
});

describe("Certificates", () => {
  const DATA: Certificates = {
    set_up: true,
    documents: [
      { name: "FSSAI licence", line: "Central licence", authority: "FSSAI", certificate_no: "12345678901234", issued_on: "2025-01-10", expires_on: "2027-01-09", status: "valid", file: { url: "https://docs.bluemins.life/public/001/files/x", type: "pdf" } },
      { name: "Water test report", line: null, authority: null, certificate_no: null, issued_on: null, expires_on: null, status: "renewal", file: null },
    ],
  };
  it("name, status, numbers and dates, Open only with a file", () => {
    draw(<CertificatesView data={DATA} />);
    expect(screen.getByText("FSSAI licence")).toBeTruthy();
    expect(screen.getByText("Valid")).toBeTruthy();
    expect(screen.getByText("Renewal in progress")).toBeTruthy();
    expect(screen.getByText(/No\. 12345678901234 · Issued 10 Jan 2025 · Valid till 9 Jan 2027/)).toBeTruthy();
    expect(screen.getAllByText("Open")).toHaveLength(1);
    expect(screen.getByText("Open").closest("a")?.getAttribute("href")).toBe("https://docs.bluemins.life/public/001/files/x");
  });
  it("empty and not set up", () => {
    draw(<CertificatesView data={{ set_up: false, documents: [] }} />);
    expect(screen.getByText(t.certificates.notSetUp)).toBeTruthy();
  });
});
