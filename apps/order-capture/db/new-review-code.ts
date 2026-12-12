// Makes the Google Play review login's code (src/server/drop/review.ts). Prints the 6-digit code ONCE (it goes into
// Play Console → App content → Sign-in details) and the COMPLETE value for order-capture's DROP_REVIEW_LOGIN, which
// holds only the code's SHA-256.
//   pnpm --filter order-capture drop:review-code <plant tenant uuid> <10-digit phone of the review shop>
// A new code = run again and replace the variable (the old code stops at once). Remove the variable = review login off.
import { randomInt } from "node:crypto";
import { reviewCodeHash } from "../src/server/drop/review";

const [tenantId, phone] = process.argv.slice(2);
if (!tenantId || !/^[0-9a-f-]{36}$/i.test(tenantId) || !phone || !/^[6-9]\d{9}$/.test(phone)) {
  console.error("Usage: pnpm --filter order-capture drop:review-code <plant tenant uuid> <10-digit phone>");
  process.exit(1);
}
const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
console.log("\nReview login code (Play Console → Sign-in details). Shown once, never stored:\n");
console.log(`  ${code}\n`);
console.log("Complete value for order-capture's DROP_REVIEW_LOGIN:\n");
console.log(`  ${JSON.stringify({ tenant_id: tenantId, phone, code_sha256: reviewCodeHash(code) })}\n`);
