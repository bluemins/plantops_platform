// The Sales customer API (docs/CUSTOMER_APP_PHASE_PLAN.md). Every call says which app it is (x-drop-app) and carries
// the session token; on the phone it goes through Android's own HTTP (capacitor.config.ts). Errors come back as
// { error: { code, message } }; no connection = "offline".
export const API = (import.meta.env.VITE_DROP_API_URL ?? "https://orders.bluemins.life").replace(/\/$/, "");
export const APP_ID = "drop";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; code: string; message: string };

export async function call<T>(path: string, opts: { token?: string | null; body?: unknown } = {}): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: opts.body === undefined ? "GET" : "POST",
      headers: {
        "x-drop-app": APP_ID,
        ...(opts.body === undefined ? {} : { "content-type": "application/json" }),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    return { ok: false, status: 0, code: "offline", message: "" };
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: { code: string; message: string } }) | null;
  if (res.ok && json) return { ok: true, data: json };
  return { ok: false, status: res.status, code: json?.error?.code ?? "unavailable", message: json?.error?.message ?? "" };
}

// ---------- the answers (as Sales sends them) ----------
export type Look = { name: string; brand_color: string | null; has_logo: boolean; support: { phone: string; hours: string | null } | null };
export type HomeLine = { product: string; size: string; unit: string; qty: number; free: number };
export type Home = {
  shop: { name: string };
  orders: { status: "received" | "delivered"; date: string; time: string | null; lines: HomeLine[] }[];
  dues: { brand: string; paise: number }[];
  boxes: Record<string, { this_month: { total: number; sizes: { size: string; boxes: number }[] }; last_month: { total: number }; this_year: { total: number; last_year_same_days: number } }> | null;
  support: { phone: string; hours: string | null } | null;
  points: { balance: number; next: { label: string; missing: number } | null } | null;
  /** C3: "standard" | "elite" (missing from an older Sales = standard) */
  tier?: Tier;
  /** Elite only: what the shop owes in all (< 0 = advance), the last delivery and payment */
  elite?: { balance: number; last_delivery: { date: string; text: string } | null; last_payment: { date: string; number: string; amount: number } | null } | null;
};
export type Tier = "standard" | "elite";
export type Session = { shop: { name: string }; phone: string; brands: string[]; tier?: Tier };
export type PayState = "paid" | "part_paid" | "not_paid";
export type Deliveries = {
  since: string;
  deliveries: { date: string; time: string; lines: HomeLine[]; bill: { number: string; total: number; due: number; state: PayState; due_date: string | null } | null }[];
};
export type Payments = {
  since: string;
  payments: { date: string; number: string; amount: number; mode: string | null; bills: { number: string; amount: number }[]; advance: number }[];
  balance: number;
};
export type Statement = {
  shop: string;
  from: string;
  to: string;
  opening: number;
  closing: number;
  rows: { date: string; kind: "bill" | "opening" | "payment" | "adjustment" | "write_off"; number: string; debit: number; credit: number; balance: number }[];
};
export type Points = {
  on: boolean;
  balance: number;
  ends_on: string | null;
  redeem_open: boolean;
  opens_on: string | null;
  rewards: { id: string; label: string; size: string; points: number; can_use: boolean; why_not: string | null }[];
  open_request: { label: string; state: string } | null;
  record: { month: string; purchases: number; polls: number; boxes: { label: string; state: string; date: string }[] }[];
  /** C3: Elite earns nothing new; leftover points stay usable until they end */
  elite?: boolean;
};
export type Polls = {
  points_each: number;
  this_week: { counted: boolean };
  polls: { id: string; question: string; choices: string[]; other_allowed: boolean; closes_at: string }[];
  answered: { count: number; points: number };
  /** C3: Elite shops collect no points */
  elite?: boolean;
};

// ---------- 0.7: ordering from the app, Elite certificates ----------
export type WantedHalf = "morning" | "afternoon" | "any";
export type OrderLine = { product: string; size: string; unit: string; qty: number };
export type OrderForm = {
  products: { sku_id: string; name: string; size: string; pack: string; unit: string; brand: string }[];
  /** "Order again": boxes per product (sku id) of the last delivered order */
  last: { date: string; boxes: Record<string, number> } | null;
  days: { date: string; tomorrow: boolean }[];
  halves: WantedHalf[];
  max_qty: number;
  cutoff: string;
  pending: { ref: string; wanted_date: string | null; wanted_half: WantedHalf | null; lines: OrderLine[] } | null;
};
export type OrderSent = { created: boolean; ref: string; wanted_date: string; wanted_half: WantedHalf; lines: OrderLine[] };
export type Certificates = {
  set_up: boolean;
  documents: {
    name: string;
    line: string | null;
    authority: string | null;
    certificate_no: string | null;
    issued_on: string | null;
    expires_on: string | null;
    status: "valid" | "renewal" | "current";
    file: { url: string; type: "pdf" | "image" } | null;
  }[];
};
