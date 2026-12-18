// Bluemins Connect 0.8 + 0.9: the scheme on Home and on the Order screen (free boxes counted as the server does), the
// new-shop welcome and Shop profile, and Elite's "Report damaged boxes" with its status. No price anywhere.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App as KApp } from "konsta/react";
import type { Deliveries, Home, OrderForm, Profile } from "../src/api";
import { OrderView } from "../src/screens/Order";
import { HomeView } from "../src/screens/Home";
import { ProfileView, type ProfileBody } from "../src/screens/Profile";
import { ReturnView, type ReturnBody } from "../src/screens/Return";
import { DeliveriesView } from "../src/screens/Deliveries";

afterEach(cleanup);
const draw = (ui: React.ReactNode) => render(<KApp theme="material">{ui}</KApp>);
const SCHEME = { sku_id: "a", product: "Bluemins 1L", every: 12, free: 1, ends_on: "2026-12-31" };

const FORM: OrderForm = {
  products: [{ sku_id: "a", name: "Bluemins 1L", size: "1L", pack: "12 × 1L", unit: "box", brand: "Bluemins" }],
  last: null,
  days: [{ date: "2026-12-19", tomorrow: true }],
  halves: ["any"],
  max_qty: 200,
  cutoff: "16:00",
  pending: null,
  schemes: [SCHEME],
};
const HOME: Home = { shop: { name: "New shop 98765 00002" }, orders: [], dues: [{ brand: "Bluemins", paise: 0 }], boxes: null, support: null, points: null, tier: "standard", schemes: [SCHEME], new_shop: true };

describe("schemes", () => {
  it("Home shows the scheme; the Order screen counts the free boxes", () => {
    draw(<HomeView home={HOME} goPoints={() => {}} goProfile={() => {}} />);
    expect(screen.getByText("Bluemins 1L: every 12 box, 1 free")).toBeTruthy();
    cleanup();
    draw(<OrderView form={FORM} again={false} send={async () => undefined} />);
    fireEvent.change(screen.getByLabelText("Bluemins 1L"), { target: { value: "25" } });
    expect(screen.getByText(/Every 12 box, 1 free · \+ 2 free/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/₹/);
  });
});

describe("scheme for the shop's kind of business", () => {
  it("Home asks for the kind of business with one tap; the Profile shows it fixed once set", async () => {
    const picked: string[] = [];
    draw(<HomeView home={{ ...HOME, schemes: [], scheme_ask: true, new_shop: false }} goPoints={() => {}} askType={async (k) => void picked.push(k)} />);
    expect(screen.getByText("Offers for your business")).toBeTruthy();
    fireEvent.click(screen.getByText("Restaurant"));
    await waitFor(() => expect(picked).toEqual(["restaurant"]));
    cleanup();
    draw(<HomeView home={HOME} goPoints={() => {}} />);
    expect(screen.queryByText("Offers for your business")).toBeNull();
    cleanup();
    const set: Profile = { business_type: "hotel", type_locked: true, shop_name: "Hotel Sai", contact_name: "Ramesh", place: "Barpali", landmark: "", saved: true };
    draw(<ProfileView profile={set} back={() => {}} save={async () => undefined} />);
    expect(screen.getByText("To change it, please call us.")).toBeTruthy();
    expect((screen.getByText("Restaurant") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("new shop", () => {
  it("welcome card with the profile button", () => {
    let opened = 0;
    draw(<HomeView home={HOME} goPoints={() => {}} goProfile={() => opened++} />);
    expect(screen.getByText("Welcome to Bluemins!")).toBeTruthy();
    fireEvent.click(screen.getByText("Tell us about your shop"));
    expect(opened).toBe(1);
  });

  it("Shop profile: needs kind, name, your name, place; sends them", async () => {
    const sent: ProfileBody[] = [];
    const empty: Profile = { business_type: null, shop_name: "", contact_name: "", place: "", landmark: "", saved: false };
    draw(<ProfileView profile={empty} back={() => {}} save={async (b) => void sent.push(b)} />);
    fireEvent.click(screen.getByText("Save"));
    expect(screen.getByRole("alert").textContent).toMatch(/Fill in/);
    fireEvent.click(screen.getByText("Hotel"));
    const boxes = screen.getAllByRole("textbox");
    fireEvent.change(boxes[0]!, { target: { value: "Hotel Sai Palace" } });
    fireEvent.change(boxes[1]!, { target: { value: "Ramesh Sahu" } });
    fireEvent.change(boxes[2]!, { target: { value: "Barpali" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(screen.getByText("Saved. Thank you!")).toBeTruthy());
    expect(sent).toEqual([{ business_type: "hotel", shop_name: "Hotel Sai Palace", contact_name: "Ramesh Sahu", place: "Barpali" }]);
  });
});

const DELIVERIES: Deliveries = {
  since: "2025-12-18",
  deliveries: [
    {
      ref: "O-0042",
      date: "2026-12-16",
      time: "10:30",
      can_report: true,
      returns: [],
      lines: [
        { product: "Bluemins 1L", size: "1L", unit: "box", qty: 20, free: 0, sku_id: "a" },
        { product: "Bluemins 500ml", size: "500ml", unit: "box", qty: 10, free: 0, sku_id: "b" },
      ],
      bill: null,
    },
    {
      ref: "O-0040",
      date: "2026-12-01",
      time: "11:00",
      can_report: false,
      returns: [{ ref: "R-0001", sku_id: "a", product: "Bluemins 1L", boxes: 2, state: "declined", text: "Photo shows no damage" }],
      lines: [{ product: "Bluemins 1L", size: "1L", unit: "box", qty: 20, free: 0, sku_id: "a" }],
      bill: null,
    },
  ],
};

describe("damaged boxes (Elite)", () => {
  it("Deliveries: the button only within 7 days; the status of a request", () => {
    const picked: string[] = [];
    draw(<DeliveriesView data={DELIVERIES} today="2026-12-18" report={(d) => picked.push(d.ref!)} />);
    const buttons = screen.getAllByText("Report damaged boxes ›");
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    expect(picked).toEqual(["O-0042"]);
    expect(screen.getByText("Not replaced: Photo shows no damage")).toBeTruthy();
  });

  it("the form sends the order, product, boxes, reason and note; refuses more boxes than came", async () => {
    const sent: ReturnBody[] = [];
    draw(<ReturnView delivery={DELIVERIES.deliveries[0]!} back={() => {}} send={async (b) => (sent.push(b), { sent: { id: "x", ref: "R-0002", product: "Bluemins 1L", boxes: 2, order: "O-0042" }, photoFailed: false })} />);
    const qty = screen.getAllByRole("textbox")[0]!;
    fireEvent.change(qty, { target: { value: "21" } });
    fireEvent.click(screen.getByText("Leaking"));
    expect((screen.getByText("Send") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(qty, { target: { value: "2" } });
    fireEvent.click(screen.getByText("Send"));
    await waitFor(() => expect(screen.getByText(/R-0002/)).toBeTruthy());
    expect(sent).toEqual([{ order: "O-0042", sku_id: "a", boxes: 2, reason: "leaking" }]);
  });
});
