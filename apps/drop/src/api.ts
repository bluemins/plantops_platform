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
  /** 0.8: schemes running today on the shop's products (Standard; Elite: none) */
  schemes?: AppScheme[];
  /** 0.9: signed up in the app; staff will call before the first delivery */
  new_shop?: boolean;
  /** Standard, no kind of business told yet, and a scheme is running for some type: Home asks for it */
  scheme_ask?: boolean;
  /** Elite only: what the shop owes in all (< 0 = advance), the last delivery and payment */
  elite?: { balance: number; last_delivery: { date: string; text: string } | null; last_payment: { date: string; number: string; amount: number } | null } | null;
};
export type Tier = "standard" | "elite";
export type Session = { shop: { name: string }; phone: string; brands: string[]; tier?: Tier };
export type PayState = "paid" | "part_paid" | "not_paid";
export type Deliveries = {
  since: string;
  deliveries: {
    /** 0.8: the order's number, can_report (within 7 days), what was reported */
    ref?: string;
    date: string;
    time: string;
    lines: (HomeLine & { sku_id?: string | null })[];
    bill: { number: string; total: number; due: number; state: PayState; due_date: string | null } | null;
    can_report?: boolean;
    returns?: ShopReturn[];
  }[];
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
export type OrderLine = { product: string; size: string; unit: string; qty: number; free?: number };
export type OrderForm = {
  products: { sku_id: string; name: string; size: string; pack: string; unit: string; brand: string }[];
  /** "Order again": boxes per product (sku id) of the last delivered order */
  last: { date: string; boxes: Record<string, number> } | null;
  days: { date: string; tomorrow: boolean }[];
  halves: WantedHalf[];
  max_qty: number;
  cutoff: string;
  pending: { ref: string; wanted_date: string | null; wanted_half: WantedHalf | null; lines: OrderLine[] } | null;
  /** 0.8 */
  schemes?: AppScheme[];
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

// ---------- 0.8 + 0.9: schemes, damaged boxes, Shop profile ----------
export type AppScheme = { sku_id: string; product: string; every: number; free: number; ends_on: string };
export type ReturnState = "waiting" | "to_replace" | "replaced" | "declined";
export type ShopReturn = { ref: string; sku_id: string; product: string; boxes: number; state: ReturnState; text: string | null };
export type ReturnReason = "leaking" | "broken" | "seal" | "dirty" | "other";
export type ReturnSent = { id: string; ref: string; product: string; boxes: number; order: string };
export const BUSINESS_TYPES = ["hotel", "restaurant", "banquet", "catering", "shop", "canteen", "other"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];
export type Profile = { business_type: BusinessType | null; type_locked?: boolean; shop_name: string; contact_name: string; place: string; landmark: string; saved: boolean };

/** One photo as the raw body (already shrunk on the phone). */
export async function uploadPhoto(path: string, token: string, blob: Blob): Promise<ApiResult<{ ok: true }>> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { method: "POST", headers: { "x-drop-app": APP_ID, "content-type": blob.type || "image/jpeg", authorization: `Bearer ${token}` }, body: blob });
  } catch {
    return { ok: false, status: 0, code: "offline", message: "" };
  }
  const json = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  if (res.ok) return { ok: true, data: { ok: true } };
  return { ok: false, status: res.status, code: json?.error?.code ?? "unavailable", message: json?.error?.message ?? "" };
}
