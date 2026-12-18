// Drop's settings (docs/CUSTOMER_APP_PHASE_PLAN.md "Login"). Environment only:
//   * DROP_APPS = {"<app id>": {"tenant_id": "<plant id>", "brand": "Bluemins"}}: the app id Drop sends in the
//     `x-drop-app` header → its plant (never from the request itself) and the brand every shop of that plant sees.
//     Brands are data, never code: another plant's app names its own. Optional "name": what shops and staff call
//     the app (shown on the staff screens); empty = "<brand> Connect" (plant 001: "Bluemins Connect").
//     Optional, ordering from the app (0.7): "order_cutoff" "HH:MM" India time (default "16:00": after it a shop can't
//     ask for tomorrow), "no_delivery_days" weekday numbers 0 = Sunday … 6 = Saturday the app never offers (default
//     [0]). Optional "documents_url": Document Store's address (e.g. "https://docs.bluemins.life") for the Elite
//     Certificates tab; empty = the tab says "not set up".
//     Optional, new shops (0.9): "new_shops": true lets people who are not customers sign up in the app with a WhatsApp
//     code on the same login screen (the server sees the number is new) and get the Standard app at once (off unless set); "new_shops_per_day" caps the
//     sign-up codes a day for the plant (default 30).
//   * DROP_CODE_SECRET (≥ 32 characters) signs the login codes (only an HMAC is stored).
//   * The login-code template is the plant's "login_content_sid" in TWILIO_WHATSAPP_SENDERS (thanks.ts).
// A broken value switches the customer API off (logged, and listed by /health), never half on.
import { z } from "zod";
import { BRAND_MAX } from "@/lib/brand";
import { env } from "../env";

const AppEntry = z
  .object({
    tenant_id: z.uuid(),
    brand: z.string().trim().min(1).max(BRAND_MAX),
    name: z.string().trim().min(1).max(40).optional(),
    order_cutoff: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    no_delivery_days: z.array(z.number().int().min(0).max(6)).max(6).optional(),
    documents_url: z.url({ protocol: /^https?$/ }).optional(),
    new_shops: z.boolean().optional(),
    new_shops_per_day: z.number().int().min(1).max(500).optional(),
  })
  .strict();
const Apps = z.record(z.string().regex(/^[a-z0-9-]{1,30}$/), AppEntry);

export interface DropApp {
  id: string;
  tenantId: string;
  /** the brand every shop of this plant sees (others are ticked per shop) */
  brand: string;
  /** the app's name on the staff screens ("Bluemins Connect"); the code still calls it Drop */
  name: string;
  /** app orders: after this India time ("16:00") tomorrow can't be asked for */
  orderCutoff: string;
  /** weekdays (0 = Sunday) the app never offers for delivery */
  noDeliveryDays: number[];
  /** Document Store's address for the Elite Certificates tab, or null */
  documentsUrl: string | null;
  /** 0.9: people who are not customers may sign up in the app ("I'm new"); off unless set */
  newShops: boolean;
  /** at most this many new-shop sign-up codes a day for the plant (default 30) */
  newShopsPerDay: number;
}

export const SECRET_MIN = 32;

let parsedFrom: string | null = null;
let parsed: DropApp[] = [];
let problem: string | null = null;

function read() {
  const raw = env.dropApps;
  if (raw === parsedFrom) return;
  parsedFrom = raw;
  parsed = [];
  problem = null;
  if (!raw.trim()) return;
  try {
    parsed = Object.entries(Apps.parse(JSON.parse(raw))).map(([id, e]) => ({
      id,
      tenantId: e.tenant_id,
      brand: e.brand,
      name: e.name ?? `${e.brand} Connect`,
      orderCutoff: e.order_cutoff ?? "16:00",
      noDeliveryDays: e.no_delivery_days ?? [0],
      documentsUrl: e.documents_url ? e.documents_url.replace(/\/+$/, "") : null,
      newShops: e.new_shops ?? false,
      newShopsPerDay: e.new_shops_per_day ?? 30,
    }));
  } catch (err) {
    problem = 'DROP_APPS is not valid (it must look like {"drop": {"tenant_id": "…", "brand": "…"}}), so the Drop app is off';
    console.error(`[order-capture] ${problem}:`, (err as Error).message);
  }
}

/** Every configured app; [] when DROP_APPS is empty or broken, or the code secret is missing. */
export function dropApps(): DropApp[] {
  read();
  return env.dropCodeSecret.length >= SECRET_MIN ? parsed : [];
}

/** The app with this id, or null (unknown app, or the customer API is off). */
export const dropApp = (id: string | null | undefined) => (id ? (dropApps().find((a) => a.id === id) ?? null) : null);

/** The plant's Drop app (its main brand), or null when this plant has none. */
export const dropAppOfPlant = (tenantId: string) => dropApps().find((a) => a.tenantId === tenantId) ?? null;

/** The plant's customer-app name for staff screens ("Bluemins Connect"), or "the customer app" when it has none. */
export const appNameOf = (tenantId: string) => dropAppOfPlant(tenantId)?.name ?? "the customer app";

/** What is wrong with Drop's settings (for /health); null = fine or not set up. */
export function dropSettingsProblem(): string | null {
  read();
  if (problem) return problem;
  if (parsed.length > 0 && env.dropCodeSecret.length < SECRET_MIN) return `DROP_CODE_SECRET is missing or shorter than ${SECRET_MIN} characters, so the Drop app is off`;
  return null;
}
