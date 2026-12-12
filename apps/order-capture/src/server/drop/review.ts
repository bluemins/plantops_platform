// The app-store review login (owner, 2026-12-12; docs/CUSTOMER_APP_PHASE_PLAN.md Phase 7). Google's reviewer can't
// receive a shop's WhatsApp code, so ONE number of ONE plant may log in with a fixed 6-digit code instead:
//   DROP_REVIEW_LOGIN = {"tenant_id": "<plant>", "phone": "<10 digits>", "code_sha256": "<sha256 of the code>"}
// Only the code's SHA-256 is kept (made by `pnpm --filter order-capture drop:review-code`). For that number no
// WhatsApp code is made or sent; everything else (the shop must exist, be switched on and have Drop on; same session,
// same data) is the normal login. Empty = off; a broken value = off, logged and listed by /health.
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { normalisePhone } from "@plantops/module-kit/phone";

const Entry = z.object({ tenant_id: z.uuid(), phone: z.string().regex(/^[6-9]\d{9}$/), code_sha256: z.string().regex(/^[0-9a-f]{64}$/) }).strict();

export const reviewCodeHash = (code: string) => createHash("sha256").update(`drop-review|${code}`).digest("hex");

let parsedFrom: string | null = null;
let parsed: z.infer<typeof Entry> | null = null;
let problem: string | null = null;

function read() {
  const raw = process.env.DROP_REVIEW_LOGIN ?? "";
  if (raw === parsedFrom) return;
  parsedFrom = raw;
  parsed = null;
  problem = null;
  if (!raw.trim()) return;
  try {
    const e = Entry.parse(JSON.parse(raw));
    parsed = { ...e, phone: normalisePhone(e.phone) ?? e.phone };
  } catch (err) {
    problem = 'DROP_REVIEW_LOGIN is not valid (it must look like {"tenant_id": "…", "phone": "9…", "code_sha256": "…"}), so the review login is off';
    console.error(`[order-capture] ${problem}:`, (err as Error).message);
  }
}

/** Is this the plant's review number? */
export function isReviewPhone(tenantId: string, phone: string) {
  read();
  return parsed !== null && parsed.tenant_id === tenantId && parsed.phone === phone;
}

/** The review number with the right code? (constant-time compare) */
export function reviewCodeOk(tenantId: string, phone: string, code: string) {
  if (!isReviewPhone(tenantId, phone)) return false;
  return timingSafeEqual(Buffer.from(parsed!.code_sha256, "hex"), Buffer.from(reviewCodeHash(code), "hex"));
}

/** For /health; null = fine or not set. */
export function reviewSettingsProblem() {
  read();
  return problem;
}
